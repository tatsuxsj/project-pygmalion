import { redirect } from "next/navigation";
import { getProfile, listPhotos } from "@/db/repo";
import { activeProfileId } from "@/db/active";
import { PhotoCompare, PhotoUpload } from "@/components/PhotoTools";
import { removePhoto } from "../actions";

export const dynamic = "force-dynamic";

export default async function PhotosPage() {
  const pid = await activeProfileId(); const profile = await getProfile(pid); if (!profile) redirect("/profile");
  const photos = await listPhotos(pid);
  return (
    <div className="page">
      <h1>Photos</h1>
      <p className="lead">Front, side and back after each full scan. The tape says what changed; the photos show it. Compare any two with alignment guides so distance and posture stop lying.</p>
      <div className="form" style={{ marginTop: 20, gap: 20 }}>
        <PhotoUpload />
        <PhotoCompare photos={photos.map((p) => ({ id: p.id, takenAt: p.takenAt, view: p.view }))} />
        {photos.length > 0 && (
          <div className="card">
            <div className="ph"><span>All photos</span><span>{photos.length}</span></div>
            <div className="grid4" style={{ marginTop: 10 }}>
              {photos.map((p) => (
                <div key={p.id} style={{ display: "grid", gap: 6 }}>
                  <img src={`/api/photos/${p.id}`} alt={`${p.view} ${p.takenAt}`} style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 6, border: "1px solid var(--hl)" }} />
                  <div className="r" style={{ minHeight: 0 }}><span className="mono" style={{ fontSize: 11 }}>{p.view} · {new Date(p.takenAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "2-digit" })}</span><form action={removePhoto}><input type="hidden" name="id" value={p.id} /><button className="x" type="submit">delete</button></form></div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
