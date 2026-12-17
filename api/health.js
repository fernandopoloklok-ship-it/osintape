// Minimal Vercel function used to distinguish platform/runtime failures from
// failures in the shared API handler code. It exposes no environment data.
export default function handler(_req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "https://fernandopoloklok-ship-it.github.io");
  res.status(200).json({ ok: true });
}
