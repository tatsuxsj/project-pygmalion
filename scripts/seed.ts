import { resetProfile } from "../src/db/repo";
import { seedExample } from "../src/db/seed";

resetProfile(1).then(() => seedExample(1)).then((r) => { console.log(`Seeded ${r.events} events.`); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
