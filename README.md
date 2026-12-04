# FoodExer

**FoodExer** is a self-hosted nutrition discovery, guided exercise demonstration, and daily calorie-balance tracking web application built with Vite, Vanilla JavaScript, Vercel Serverless Functions, and Neon PostgreSQL.

- **Live Demo:** [https://foodexer.vercel.app](https://foodexer.vercel.app)

---

## Key Features

- **Self-Hosted Neon PostgreSQL Catalog:** Stores normalized exercises and food/recipe records in Neon PostgreSQL (`exercises` and `foods` tables).
- **Write-Through Caching from Free Public Sources:** Automatically queries **free-exercise-db** (with **wger** secondary fallback) for exercises and **TheMealDB** + **Open Food Facts** for foods when Neon has no local match, persisting valid results into Neon.
- **High-Resolution Exercise Demonstrations:** Displays two-frame exercise poses with hover/focus and touch-friendly animation toggles (`prefers-reduced-motion` aware) and SVG fallbacks.
- **Collapsible Exercise Instructions:** Accessible `<details>` instruction drawers on each exercise card with `align-items: start` grid alignment.
- **Nutrition & Macro Search:** Displays calories, protein, carbohydrates, and fat badges (`N/A` when unavailable—never fabricated) alongside full recipe/product detail modals.
- **Daily Calorie & Macro Tracking:** Persists logged foods and workouts by local calendar date (`YYYY-MM-DD`) and computes Calories Consumed, Calories Burned, Net Calories, Protein, Carbs, and Fat.
- **Global Settings Drawer:**
  - **Dark & Light Mode** persisted in `localStorage` with zero-flash initial theme detection.
  - **Optional RapidAPI Provider Toggle** (`Self-Hosted Neon DB` default vs. `RapidAPI Live`) with automatic Neon fallback, toast notifications, and an active data-source badge.

---

## Technology Stack

- **Frontend:** Vite 6, Vanilla ES Modules (`src/js/`), HTML5, CSS3 custom properties
- **Backend:** Vercel Serverless Functions (`api/`)
- **Database:** Neon PostgreSQL via `@neondatabase/serverless`
- **Open-Source / Public Datasets:**
  - `free-exercise-db` (`yuhonas/free-exercise-db`)
  - TheMealDB
  - Open Food Facts
  - wger Workout Manager API (secondary exercise fallback)

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` (or `.env.local`) and fill in your credentials:

```env
# Neon PostgreSQL connection string (server-side only)
DATABASE_URL=

# Secret for signing HTTP-only session JWTs (server-side only)
# Generate: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
AUTH_JWT_SECRET=

# Admin secret for protected POST /api/exercise and POST /api/food endpoints
ADMIN_API_SECRET=

# Optional: only required if using the RapidAPI Live provider toggle in Settings
FOODEXER_API_KEY=
```

> **Security Note:** Never commit `.env`, `.env.local`, or secret files, and never prefix server-side secrets with `VITE_` or expose them in frontend JavaScript.

---

## Database Setup and Seeding

The database schema is defined in `api/db/schema.sql` (`exercises` and `foods` tables with lowercase search indexes).

With `DATABASE_URL` configured in `.env`, initialize the schema and seed the catalog:

```bash
npm run seed
```

`scripts/seed-self-hosted.js` ensures the tables and indexes exist, imports the `free-exercise-db` dataset (876 exercises) and initial public food records from TheMealDB and Open Food Facts, and reports imported, updated, skipped, and failed counts.

---

## Development and Build Commands

```bash
npm run dev      # Start Vite dev server with local /api/* serverless middleware
npm run start    # Alias for Vite dev server
npm run build    # Build production bundle into dist/
npm run preview  # Preview production build locally
npm run lint     # Run ESLint across src/js/**/*.{js,mjs}
npm run migrate  # Apply non-destructive schema migration (users + user_logs)
npm run seed     # Create schema (if needed) and seed Neon PostgreSQL
```

---

## Project Structure

```text
foodexer/
├── api/
│   ├── db/
│   │   ├── neon.js           # Neon client, normalizers, and write-through helpers
│   │   └── schema.sql        # PostgreSQL DDL for exercises and foods
│   ├── exercise/
│   │   └── bodypart.js       # Adapter delegating to /api/exercise
│   ├── food/
│   │   ├── recipe.js         # Adapter delegating to /api/food
│   │   └── search.js         # Adapter delegating to /api/food
│   ├── exercise.js           # GET (Neon-first + free fallback) & POST (admin)
│   └── food.js               # GET (Neon-first + free fallback) & POST (admin)
├── scripts/
│   └── seed-self-hosted.js   # Idempotent Neon seeding script
├── src/
│   ├── css/                  # Theme tokens, layout, food, and exercise styles
│   ├── js/                   # Modular ES modules (settings, toast, dailyLog, lists)
│   ├── pages/                # food.html, exercise.html, about.html, site.html, attribution.html
│   ├── public/               # Static icons, WebP/SVG images, dev JSON fixtures
│   └── index.html            # Modern landing page with hero, access card, and daily snapshot
├── .env.example
├── package.json
├── vercel.json               # Security headers
└── vite.config.js            # Multi-page Vite config + local /api/* dev middleware
```

---

## API and Data Architecture

1. **Neon-First Search:** `GET /api/exercise` and `GET /api/food` query Neon PostgreSQL first using parameterized `ILIKE` filters.
2. **Free-Source Fallback & Write-Through Caching:** When Neon has no matching rows (or `DATABASE_URL` is not configured), the API queries `free-exercise-db` / `wger` (exercises) or TheMealDB / Open Food Facts (foods), normalizes the response, and writes new records through to Neon using `ON CONFLICT (slug) DO NOTHING`.
3. **Optional RapidAPI Override:** When the user enables **RapidAPI Live** in Settings, the frontend sends `?provider=rapidapi` and `X-Api-Provider: rapidapi`. The server uses `process.env.FOODEXER_API_KEY` and automatically falls back to Neon if RapidAPI is unavailable, updating the UI source badge and notifying the user via toast.
4. **Protected Admin Endpoints:** `POST /api/exercise` and `POST /api/food` require `ADMIN_API_SECRET` (`Authorization: Bearer <secret>` or `x-admin-secret` header).
