import { resetAll } from "../src/db/repo";
import { seedExample } from "../src/db/seed";

resetAll().then(() => seedExample()).then((r) => { console.log(`Seeded ${r.events} events.`); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
