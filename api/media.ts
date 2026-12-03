/**
 * /api/media — auth.spy's own YouTube converter.
 *
 * The community cobalt/piped/invidious instances rotate, rate-limit and go
 * down constantly. This function runs on the same Vercel deployment as the
 * site, asks YouTube directly with @distube/ytdl-core, and returns a ready
 * direct stream URL — no third parties in the path.
 *
 * Returns (200): { url, container, quality, bitrate, title, expiresAt }
 * Errors (4xx/5xx): { error: honest human-readable reason }
 * CORS is open on purpose so every deployment of the site can use it.
 */

import { Ytdl, chooseFormat, Quality } from "@distube/ytdl-core";

interface MediaBody {
  url?: string;
  mode?: string;
}

const YT_HOSTS = /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i;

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

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "method not allowed" }); return; }

  try {
    const body: MediaBody =
      typeof req.body === "object" && req.body ? req.body : JSON.parse(req.body || "{}");
    const url = String(body.url || "").trim();
    const mode = body.mode === "mp3" ? "mp3" : "mp4";

    if (!url || !YT_HOSTS.test(url)) {
      res.status(400).json({ error: "that isn't a YouTube video link" });
      return;
    }

    const ytdl = new Ytdl();
    const info = await withTimeout(ytdl.getInfo(url), 8500);

    let fmt;
    if (mode === "mp4") {
      /* progressive (audio+video together) — mp4 first, any merged fallback */
      fmt = chooseFormat(info.formats, {
        quality: Quality.Highest,
        filter: [
          { hasVideo: true, hasAudio: true, container: "mp4" },
          { hasVideo: true, hasAudio: true },
        ],
      });
    } else {
      /* audio-only — m4a first, then any audio-only stream */
      fmt = chooseFormat(info.formats, {
        quality: Quality.HighestAudio,
        filter: [
          { hasAudio: true, hasVideo: false, container: "mp4" },
          { hasAudio: true, hasVideo: false },
        ],
      });
    }

    if (!fmt.url) {
      res.status(502).json({ error: "that stream is only served through YouTube's signed session — no public URL" });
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
  } catch (e: any) {
    const code = String(e?.code || "");
    const message =
      CODE_MESSAGES[code] ||
      (String(e?.message || e) === "TIMEOUT"
        ? "YouTube took too long to answer the converter"
        : "the converter could not resolve that video");
    const status = code === "INVALID_URL" || code === "NOT_FOUND" ? 400 : 502;
    res.status(status).json({ error: message, code: code || undefined });
  }
}
