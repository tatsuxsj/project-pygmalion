# Pygmalion

A body scanner and status screen for your own stats. You log weight and measurements whenever you decide to; every save recomputes body composition, proportions, symmetry, metabolism and a D&D-style attribute block, and paints the change onto a real human mesh you can rotate and click.

All four roadmap phases are implemented except pose presets (which need a rigged mesh): optional accounts with private profiles, profile intake, weigh-in, measurements, optional check-in, the composition engine, the append-only event log with history charts, the attribute sheet, the live 3D body with 21 selectable muscle regions, a body shape driven by your own girths and body fat, ghost overlays of past scans with a timeline scrubber, the full scan report, the vitals monitor strip, PWA install with offline logging, and the Bioscan (light) and Obsidian (dark) themes.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no profile the status screen offers **Set up profile** or **Load example data** (a 90-day cut with four full scans). The Profile page can replace or clear all data at any time.

- `npm test` runs the engine tests (estimators, trend, proportions, sheet).
- `npm run build` type-checks and builds for production.
- `npm run seed` resets the database and loads the example data from the command line.

## Data

Everything lives in an append-only `events` table (weigh_in, measurement, check_in) plus a single `profiles` row. Nothing is updated in place; delete a mistaken event on the History page and the sheet recomputes.

By default the app uses an embedded Postgres ([PGlite](https://pglite.dev)) stored in `./.data/pglite`, so it runs with no services. Set `DATABASE_URL` to a Postgres connection string to use a hosted database with the same schema (tables are created on first start).

## Engine

`src/engine` is pure TypeScript with no framework imports:

- `composition.ts`: US Navy circumference method, Jackson-Pollock 3 and 7 site, Siri, inverse-variance ensemble with published standard errors, lean and fat mass, FFMI normalised to 1.80 m, Casey Butt muscular ceiling, Katch-McArdle and Mifflin-St Jeor BMR, TDEE, metabolic age, WHtR, WHR, BMI.
- `trend.ts`: time-aware exponentially weighted trend and a least-squares slope, built for irregular logging.
- `proportions.ts`: McCallum "Grecian ideal" targets from the wrist, symmetry scoring.
- `attributes.ts`: reference-band scoring and the 3 to 20 ability mapping.
- `sheet.ts`: turns the profile and the event log into the full status sheet: groups, attributes, conditions, per-region cards, vitals, scans, data quality, milestone.

All measurements are stored metric (cm, kg, mm) and displayed in the profile's units.

## Body

`src/body` renders the MakeHuman base mesh (CC0) with its male, female, muscle, fat and lean morph targets from `public/body/pygmalion-body.bin`. The shape is parametric: sex, FFMI and body fat choose the morph blend, height scales the model, and each body part is then scaled radially so its circumference at the tape rings matches your measured girths (`fitGirths` in `src/body/mesh.ts`). The mesh is segmented at load into 21 anatomical regions with soft edges; regions are painted with the change since the previous measurement, light up on hover and pin on click to open their card. Measurement rings are fitted to the mesh at chest, waist, hips, arm, thigh and calf with callouts showing the latest girths.

Every measurement becomes a snapshot. The scrubber under the body overlays any past snapshot as a translucent ghost built from that day's girths, weight trend and body fat, so you can see the difference rather than read it.

## Scan report

`/scans` shows the full report for any scan: the ensemble body fat with each estimator's value, standard error and inverse-variance weight, lean and fat mass, FFMI and ceiling, every girth against the previous and first scan, proportion and symmetry scores, data quality as of that date, and the method behind each number.

## Tests, vitals, nutrition

The Log page has a Tests tab for occasional capability tests: one-rep maxes, grip, push-ups, plank, mile, vertical jump. Each sharpens an attribute: lifts and grip feed STR, the mile and steps feed END, the jump feeds DEX, push-ups and plank feed CON. Check-ins take SpO₂, HRV, steps, calories, protein and a one-line training session. Three or more days of calories give an adaptive TDEE (intake minus the weight trend's energy balance).

## People

One install holds a household or a coach's roster. `/people` lists profiles and switches the active one for this browser (cookie); every event and photo belongs to a profile.

## Import and export

`/import` reads CSV from scales and wearables (date column plus any of weight, body fat, resting HR, HRV, SpO₂, sleep, steps, calories, protein, blood pressure, matched by header name), Apple Health `export.xml` (weight, body fat, resting HR, HRV, SpO₂, steps, dietary energy and protein, sleep, aggregated per local day) and Pygmalion JSON exports. Imports are deduplicated per source and day. `/api/export?format=json|csv` downloads everything for the active profile.

## Photos

`/photos` stores front, side and back photos in the database (resized to 1400 px in the browser first) and compares any two side by side or overlaid, with a grid, four adjustable guide lines and scale and position nudges for the second photo.

## Overlays, share card, print

The body has three overlay modes: change since the previous measurement, distance from the Grecian target, and left-right symmetry. `/scans/card` renders a shareable summary card for any scan; the report and the card both have print styles for saving as PDF or image.

## Offline

The app installs as a PWA (`public/manifest.webmanifest`, `public/sw.js`). The service worker caches the shell and the body mesh in production. The log forms queue entries locally when the browser is offline and sync them to `/api/events` when it reconnects, which recomputes everything.

## Accounts

Accounts are off by default. On your own machine the app opens straight to the status screen, and every profile belongs to one implicit owner. Set `PYG_AUTH=required` to turn sign-in on, which the Dockerfile and hosting configs do.

With accounts on, every page, action and API route needs a signed-in account. Accounts are email and password; passwords are hashed with scrypt, sessions are server-side rows keyed by a hash of a 256-bit cookie token, and the cookie is HttpOnly, SameSite=Lax and Secure in production. Sign-in attempts are rate limited per address.

The first account to register becomes the owner and takes over any profiles that were seeded before accounts existed. After that, registration follows `PYG_SIGNUP`: `first` (default) closes it, `open` lets anyone with the URL register, `closed` blocks it entirely. One account can hold several profiles (People), and no account can see another's profiles, events or photos.

## Deploy

The app is one Node process plus a database. Two ways to run it hosted:

**Single container with the embedded database.** The Dockerfile builds the standalone Next server and keeps PGlite on a volume at `/data`. This is the simplest option for one person or a household and needs no external services.

```bash
fly launch --copy-config --no-deploy
fly volumes create pyg_data --size 1
fly deploy
```

The app name in `fly.toml` is `pygmalion`; if Fly reports it taken, `fly launch` offers a new one and rewrites the file. Once the app exists, pushes to `main` can deploy themselves: add a `FLY_API_TOKEN` repository secret (`fly tokens create deploy`) and set the repository variable `FLY_DEPLOY` to `true`; the workflow in `.github/workflows/deploy.yml` runs the tests and then `flyctl deploy`.

`render.yaml` does the same on Render (web service plus a persistent disk). Any Docker host works: mount a volume at `/data` and expose port 3000.

**Serverless with hosted Postgres.** On Vercel or similar, the filesystem does not persist, so set `DATABASE_URL` to a Postgres database (Neon, Supabase, RDS). The schema is created on first start. Import the GitHub repository, add `DATABASE_URL`, deploy, or use the button, which asks for that one variable:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Ftatsuxsj%2Fproject-pygmalion&env=DATABASE_URL&envDescription=Postgres%20connection%20string%20(Neon%2C%20Supabase%2C%20RDS).%20The%20schema%20is%20created%20on%20first%20start.&project-name=pygmalion&repository-name=project-pygmalion)

Either way, open the site once it is up and create the owner account. `/api/health` answers 200 once the database is reachable and is the health check the configs use.

## Not yet

Live OAuth device integrations (today's imports are file based), passkeys as a second sign-in method, and pose presets, which need a rigged mesh.
