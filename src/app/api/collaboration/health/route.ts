import { NextResponse } from "next/server";

const TIMEOUT_MS = 3_000;

function healthUrl() {
  const base = process.env.COLLABORATION_WORKER_URL ?? process.env.NEXT_PUBLIC_COLLABORATION_URL;
  if (!base) return null;
  return new URL("/health", base.replace(/^ws/, "http"));
}

export async function GET() {
  const url = healthUrl();
  if (!url) return NextResponse.json({ ok: false, error: "Collaboration service is not configured." }, { status: 503 });
  const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error(`Worker responded with ${response.status}.`);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Collaboration service is unavailable." }, { status: 503 });
  } finally { clearTimeout(timeout); }
}
