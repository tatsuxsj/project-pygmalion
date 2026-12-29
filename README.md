# Pygmalion

A body scanner and status screen for your own stats. You log weight and measurements whenever you decide to; every save recomputes body composition, proportions, symmetry, metabolism and a D&D-style attribute block, and paints the change onto a real human mesh you can rotate and click.

Phase 1 (Baseline) and Phase 2 (Full sheet) are implemented: profile intake, weigh-in, measurements, optional check-in, the composition engine, the append-only event log with history charts, the attribute sheet, the live 3D body with 21 selectable muscle regions, a body shape driven by your own girths and body fat, ghost overlays of past scans with a timeline scrubber, the full scan report, the vitals monitor strip, PWA install with offline logging, and the Bioscan (light) and Obsidian (dark) themes.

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

## Offline

The app installs as a PWA (`public/manifest.webmanifest`, `public/sw.js`). The service worker caches the shell and the body mesh in production. The log forms queue entries locally when the browser is offline and sync them to `/api/events` when it reconnects, which recomputes everything.

## Not yet

Authentication and multi-user, smart-scale and health imports, photo comparison, capability tests, wearable vitals (SpO₂, HRV) and a coach roster are later phases.
