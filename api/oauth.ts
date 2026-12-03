/**
 * /api/oauth — exchanges a GitHub OAuth ?code for an access token.
 *
 * GitHub's token endpoint (github.com/login/oauth/access_token) does not
 * send CORS headers, so browsers cannot call it directly. This Vercel
 * serverless function does the exchange server-side and returns the token
 * with CORS open, so every deployment of the site (Vercel, GitHub Pages,
 * localhost) can complete "Connect GitHub" in one click.
 *
 * The client secret lives here (or in Vercel env vars) — never in the
 * browser bundle.
 */

interface OAuthBody {
  code?: string;
  redirect_uri?: string;
  /** browser-held app credentials (self-registered via the manifest flow) */
  client_id?: string;
  client_secret?: string;
}

const CLIENT_ID = process.env.GITHUB_CLIENT_ID || "__GITHUB_CLIENT_ID__";
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || "__GITHUB_CLIENT_SECRET__";

export default async function handler(req: any, res: any) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "method not allowed" }); return; }

  try {
    const body: OAuthBody = typeof req.body === "object" && req.body ? req.body : JSON.parse(req.body || "{}");
    const { code, redirect_uri } = body;
    if (!code || !redirect_uri) {
      res.status(400).json({ error: "missing code or redirect_uri" });
      return;
    }
    const cid = body.client_id || CLIENT_ID;
    const sec = body.client_secret || CLIENT_SECRET;

    const gh = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: cid,
        client_secret: sec,
        code,
        redirect_uri,
      }).toString(),
    });
    const j = await gh.json() as {
      access_token?: string; scope?: string; token_type?: string;
      error?: string; error_description?: string;
    };

    if (!j.access_token) {
      res.status(502).json({
        error: j.error || "exchange_failed",
        error_description: j.error_description || "GitHub did not return a token",
      });
      return;
    }
    res.status(200).json({ access_token: j.access_token, scope: j.scope, token_type: j.token_type });
  } catch (e: any) {
    res.status(500).json({ error: String(e?.message || e) });
  }
}
