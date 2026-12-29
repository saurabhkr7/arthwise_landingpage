import { NextResponse } from "next/server";
import sharp from "sharp";
import fs from "fs/promises";
import os from "os";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export const runtime = "nodejs";

const MAX_INPUT_BYTES = 12 * 1024 * 1024;
const MAX_INPUT_PIXELS = 25_000_000;
const TARGET_MAX_WIDTH = 720;
const TARGET_MAX_HEIGHT = 260;

async function verifyOrganizerRequest(req: Request): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length <= 7) {
    return { ok: false, status: 401, message: "Organizer authentication is required to upload logos." };
  }

  const apiBase = (
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "https://api.arthhwise.com/api"
  ).replace(/\/$/, "");

  try {
    const verifyRes = await fetch(`${apiBase}/market-event/organizer/list`, {
      method: "GET",
      headers: { Authorization: authHeader },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (verifyRes.status === 401 || verifyRes.status === 403) {
      return { ok: false, status: verifyRes.status, message: "Organizer session is invalid or expired." };
    }
    if (!verifyRes.ok) {
      return { ok: false, status: 502, message: "Could not verify organizer credentials with API server." };
    }
    return { ok: true };
  } catch {
    return { ok: false, status: 502, message: "Could not reach API server to verify organizer session." };
  }
}

async function rasterizePdfFirstPage(pdfBuffer: Buffer): Promise<Buffer> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "arthwise-logo-pdf-"));
  const inputPath = path.join(tmpDir, `${crypto.randomUUID()}.pdf`);
  const outPrefix = path.join(tmpDir, "page");
  try {
    await fs.writeFile(inputPath, pdfBuffer);

    try {
      await execFileAsync("pdftoppm", ["-png", "-f", "1", "-l", "1", "-r", "300", "-singlefile", inputPath, outPrefix], {
        timeout: 15000,
      });
      return await fs.readFile(`${outPrefix}.png`);
    } catch {
      // Fall through to macOS sips / qlmanage
    }

    const sipsOut = path.join(tmpDir, "sips-out.png");
    try {
      await execFileAsync("/usr/bin/sips", ["-s", "format", "png", inputPath, "--out", sipsOut], {
        timeout: 15000,
      });
      return await fs.readFile(sipsOut);
    } catch {
      // Fall through to qlmanage
    }

    try {
      await execFileAsync("/usr/bin/qlmanage", ["-t", "-s", "1600", "-o", tmpDir, inputPath], {
        timeout: 15000,
      });
      return await fs.readFile(`${inputPath}.png`);
    } catch {
      throw new Error("PDF_RENDERER_UNAVAILABLE");
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function trimAndNormalizeToPng(inputBuffer: Buffer): Promise<{ buffer: Buffer; width: number; height: number }> {
  const sharpOpts = { density: 300, limitInputPixels: MAX_INPUT_PIXELS };
  let pipeline = sharp(inputBuffer, sharpOpts).ensureAlpha();

  try {
    const trimmed = await pipeline.trim({ threshold: 12 }).toBuffer();
    pipeline = sharp(trimmed, { limitInputPixels: MAX_INPUT_PIXELS });
  } catch {
    pipeline = sharp(inputBuffer, sharpOpts).ensureAlpha();
  }

  const { data, info } = await pipeline
    .resize({
      width: TARGET_MAX_WIDTH,
      height: TARGET_MAX_HEIGHT,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png({ compressionLevel: 9 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    width: info.width,
    height: info.height,
  };
}

export async function POST(req: Request) {
  try {
    const auth = await verifyOrganizerRequest(req);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ success: false, message: "No logo file uploaded." }, { status: 400 });
    }

    if (file.size > MAX_INPUT_BYTES) {
      return NextResponse.json(
        { success: false, message: "Logo file exceeds the 12 MB pre-compression limit." },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);
    const filename = String(file.name || "").toLowerCase();
    const mime = String(file.type || "").toLowerCase();
    const looksLikePdf = mime === "application/pdf" || filename.endsWith(".pdf") || rawBuffer.subarray(0, 5).toString("ascii") === "%PDF-";

    let workingBuffer: Buffer = rawBuffer;
    if (looksLikePdf) {
      try {
        workingBuffer = await rasterizePdfFirstPage(rawBuffer);
      } catch (err: any) {
        if (err?.message === "PDF_RENDERER_UNAVAILABLE") {
          return NextResponse.json(
            {
              success: false,
              message: "PDF conversion requires poppler/sips on this host. Export page 1 as PNG or SVG and upload it directly.",
            },
            { status: 422 }
          );
        }
        throw err;
      }
    }

    const normalized = await trimAndNormalizeToPng(workingBuffer);
    const dataUrl = `data:image/png;base64,${normalized.buffer.toString("base64")}`;

    return NextResponse.json({
      success: true,
      mimeType: "image/png",
      width: normalized.width,
      height: normalized.height,
      bytes: normalized.buffer.length,
      dataUrl,
    });
  } catch (error: any) {
    console.error("[prepare-logo] error:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Could not process this artwork file. Try exporting as PNG, JPEG, SVG, WebP, or PDF.",
      },
      { status: 400 }
    );
  }
}
