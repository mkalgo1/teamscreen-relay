import { NextRequest, NextResponse } from "next/server";
import { getActiveWorkers, clearStaleWorkers, updateWorkerPing, WorkerInfo } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

export async function GET(req: NextRequest) {
  const localWorkers = getActiveWorkers(16000);
  const workerMap = new Map<string, WorkerInfo>();

  for (const w of localWorkers) {
    const key = (w.hostname || w.workerId).toLowerCase().trim();
    workerMap.set(key, w);
  }

  // Cross-sync with primary relay only if not already primary and not forwarded
  const host = req.headers.get("host") || "";
  const isAlreadyPrimary = host.includes("teamscreen-relay-mktradez");
  const isForwarded = Boolean(req.headers.get("x-relay-forwarded"));

  if (!isAlreadyPrimary && !isForwarded) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${PRIMARY_RELAY}/api/workers`, {
        headers: { "x-relay-forwarded": "1" },
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = await res.json();
        const remoteWorkers: WorkerInfo[] = data.workers || [];
        for (const rw of remoteWorkers) {
          const key = (rw.hostname || rw.workerId).toLowerCase().trim();
          const existing = workerMap.get(key);
          if (!existing || (rw.lastPing && rw.lastPing > (existing.lastPing || 0))) {
            workerMap.set(key, rw);
            try {
              updateWorkerPing(rw);
            } catch {}
          }
        }
      }
    } catch (err) {
      // Continue if remote relay is unreachable
    }
  }

  const merged = Array.from(workerMap.values()).sort((a, b) => b.lastPing - a.lastPing);

  return NextResponse.json({
    ok: true,
    count: merged.length,
    workers: merged,
    serverTime: Date.now(),
  });
}

export async function DELETE() {
  const cleared = clearStaleWorkers();
  try {
    await fetch(`${PRIMARY_RELAY}/api/workers`, { method: "DELETE" });
  } catch {}
  return NextResponse.json({
    ok: true,
    clearedCount: cleared,
    message: "Active fleet storage cleared across relays.",
  });
}
