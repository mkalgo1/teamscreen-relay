import { NextRequest, NextResponse } from "next/server";
import { getActiveWorkers } from "@/lib/store";

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "9117184508:AAHslKuQ00cF97DhOY5M4nGBHd-rRIcBHX4";
const TELEGRAM_API = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}`;
const APP_URL = "https://ceoadminappworkersrelaybot.vercel.app";

async function sendTelegramMessage(chatId: number | string, text: string, replyMarkup?: any) {
  try {
    const res = await fetch(`${TELEGRAM_API}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "Markdown",
        reply_markup: replyMarkup,
      }),
    });
    return await res.json();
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

function getFleetStatusText(): string {
  const workers = getActiveWorkers(16000);
  const count = workers.length;
  const timeStr = new Date().toLocaleTimeString("en-US", { hour12: false });

  let text = `📡 *CEO FLEET STATUS REPORT*\n`;
  text += `━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `🟢 *Active Fleet:* ${count} device${count === 1 ? "" : "s"} online\n`;
  text += `⚡ *24/7 Relay:* Live & Operational\n`;
  text += `🕒 *Server Time:* ${timeStr}\n\n`;

  if (count === 0) {
    text += `_No active worker devices detected right now._\n`;
    text += `_Start WorkerRelay on your worker PCs to stream._\n`;
  } else {
    text += `*Connected Devices:*\n`;
    workers.forEach((w, i) => {
      const icon = w.platform === "android" ? "📱" : "💻";
      const statusIcon = w.status === "streaming" ? "🔴 Live Stream" : "🟢 Online";
      text += `${i + 1}. ${icon} *${w.name || "Worker"}* (${w.department || "General"})\n`;
      text += `    • Host: \`${w.hostname || "Unknown"}\`\n`;
      text += `    • Status: ${statusIcon} | Res: ${w.screenResolution || "HD"}\n`;
      if (w.ip) text += `    • IP: \`${w.ip}\`\n`;
    });
  }

  text += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  text += `Tap *🖥️ Open CEO Command Center* below for full real-time screen control, mouse/keyboard input, and file explorer.`;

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
          `👑 *CEO COMMAND CENTER* // *TeamScreen Pro*\n` +
          `━━━━━━━━━━━━━━━━━━━━━\n` +
          `Welcome to the Mobile Executive Command Center.\n\n` +
          `⚡ *Relay Status:* Live 24/7\n` +
          `🌐 *Relay URL:* \`${APP_URL}\`\n\n` +
          `With this bot and Mini App you can:\n` +
          `• 🖥️ View real-time HD screen streams from any worker PC\n` +
          `• 🖱️ Remote touch-to-click precision mouse control\n` +
          `• ⌨️ Remote keyboard typing & hotkeys (Enter, Esc, Win, etc.)\n` +
          `• 📁 Full File Manager (Browse, Download, Upload, Run, Recycle Bin)\n` +
          `• 📝 Live CEO Guidance (Notepad pop-up on worker screen)\n` +
          `• 🎙️ Two-way voice intercom & fleet audio\n\n` +
          `_Tap below to launch the command center or check status._`;

        await sendTelegramMessage(chatId, welcome, getKeyboard());
      } else if (text.startsWith("/refresh")) {
        const statusReport = getFleetStatusText();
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
          const statusReport = getFleetStatusText();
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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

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
