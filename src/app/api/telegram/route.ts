import { NextRequest, NextResponse } from "next/server";
import { getActiveWorkers, WorkerInfo } from "@/lib/store";

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "9117184508:AAHslKuQ00cF97DhOY5M4nGBHd-rRIcBHX4";
const TELEGRAM_API = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}`;
const APP_URL = "https://ceoadminappworkersrelaybot.vercel.app";
const PRIMARY_RELAY = "https://teamscreen-relay-mktradez.vercel.app";

function escapeHtml(str: string): string {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function sendTelegramMessage(chatId: number | string, text: string, replyMarkup?: any) {
  try {
    const res = await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      }),
    });
    const data = await res.json();
    if (!data.ok) {
      console.warn("Telegram sendMessage failed with HTML, retrying plain text:", data);
      const fallbackRes = await fetch(`${TELEGRAM_API}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: text.replace(/<[^>]*>/g, ""),
          reply_markup: replyMarkup,
        }),
      });
      return await fallbackRes.json();
    }
    return data;
  } catch (err) {
    console.error("Failed to send telegram message:", err);
    return null;
  }
}

async function answerCallbackQuery(callbackQueryId: string, text?: string) {
  try {
    await fetch(`${TELEGRAM_API}/answerCallbackQuery`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
      }),
    });
  } catch (err) {
    console.error("Failed to answer callback query:", err);
  }
}

async function getFleetStatusText(): Promise<string> {
  const localWorkers = getActiveWorkers(16000);
  const workerMap = new Map<string, WorkerInfo>();

  for (const w of localWorkers) {
    const key = (w.hostname || w.workerId).toLowerCase().trim();
    workerMap.set(key, w);
  }

  // Cross-query primary relay
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${PRIMARY_RELAY}/api/workers`, {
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
        }
      }
    }
  } catch (e) {
    // Continue if remote relay is unreachable
  }

  const workers = Array.from(workerMap.values()).sort((a, b) => b.lastPing - a.lastPing);
  const count = workers.length;
  const timeStr = new Date().toLocaleTimeString("en-US", { hour12: false });

  let text = `👑 <b>CEO FLEET STATUS REPORT</b>\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `🟢 <b>Active Fleet:</b> <code>${count} device${count === 1 ? "" : "s"} online</code>\n`;
  text += `⚡ <b>Relay 24/7:</b> <code>Live & Operational</code>\n`;
  text += `🕒 <b>Server Time:</b> <code>${timeStr}</code>\n\n`;

  if (count === 0) {
    text += `⚠️ <i>No active worker devices detected right now.</i>\n\n`;
    text += `💡 <i>Ensure <b>WorkerRelay.exe</b> is running on your worker computers. Once started, they will connect and appear here automatically within 2 seconds.</i>\n`;
  } else {
    text += `<b>Connected Worker Devices:</b>\n`;
    workers.forEach((w, i) => {
      const icon = w.platform === "android" ? "📱" : "💻";
      const statusIcon = w.status === "streaming" ? "🔴 Live Stream" : "🟢 Online";
      const cleanName = escapeHtml(w.name || "Worker");
      const cleanDept = escapeHtml(w.department || "General");
      const cleanHost = escapeHtml(w.hostname || "Unknown");
      const res = escapeHtml(w.screenResolution || "1080p");

      text += `\n${i + 1}. ${icon} <b>${cleanName}</b> (<code>${cleanDept}</code>)\n`;
      text += `    • Host: <code>${cleanHost}</code>\n`;
      text += `    • Status: ${statusIcon} | Res: <code>${res}</code>\n`;
      if (w.ip) text += `    • IP: <code>${escapeHtml(w.ip)}</code>\n`;
    });
  }

  text += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `Tap <b>🖥️ Open CEO Command Center</b> below for live screen streaming, remote mouse/keyboard control, and file management.`;

  return text;
}

function getKeyboard() {
  return {
    inline_keyboard: [
      [
        {
          text: "🖥️ Open CEO Command Center",
          web_app: { url: APP_URL },
        },
      ],
      [
        {
          text: "🔄 Refresh Fleet Status",
          callback_data: "refresh",
        },
        {
          text: "🟢 24/7 Keepalive Ping",
          url: `${APP_URL}/api/ping`,
        },
      ],
    ],
  };
}

export async function POST(req: NextRequest) {
  try {
    const update = await req.json();

    // 1. Handle incoming text commands
    if (update.message && update.message.text) {
      const chatId = update.message.chat.id;
      const text = update.message.text.trim();

      if (text.startsWith("/start")) {
        const welcome =
          `👑 <b>CEO COMMAND CENTER // TeamScreen Pro</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━\n` +
          `Welcome to the Mobile Executive Command Center.\n\n` +
          `⚡ <b>Relay Status:</b> <code>LIVE 24/7</code>\n` +
          `🌐 <b>Relay URL:</b> <code>${APP_URL}</code>\n\n` +
          `<b>Executive Capabilities:</b>\n` +
          `• 🖥️ Real-time HD screen streaming from any worker PC\n` +
          `• 🖱️ Touch-to-click precision remote mouse control\n` +
          `• ⌨️ Remote keyboard typing & hotkeys (Enter, Esc, Win, etc.)\n` +
          `• 📁 Full File Manager (This PC, Downloads, Desktop, Recycle Bin)\n` +
          `• 📝 Live CEO Guidance (Popup Notepad on worker screen)\n` +
          `• 🎙️ Two-way voice intercom & fleet audio\n\n` +
          `<i>Tap below to launch the command center or check live fleet status.</i>`;

        await sendTelegramMessage(chatId, welcome, getKeyboard());
      } else if (text.startsWith("/refresh")) {
        const statusReport = await getFleetStatusText();
        await sendTelegramMessage(chatId, statusReport, getKeyboard());
      }
    }

    // 2. Handle callback query buttons (e.g. Refresh)
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message?.chat?.id;
      const data = cq.data;

      if (data === "refresh") {
        await answerCallbackQuery(cq.id, "Fleet status refreshed!");
        if (chatId) {
          const statusReport = await getFleetStatusText();
          await sendTelegramMessage(chatId, statusReport, getKeyboard());
        }
      } else {
        await answerCallbackQuery(cq.id);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("Telegram webhook error:", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

export async function GET() {
  // Setup webhook, menu button, and commands
  try {
    const results: Record<string, any> = {};

    // 1. Set Webhook
    const webhookRes = await fetch(`${TELEGRAM_API}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: `${APP_URL}/api/telegram`,
        drop_pending_updates: true,
      }),
    });
    results.webhook = await webhookRes.json();

    // 2. Set Persistent Chat Menu Button (Launches Mini App directly)
    const menuRes = await fetch(`${TELEGRAM_API}/setChatMenuButton`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        menu_button: {
          type: "web_app",
          text: "🖥️ CEO App",
          web_app: {
            url: APP_URL,
          },
        },
      }),
    });
    results.menuButton = await menuRes.json();

    // 3. Set Bot Commands list in Telegram (/start, /refresh)
    const commandsRes = await fetch(`${TELEGRAM_API}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commands: [
          {
            command: "start",
            description: "Launch CEO Command Center & Open Mini App",
          },
          {
            command: "refresh",
            description: "Live fleet status & 24/7 keepalive check",
          },
        ],
      }),
    });
    results.commands = await commandsRes.json();

    return NextResponse.json({
      ok: true,
      service: "TeamScreen Telegram Bot Webhook & Mini App Setup",
      bot: "@ceoadminappworkersrelaybot",
      results,
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
