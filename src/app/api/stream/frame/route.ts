import { NextRequest, NextResponse } from "next/server";
import { setFrame, getFrame } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

// Worker uploads frame
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { workerId, frame } = body;

    if (!workerId || !frame) {
      return NextResponse.json({ error: "workerId and frame required" }, { status: 400 });
    }

    setFrame(workerId, frame);
    return NextResponse.json({ ok: true, timestamp: Date.now() });
  } catch (error) {
    return NextResponse.json({ error: "Failed to process frame" }, { status: 400 });
  }
}

// Admin / Web client gets frame
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const workerId = searchParams.get("workerId");

  if (!workerId) {
    return NextResponse.json({ error: "workerId parameter required" }, { status: 400 });
  }

  const frameData = getFrame(workerId);

  if (frameData) {
    return NextResponse.json({
      ok: true,
      workerId: frameData.workerId,
      frame: frameData.frame,
      timestamp: frameData.timestamp,
    });
  }

  // Fallback / proxy to primary relay if not stored on this instance
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);
    const remoteRes = await fetch(
      `${PRIMARY_RELAY}/api/stream/frame?workerId=${encodeURIComponent(workerId)}`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timeout);
    if (remoteRes.ok) {
      const data = await remoteRes.json();
      return NextResponse.json(data);
    }
  } catch {}

  return NextResponse.json({ ok: false, frame: null }, { status: 404 });
}
