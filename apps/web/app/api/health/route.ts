export function GET() {
  return Response.json({ status: "ok", service: "web", env: process.env.APP_ENV ?? "unknown" });
}
