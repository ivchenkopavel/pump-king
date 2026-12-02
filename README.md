# Pump King 👑

Offline-first gym log built around a Goncharov-style 4-day program (back + delts priority).

- **Program & cycle** — pre-built workout schemes (I/III legs·back·rear delts, II/IV chest·delts) and an active cycle:
  Entry (2 wk, −2 sets → 2–3 sets) → Loading (5 sets, until decline) → Recovery (3 wk, 3 sets, −12.5%) →
  Supercompensation (6 wk) → Stabilization (4;5;4;5;5;4). All editable.
- **Logging** — sets prefilled from your previous workout; completing a set carries its weight forward;
  switch any exercise mid-workout; rest timer.
- **Math** — V (Σ weight×reps, t), n (Σ reps), I = V/n, t (first→last set). Abs excluded, pull-ups use bodyweight,
  one-arm lifts count both sides.
- **Stats** — tonnage by workout and by week (with the book's level bands), workout comparison, per-exercise progress.
- **Data** — IndexedDB on device, Excel (.xlsx) export, JSON backup, device sync via a secret GitHub Gist.
- **PWA** — installable, works fully offline.

## Develop

```bash
npm install
npm run dev     # http://localhost:5173
npm test
npm run build   # → dist/
```

## Deploy (GitHub Pages)

1. Push this repo to GitHub (branch `main`).
2. Repo → Settings → Pages → Source: **GitHub Actions**.
3. Every push to `main` tests, builds and deploys to `https://<user>.github.io/<repo>/`.

## Sync between devices

Settings → Sync: create a GitHub token with only the `gist` scope and paste it on each device.
Pump King finds (or creates) a secret gist named “Pump King sync” and merges records by last edit.
