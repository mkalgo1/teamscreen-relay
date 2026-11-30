import { NextRequest, NextResponse } from "next/server";
import { queueFileCommand, popFileCommands } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

// CEO queues a file command (e.g. browse directory, upload file)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { workerId, action, path, destination, fileName, fileData, text, pid, title } = body;

    if (!workerId || !action) {
      return NextResponse.json({ error: "workerId and action required" }, { status: 400 });
    }

    const cmd = queueFileCommand({
      workerId,
      action,
      path: typeof path === "string" ? path : undefined,
      destination: typeof destination === "string" ? destination : undefined,
      fileName: typeof fileName === "string" ? fileName : undefined,
      fileData: typeof fileData === "string" ? fileData : undefined,
      text: typeof text === "string" ? text : undefined,
      pid: typeof pid === "number" ? pid : undefined,
      title: typeof title === "string" ? title : undefined,
    });

    // Forward to primary relay only if not already on primary and not forwarded
    const host = req.headers.get("host") || "";
    const isAlreadyPrimary = host.includes("teamscreen-relay-mktradez");
    const isForwarded = Boolean(req.headers.get("x-relay-forwarded"));

    if (!isAlreadyPrimary && !isForwarded) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1500);
        await fetch(`${PRIMARY_RELAY}/api/files/command`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-relay-forwarded": "1",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        clearTimeout(timeout);
      } catch {}
    }

    return NextResponse.json({ ok: true, command: cmd });
  } catch (error) {
    return NextResponse.json({ error: "Invalid command payload" }, { status: 400 });
  }
}

// Worker fetches pending file commands
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const workerId = searchParams.get("workerId");

  if (!workerId) {
    return NextResponse.json({ error: "workerId parameter required" }, { status: 400 });
  }

  const commands = popFileCommands(workerId);
  return NextResponse.json({ ok: true, commands, count: commands.length });
}
