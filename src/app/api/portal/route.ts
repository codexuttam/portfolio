import { NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

function verifyAdminPassword(candidate: unknown): {
  configured: boolean;
  valid: boolean;
} {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) {
    return { configured: false, valid: false };
  }
  if (typeof candidate !== "string" || !candidate) {
    return { configured: true, valid: false };
  }

  // Hash both sides to fixed 32-byte buffers so timingSafeEqual never leaks length
  const candidateHash = crypto.createHash("sha256").update(candidate).digest();
  const expectedHash = crypto.createHash("sha256").update(expected).digest();
  return {
    configured: true,
    valid: crypto.timingSafeEqual(candidateHash, expectedHash),
  };
}

function parseCsv(text: string): string[][] {
  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"' && inQuotes && nextChar === '"') {
      currentField += '"';
      i++;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      currentRow.push(currentField);
      currentField = "";
    } else if ((char === "\r" || char === "\n") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") i++;
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow[0] !== "") {
        lines.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += char;
    }
  }

  if (currentField || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.length > 1 || currentRow[0] !== "") {
      lines.push(currentRow);
    }
  }

  return lines;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { password } = body;

    const auth = verifyAdminPassword(password);
    if (!auth.configured) {
      return NextResponse.json(
        { success: false, error: "Admin portal is not configured on the server." },
        { status: 503 }
      );
    }
    if (!auth.valid) {
      return NextResponse.json(
        { success: false, error: "Invalid admin password." },
        { status: 401 }
      );
    }

    const csvPath = path.join(process.cwd(), "data", "messages.csv");
    let content = "";

    try {
      content = await fs.readFile(csvPath, "utf-8");
    } catch {
      return NextResponse.json({
        success: true,
        messages: [],
        count: 0,
      });
    }

    const rows = parseCsv(content);
    if (rows.length <= 1) {
      return NextResponse.json({
        success: true,
        messages: [],
        count: 0,
      });
    }

    // Skip header row
    const dataRows = rows.slice(1);
    const messages = dataRows
      .map((row) => ({
        timestamp: row[0] || "",
        name: row[1] || "",
        email: row[2] || "",
        message: row[3] || "",
      }))
      .filter((m) => m.name || m.email || m.message)
      // Reverse so newest appears first
      .reverse();

    return NextResponse.json({
      success: true,
      count: messages.length,
      messages,
    });
  } catch (error) {
    console.error("Portal API error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to read portal data." },
      { status: 500 }
    );
  }
}

// Download raw CSV route (authenticated via x-admin-password header)
export async function GET(req: Request) {
  const password = req.headers.get("x-admin-password");
  const auth = verifyAdminPassword(password);

  if (!auth.configured) {
    return new NextResponse("Service Unavailable", { status: 503 });
  }
  if (!auth.valid) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const csvPath = path.join(process.cwd(), "data", "messages.csv");
  try {
    const file = await fs.readFile(csvPath, "utf-8");
    return new NextResponse(file, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="messages.csv"',
      },
    });
  } catch {
    return new NextResponse("Timestamp,Name,Email,Message\n", {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="messages.csv"',
      },
    });
  }
}

