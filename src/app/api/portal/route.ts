import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  listContactMessages,
  serializeMessagesToCsv,
} from "@/lib/messages-store";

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

    const messages = await listContactMessages();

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

  const messages = await listContactMessages();
  const csv = serializeMessagesToCsv(messages);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="messages.csv"',
    },
  });
}
