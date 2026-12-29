import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { addPhoto } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { currentUser } from "@/auth/session";

/** Upload one photo (already resized in the browser). */
export async function POST(req: Request) {
  if (!(await currentUser())) return NextResponse.json({ error: "sign in required" }, { status: 401 });
  const pid = await activeProfileId();
  const fd = await req.formData();
  const file = fd.get("photo"); const view = String(fd.get("view") ?? "front"); const taken = String(fd.get("takenAt") ?? "");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "no photo" }, { status: 400 });
  if (file.size > 2_000_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  const mime = file.type || "image/jpeg";
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) return NextResponse.json({ error: "unsupported type" }, { status: 415 });
  const t = taken ? new Date(taken) : new Date();
  const id = await addPhoto(pid, Number.isNaN(t.getTime()) ? new Date() : t, ["front", "side", "back"].includes(view) ? view : "front", mime, Buffer.from(await file.arrayBuffer()));
  revalidatePath("/photos");
  return NextResponse.json({ id });
}
