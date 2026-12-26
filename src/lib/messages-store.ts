import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { getStore } from "@netlify/blobs";

export interface StoredMessage {
  timestamp: string;
  name: string;
  email: string;
  message: string;
}

const STORE_NAME = "contact-messages";
const CSV_HEADER = "Timestamp,Name,Email,Message\n";

function escapeCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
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

export function serializeMessagesToCsv(messages: StoredMessage[]): string {
  const chronological = [...messages].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );
  const rows = chronological.map(
    (m) =>
      `${escapeCsv(m.timestamp)},${escapeCsv(m.name)},${escapeCsv(
        m.email
      )},${escapeCsv(m.message)}\n`
  );
  return CSV_HEADER + rows.join("");
}

export async function saveContactMessage(record: StoredMessage): Promise<boolean> {
  // 1. Primary: Netlify Blobs (automatic persistent cloud store on Netlify)
  try {
    const store = getStore({ name: STORE_NAME, consistency: "strong" });
    const key = `${record.timestamp}_${crypto.randomUUID()}`;
    await store.setJSON(key, record);
    return true;
  } catch (err) {
    if ((err as Error)?.name !== "MissingBlobsEnvironmentError") {
      console.error("Netlify Blobs write failed:", err);
    }
  }

  // 2. Fallback for local development (`next dev`): append to data/messages.csv
  try {
    const dataDir = path.join(process.cwd(), "data");
    const csvPath = path.join(dataDir, "messages.csv");
    await fs.mkdir(dataDir, { recursive: true });

    try {
      await fs.access(csvPath);
    } catch {
      await fs.writeFile(csvPath, CSV_HEADER, "utf-8");
    }

    const row = `${escapeCsv(record.timestamp)},${escapeCsv(
      record.name
    )},${escapeCsv(record.email)},${escapeCsv(record.message)}\n`;
    await fs.appendFile(csvPath, row, "utf-8");
    return true;
  } catch (csvError) {
    console.error("Local CSV write failed:", csvError);
    return false;
  }
}

export async function listContactMessages(): Promise<StoredMessage[]> {
  // 1. Primary: Netlify Blobs
  try {
    const store = getStore({ name: STORE_NAME, consistency: "strong" });
    const { blobs } = await store.list();
    const items = await Promise.all(
      blobs.map(
        (b) => store.get(b.key, { type: "json" }) as Promise<StoredMessage | null>
      )
    );

    return items
      .filter((m): m is StoredMessage =>
        Boolean(m && (m.name || m.email || m.message))
      )
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  } catch (err) {
    if ((err as Error)?.name !== "MissingBlobsEnvironmentError") {
      console.error("Netlify Blobs read failed:", err);
    }
  }

  // 2. Fallback for local development: read data/messages.csv
  const csvPath = path.join(process.cwd(), "data", "messages.csv");
  try {
    const content = await fs.readFile(csvPath, "utf-8");
    const rows = parseCsv(content);
    if (rows.length <= 1) return [];

    return rows
      .slice(1)
      .map((row) => ({
        timestamp: row[0] || "",
        name: row[1] || "",
        email: row[2] || "",
        message: row[3] || "",
      }))
      .filter((m) => m.name || m.email || m.message)
      .reverse();
  } catch {
    return [];
  }
}
