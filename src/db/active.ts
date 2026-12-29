import { cookies } from "next/headers";
import { getProfile, listProfiles } from "./repo";
import type { Profile } from "@/engine/types";

export const PROFILE_COOKIE = "pyg-profile";

/** The profile the current browser is viewing: the cookie if it points at a real profile, else the first profile, else id 1 (no row yet). */
export async function activeProfileId(): Promise<number> {
  const jar = await cookies();
  const raw = jar.get(PROFILE_COOKIE)?.value;
  const id = raw ? Number(raw) : NaN;
  if (Number.isInteger(id) && id > 0) { const p = await getProfile(id); if (p) return id; }
  const all = await listProfiles();
  return all[0]?.id ?? 1;
}

export async function activeProfile(): Promise<Profile | null> {
  return getProfile(await activeProfileId());
}
