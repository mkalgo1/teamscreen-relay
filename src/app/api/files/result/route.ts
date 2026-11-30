import { NextRequest, NextResponse } from "next/server";
import { setFileResult, getFileResult } from "@/lib/store";

const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

// Worker submits file command result (e.g. directory listing, downloaded file)
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      workerId,
      action,
      currentPath,
      items,
      fileName,
      fileData,
      fileType,
      mimeType,
      textContent,
      fileSize,
      statusMessage,
      success,
    } = body;

    if (!workerId) {
      return NextResponse.json({ error: "workerId required" }, { status: 400 });
    }

    setFileResult({
      workerId,
      action,
      currentPath: currentPath || "",
      items: Array.isArray(items) ? items : [],
      fileName,
      fileData,
      fileType,
      mimeType,
      textContent,
      fileSize,
      statusMessage,
      success,
      timestamp: Date.now(),
    });

    return NextResponse.json({ ok: true, timestamp: Date.now() });
  } catch (error) {
    return NextResponse.json({ error: "Failed to process file result" }, { status: 400 });
  }
}

// CEO gets latest file result for worker
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const workerId = searchParams.get("workerId");

  if (!workerId) {
    return NextResponse.json({ error: "workerId parameter required" }, { status: 400 });
  }

  const result = getFileResult(workerId);

  if (result) {
    return NextResponse.json({ ok: true, result });
  }

  // Fallback to primary relay
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);
    const remoteRes = await fetch(
      `${PRIMARY_RELAY}/api/files/result?workerId=${encodeURIComponent(workerId)}`,
      { signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timeout);
    if (remoteRes.ok) {
      const data = await remoteRes.json();
      return NextResponse.json(data);
    }
  } catch {}

  return NextResponse.json({ ok: false, result: null }, { status: 404 });
}
