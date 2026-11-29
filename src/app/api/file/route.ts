import { get } from "@vercel/blob";
import { NextResponse, type NextRequest } from "next/server";

const allowedFilename = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp|gif|pdf)$/i;

export async function GET(request: NextRequest) {
  const filename = request.nextUrl.searchParams.get("name");
  if (!filename || !allowedFilename.test(filename)) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const result = await get(`uploads/${filename}`, {
    access: "private",
    ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
  });
  if (!result) return new NextResponse("File not found.", { status: 404 });

  if (result.statusCode === 304) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: result.blob.etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": result.blob.contentType,
      "X-Content-Type-Options": "nosniff",
      ETag: result.blob.etag,
      "Cache-Control": "private, no-cache",
    },
  });
}
