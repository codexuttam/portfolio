// Sends a Telegram push notification for new contact form messages.
// Requires TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID environment variables.

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface ContactPayload {
  name: string;
  email: string;
  message: string;
  timestamp: string;
}

export async function notifyTelegram({
  name,
  email,
  message,
  timestamp,
}: ContactPayload): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn("Telegram notification skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set.");
    return false;
  }

  const time = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(timestamp));

  // Telegram messages are capped at 4096 chars
  const trimmedMessage =
    message.length > 3500 ? `${message.slice(0, 3500)}...` : message;

  const text = [
    "📬 <b>New portfolio message</b>",
    "",
    `<b>From:</b> ${escapeHtml(name)}`,
    `<b>Email:</b> ${escapeHtml(email)}`,
    `<b>Time:</b> ${time} IST`,
    "",
    escapeHtml(trimmedMessage),
  ].join("\n");

  const gmailReply = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    email
  )}&su=${encodeURIComponent("Re: Message to Uttamraj Singh")}`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: {
          inline_keyboard: [[{ text: "Reply in Gmail", url: gmailReply }]],
        },
      }),
    });

    if (!res.ok) {
      console.error("Telegram notification failed:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error("Telegram notification error:", error);
    return false;
  }
}
