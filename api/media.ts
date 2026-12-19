/**
 * /api/media — auth.spy's own YouTube converter.
 *
 * mp3 / audio: returns a direct stream URL as JSON (the browser saves it).
 * mp4:         returns a direct URL when YouTube still serves a combined
 *              stream; otherwise downloads the best video-only + audio-only
 *              streams and remuxes them server-side with ffmpeg (-c copy,
 *              no re-encode), responding with the finished .mp4 file.
 *
 * Returns (200, JSON):  { url, container, quality, bitrate, title, expiresAt }
 * Returns (200, file):  video/mp4 with Content-Disposition (remux path)
 * Errors (4xx/5xx):    { error: honest human-readable reason }
 * CORS is restricted to configured site origins; API burst limits and strict
 * YouTube/Googlevideo hostname checks protect the public converter.
 */

import { Ytdl, chooseFormat, Quality } from "@distube/ytdl-core";
// @ts-ignore — platform binary path, no bundled types
import { path as ffmpegPath } from "@ffmpeg-installer/ffmpeg";
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream, promises as fsp } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { allowRequest } from "./_security.js";

/** remux path can take ~40s on a cold start + large file */
export const config = { maxDuration: 60 };

interface MediaBody {
  url?: string;
  mode?: string;
}

function isAllowedYouTubeUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password &&
      !url.port && (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be");
  } catch { return false; }
}

/** Honest copy for ytdl error codes — never leak raw library text. */
const CODE_MESSAGES: Record<string, string> = {
  INVALID_URL: "that isn't a YouTube video link",
  NOT_FOUND: "that video doesn't exist or was removed",
  PRIVATE: "that video is private",
  AGE_RESTRICTED: "that video needs an age-verified account",
  MEMBERS_ONLY: "that video is members-only",
  PREMIUM_ONLY: "that video needs YouTube Premium",
  REGION_BLOCKED: "that video is blocked in the converter's region",
  NOT_STARTED: "that premiere hasn't started yet",
  BOT_CHECK: "YouTube asked the converter to confirm it isn't a bot",
  RATE_LIMITED: "YouTube is rate-limiting the converter right now",
  NO_FORMAT: "no direct stream is available for that format",
};

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("TIMEOUT")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); },
           (e) => { clearTimeout(t); reject(e); });
  });
}

/** Stream a URL to disk with a byte cap — both legs download in parallel. */
function isAllowedStreamUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password &&
      (u.hostname === "googlevideo.com" || u.hostname.endsWith(".googlevideo.com"));
  } catch { return false; }
}

async function downloadToFile(url: string, dest: string, ms = 22000, maxBytes = 350_000_000): Promise<void> {
  if (!isAllowedStreamUrl(url)) throw new Error("stream host is not allowed");
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: "error" });
    if (!res.ok || !res.body) throw new Error(`source status ${res.status}`);
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > maxBytes) throw new Error("source too large to remux");
    let size = 0;
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        size += chunk.length;
        if (size > maxBytes) cb(new Error("source too large to remux"));
        else cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body as any), limiter, createWriteStream(dest));
  } finally {
    clearTimeout(timer);
  }
}

/** Copy-track remux: no re-encode, so it stays fast even for long videos. */
function remux(v: string, a: string, out: string, ms = 18000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) { reject(new Error("ffmpeg unavailable on this deploy")); return; }
    const p = spawn(String(ffmpegPath), [
      "-y", "-hide_banner", "-loglevel", "error",
      "-i", v, "-i", a,
      "-c", "copy", "-movflags", "+faststart", out,
    ], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += String(d).slice(0, 500); });
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("remux timeout")); }, ms);
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (code) => {
      clearTimeout(t);
      if (code === 0) resolve();
      else reject(new Error(err.trim() || `ffmpeg exited ${code}`));
    });
  });
}

function videoIdOf(u: string): string {
  const m = u.match(/[?&]v=([\w-]{11})/) || u.match(/youtu\.be\/([\w-]{11})/) || u.match(/shorts\/([\w-]{11})/);
  return m ? m[1] : "video";
}

export default async function handler(req: any, res: any) {
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  const allowedOrigins = (process.env.MEDIA_ALLOWED_ORIGINS || process.env.OAUTH_ALLOWED_ORIGINS ||
    "https://fernandopoloklok-ship-it.github.io,https://authspy.vercel.app,https://osintape-api.vercel.app")
    .split(",").map((value: string) => value.trim()).filter(Boolean);
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.includes(origin)) { res.status(403).json({ error: "origin not allowed" }); return; }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "method not allowed" }); return; }
  // The convert endpoint is a shared, keyless resource: a global cap stops
  // one caller rotating source addresses from consuming every converter
  // slot. requireShared keeps that cap the coordinated counter in prod.
  if (!await allowRequest(req, res, "media:global", 40, 60_000, true, true)) return;
  if (!await allowRequest(req, res, "media", 5, 60_000)) return;

  let tmpDir: string | null = null;
  try {
    if (Number(req.headers?.["content-length"] || 0) > 8192) {
      res.status(413).json({ error: "request body too large" });
      return;
    }
    const body: MediaBody =
      typeof req.body === "object" && req.body ? req.body : JSON.parse(req.body || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.url !== "string" || body.url.length > 2048) {
      res.status(400).json({ error: "invalid request" });
      return;
    }
    const url = body.url.trim();
    const mode = body.mode === "mp3" ? "mp3" : "mp4";

    if (!url || !isAllowedYouTubeUrl(url)) {
      res.status(400).json({ error: "that isn't a YouTube video link" });
      return;
    }

    const ytdl = new Ytdl();
    const info = await withTimeout(ytdl.getInfo(url), 9000);

    if (mode === "mp3") {
      const fmt = chooseFormat(info.formats, {
        quality: Quality.HighestAudio,
        filter: [
          { hasAudio: true, hasVideo: false, container: "mp4" },
          { hasAudio: true, hasVideo: false },
        ],
      });
      if (!fmt.url || !isAllowedStreamUrl(fmt.url)) {
        res.status(502).json({ error: "that audio is only served through YouTube's signed session — no approved public stream URL" });
        return;
      }
      res.status(200).json({
        url: fmt.url,
        container: fmt.container,
        quality: fmt.qualityLabel ?? null,
        bitrate: fmt.bitrate ?? fmt.audioBitrate ?? null,
        title: info.videoDetails?.title ?? null,
        expiresAt: info.expiresAt ?? null,
      });
      return;
    }

    /* ---- mp4: fast path — YouTube still serves a combined stream ---- */
    try {
      const fmt = chooseFormat(info.formats, {
        quality: Quality.Highest,
        filter: [
          { hasVideo: true, hasAudio: true, container: "mp4" },
          { hasVideo: true, hasAudio: true },
        ],
      });
      if (fmt.url && isAllowedStreamUrl(fmt.url)) {
        res.status(200).json({
          url: fmt.url,
          container: fmt.container,
          quality: fmt.qualityLabel ?? null,
          bitrate: fmt.bitrate ?? null,
          title: info.videoDetails?.title ?? null,
          expiresAt: info.expiresAt ?? null,
        });
        return;
      }
    } catch { /* no combined stream — remux below */ }

    /* ---- mp4: remux path — best video-only + best audio-only, -c copy ---- */
    let vUrl: string | undefined;
    let aUrl: string | undefined;
    try {
      vUrl = chooseFormat(info.formats, {
        quality: Quality.HighestVideo,
        filter: [{ hasVideo: true, hasAudio: false }],
      }).url;
    } catch { /* no video-only */ }
    try {
      aUrl = chooseFormat(info.formats, {
        quality: Quality.HighestAudio,
        filter: [
          { hasAudio: true, hasVideo: false, container: "mp4" },
          { hasAudio: true, hasVideo: false },
        ],
      }).url;
    } catch { /* no audio-only */ }

    if (!vUrl || !aUrl) {
      res.status(502).json({ error: "no downloadable video + audio streams for that video" });
      return;
    }

    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "authspy-"));
    const vFile = path.join(tmpDir, "v.bin");
    const aFile = path.join(tmpDir, "a.bin");
    const outFile = path.join(tmpDir, "out.mp4");

    /* both legs at once — halves the wall clock against the 60s budget */
    await Promise.all([downloadToFile(vUrl, vFile), downloadToFile(aUrl, aFile)]);
    await remux(vFile, aFile, outFile);

    res.statusCode = 200;
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Disposition", `attachment; filename="intelz-${videoIdOf(url)}.mp4"`);
    res.setHeader("X-Authspy-Source", "remux");
    // Stream from disk instead of buffering a potentially 350 MB response.
    await pipeline(createReadStream(outFile), res);
  } catch (e: any) {
    const code = String(e?.code || "");
    const raw = String(e?.message || e);
    const message =
      CODE_MESSAGES[code] ||
      (raw === "TIMEOUT"
        ? "YouTube took too long to answer the converter"
        : /too large/i.test(raw)
          ? "that video is too large for the converter to remux"
          : /ffmpeg|remux|source status|ENOENT|EACCES|pipeline|aborted|stream host/i.test(raw)
            ? "mp4 remux failed; retry later or use another format"
            : "the converter could not resolve that video");
    const status = code === "INVALID_URL" || code === "NOT_FOUND" ? 400 : 502;
    if (!res.headersSent) res.status(status).json({ error: message, code: Object.prototype.hasOwnProperty.call(CODE_MESSAGES, code) ? code : undefined });
  } finally {
    if (tmpDir) { try { await fsp.rm(tmpDir, { recursive: true, force: true }); } catch { /* tmp cleaner */ } }
  }
}
