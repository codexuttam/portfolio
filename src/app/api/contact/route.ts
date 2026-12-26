import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { notifyTelegram } from "@/lib/notify";

function escapeCsv(value: string): string {
  // Wrap in quotes and escape internal quotes by doubling them
  return `"${value.replace(/"/g, '""')}"`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, message } = body;

    // Validation
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        { success: false, error: "Please provide your name." },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || typeof email !== "string" || !emailRegex.test(email.trim())) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid email address." },
        { status: 400 }
      );
    }

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json(
        { success: false, error: "Please enter a short message." },
        { status: 400 }
      );
    }

    const timestamp = new Date().toISOString();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();

    // Send the Telegram push in parallel with the CSV write
    const notification = notifyTelegram({
      name: cleanName,
      email: cleanEmail,
      message: cleanMessage,
      timestamp,
    });

    // CSV file location: data/messages.csv in project root
    const dataDir = path.join(process.cwd(), "data");
    const csvPath = path.join(dataDir, "messages.csv");

    const row = `${escapeCsv(timestamp)},${escapeCsv(cleanName)},${escapeCsv(
      cleanEmail
    )},${escapeCsv(cleanMessage)}\n`;

    let savedToCsv = false;
    try {
      await fs.mkdir(dataDir, { recursive: true });

      // Initialize header if the CSV does not exist yet
      try {
        await fs.access(csvPath);
      } catch {
        await fs.writeFile(csvPath, "Timestamp,Name,Email,Message\n", "utf-8");
      }

      await fs.appendFile(csvPath, row, "utf-8");
      savedToCsv = true;
    } catch (csvError) {
      // Read-only filesystems (e.g. serverless hosts) should not block the notification
      console.error("CSV write failed:", csvError);
    }

    const notified = await notification;

    if (!savedToCsv && !notified) {
      return NextResponse.json(
        { success: false, error: "Could not deliver your message. Please email me directly." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Message received and logged.",
    });
  } catch (error) {
    console.error("Error writing contact message to CSV:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error. Please try again later." },
      { status: 500 }
    );
  }
}

