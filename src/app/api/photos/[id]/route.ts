import { NextResponse } from "next/server";
import { getPhoto } from "@/db/repo";
import { activeProfileId } from "@/db/active";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params; const pid = await activeProfileId();
  const photo = await getPhoto(pid, Number(id));
  if (!photo) return new NextResponse("not found", { status: 404 });
  return new NextResponse(new Uint8Array(photo.bytes), { headers: { "content-type": photo.mime, "cache-control": "private, max-age=3600" } });
}
