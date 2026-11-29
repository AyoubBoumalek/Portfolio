import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/api-auth";

// Vercel Functions reject request bodies larger than 4.5 MB. Leave room for multipart overhead.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);

function detectExtension(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return ".jpg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return ".webp";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))) return ".gif";
  if (bytes.length >= 5 && bytes.toString("ascii", 0, 5) === "%PDF-") return ".pdf";
  return null;
}

export async function POST(request: NextRequest) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data with a file field." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a file to upload using the file field." }, { status: 400 });
  }
  if (!acceptedTypes.has(file.type)) {
    return NextResponse.json({ error: "Allowed formats are JPEG, PNG, WebP, GIF, and PDF." }, { status: 415 });
  }

  const isPdf = file.type === "application/pdf";
  const maxBytes = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (file.size === 0 || file.size > maxBytes) {
    return NextResponse.json(
      { error: "Files must be 4 MB or smaller." },
      { status: 413 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const extension = detectExtension(bytes);
  const mimeExtensions: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "application/pdf": ".pdf",
  };
  if (!extension || extension !== mimeExtensions[file.type]) {
    return NextResponse.json({ error: "The file contents do not match the selected file type." }, { status: 415 });
  }

  const filename = `${randomUUID()}${extension}`;
  try {
    await put(`uploads/${filename}`, file, {
      access: "private",
      addRandomSuffix: false,
      contentType: file.type,
    });
    return NextResponse.json({ url: `/api/file?name=${encodeURIComponent(filename)}` }, { status: 201 });
  } catch (error) {
    console.error("Could not upload portfolio file to Vercel Blob.", error);
    return NextResponse.json(
      { error: "File storage is unavailable. Connect a Vercel Blob store to this project and make sure BLOB_READ_WRITE_TOKEN is configured." },
      { status: 503 },
    );
  }
}
