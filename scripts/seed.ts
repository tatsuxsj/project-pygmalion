/**
 * Local development seed: resets profile 1, loads the 90-day example, and makes sure a dev account exists.
 * Dev account: dev@pygmalion.local / the PYG_SEED_PASSWORD env var, default "pygmalion-dev-pass".
 * Only for local use; a hosted install creates its owner account through the sign-up page.
 */
import { createUser, findUserByEmail, resetProfile } from "../src/db/repo";
import { seedExample } from "../src/db/seed";
import { hashPassword } from "../src/auth/password";

const EMAIL = "dev@pygmalion.local";
const PASSWORD = process.env.PYG_SEED_PASSWORD ?? "pygmalion-dev-pass";

async function main() {
  let user = await findUserByEmail(EMAIL);
  if (!user) { const u = await createUser(EMAIL, "Dev", await hashPassword(PASSWORD)); user = { ...u, passwordHash: "" }; console.log(`Created ${EMAIL}`); }
  await resetProfile(1);
  const r = await seedExample(1, user.id);
  console.log(`Seeded ${r.events} events for profile 1 owned by ${EMAIL}.`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
