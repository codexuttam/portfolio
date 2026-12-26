// Helper: prints your Telegram chat ID after you message your bot once.
// Usage: TELEGRAM_BOT_TOKEN=xxxx node scripts/telegram-chat-id.mjs
//   or put TELEGRAM_BOT_TOKEN in .env.local and run: node --env-file=.env.local scripts/telegram-chat-id.mjs

const token = process.env.TELEGRAM_BOT_TOKEN;

if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN first.");
  process.exit(1);
}

const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates`);
const data = await res.json();

if (!data.ok) {
  console.error("Telegram error:", data.description);
  process.exit(1);
}

const chats = new Map();
for (const update of data.result) {
  const chat = update.message?.chat;
  if (chat) chats.set(chat.id, chat.username || chat.first_name || "");
}

if (chats.size === 0) {
  console.log("No messages found. Send any message to your bot in Telegram, then rerun.");
} else {
  for (const [id, label] of chats) {
    console.log(`TELEGRAM_CHAT_ID=${id}   (${label})`);
  }
}
