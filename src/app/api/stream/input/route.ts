import { NextRequest, NextResponse } from "next/server";
import { queueInputEvent, popInputEvents } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

// CEO dispatches input event (click, type, key)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { workerId, eventType, xRatio, yRatio, dx, dy, speed, button, amount, text, key } = body;

    if (!workerId || !eventType) {
      return NextResponse.json({ error: "workerId and eventType required" }, { status: 400 });
    }

    const event = queueInputEvent({
      workerId,
      eventType,
      xRatio: typeof xRatio === "number" ? xRatio : undefined,
      yRatio: typeof yRatio === "number" ? yRatio : undefined,
      dx: typeof dx === "number" ? dx : undefined,
      dy: typeof dy === "number" ? dy : undefined,
      speed: typeof speed === "number" ? speed : undefined,
      button: typeof button === "string" ? button : undefined,
      amount: typeof amount === "number" ? amount : undefined,
      text: typeof text === "string" ? text : undefined,
      key: typeof key === "string" ? key : undefined,
    });

    // Forward to primary relay so worker polling either relay receives it
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1200);
      await fetch(`${PRIMARY_RELAY}/api/stream/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timeout);
    } catch {}

    return NextResponse.json({ ok: true, event });
  } catch (error) {
    return NextResponse.json({ error: "Invalid input payload" }, { status: 400 });
  }
}

// Worker polls pending input events
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const workerId = searchParams.get("workerId");

  if (!workerId) {
    return NextResponse.json({ error: "workerId parameter required" }, { status: 400 });
  }

  const events = popInputEvents(workerId);
  return NextResponse.json({ ok: true, events, count: events.length });
}
