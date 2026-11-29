import { NextRequest, NextResponse } from "next/server";
import { setStreamSession } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      workerId,
      streamRequested,
      guidanceMessage,
      guidanceNotepadActive,
      workerMicActive,
      ceoMicActive,
    } = body;

    if (!workerId) {
      return NextResponse.json({ error: "workerId is required" }, { status: 400 });
    }

    const updated = setStreamSession(
      workerId,
      streamRequested,
      guidanceMessage,
      guidanceNotepadActive,
      workerMicActive,
      ceoMicActive
    );

    // Forward to primary relay as well so worker on either relay gets the command
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1800);
      await fetch(`${PRIMARY_RELAY}/api/stream/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timeout);
    } catch {}

    return NextResponse.json({
      ok: true,
      workerId,
      streamRequested: !!(updated?.streamRequested ?? streamRequested),
      guidanceMessage: updated?.guidanceMessage ?? guidanceMessage ?? "",
      guidanceNotepadActive: !!(updated?.guidanceNotepadActive ?? guidanceNotepadActive),
      workerMicActive: !!(updated?.workerMicActive ?? workerMicActive),
      ceoMicActive: !!(updated?.ceoMicActive ?? ceoMicActive),
    });
  } catch (error) {
    return NextResponse.json({ error: "Invalid session payload" }, { status: 400 });
  }
}
