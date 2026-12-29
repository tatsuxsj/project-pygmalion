# Pygmalion

A body scanner and status screen for your own stats. You log weight and measurements whenever you decide to; every save recomputes body composition, proportions, symmetry, metabolism and a D&D-style attribute block, and paints the change onto a real human mesh you can rotate and click.

Phase 1 (Baseline) is implemented: profile intake, weigh-in, measurements, optional check-in, the composition engine, the append-only event log with history charts, the attribute sheet, the live 3D body with 21 selectable muscle regions, the vitals monitor strip, and the Bioscan (light) and Obsidian (dark) themes.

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

`src/body` renders the MakeHuman base mesh (CC0) with its male and female morph targets from `public/body/pygmalion-body.bin`. The mesh is segmented at load into 21 anatomical regions with soft edges; regions are painted with the change since the previous measurement, light up on hover and pin on click to open their card. Measurement rings are fitted to the mesh at chest, waist, hips, arm, thigh and calf with callouts showing the latest girths.

## Not yet

Authentication and multi-user, PWA and offline logging, smart-scale and health imports, photos and ghost overlays of past scans, per-region blend shapes driven by your own girths, and wearable vitals (SpO₂, HRV) are later phases.
