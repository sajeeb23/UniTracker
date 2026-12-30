# UniTracker — 40/60 Academic Command Center

A production-ready, multi-user, self-hostable **Web + Android-first** academic management and enforcement system for **40/60 assessment** and **weekend/evening batch** university programs.

## Key Features
- **Strict Multi-User Isolation:** Every query is scoped by `user_id` **and** enforced with PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`). Uploaded PDFs live privately under `users/{user_id}/imports/{snapshot_id}.pdf`.
- **Optional Batch Sharing Layer:** Join a shared code (e.g., `36th-CSE-EVE-A`) to pull routines, verified Meet links, and notices while keeping transcripts, CGPA, supples/retakes, and grades 100% private.
- **Result PDF Importer & Dual-Mode CGPA Engine:** Coordinate-based parser handles shifted columns, `F*(S)`, `F*(R)`, `clear(S)`, missing CH, duplicate rows, and draft disclaimers; snapshot diffing; `manual_cgpa` / `is_manual_override` preserved across re-uploads.
- **40/60 Command Grid & Recovery Lane:** Live `Earned / 60`, `Buffer vs. Target`, `Final Exam Floor` (`A+ / 80`, `A / 75`), traffic-light risk flags, and separate Supple / Lab Retake Queue.
- **Google Classroom Sync + Manual Notice Inbox:** Classroom OAuth (with graceful fallback for restricted institutional Workspaces) + WhatsApp/Messenger paste parser with `Needs Confirmation` inbox.
- **Aggressive Escalation Engine:** Hybrid Android FCM + exact local alarms (`@notifee`) + Web Push (VAPID) with `Join Class` action, `Snooze 5m (Max 2)` cap, `T-72h / T-24h / T-6h / T-2h` submission escalations, and `End-of-Slot + 5m` attendance gate.

## Running without login (current default)

`AUTH_DISABLED=true` skips the login screen and uses a single local account (the oldest existing one, so earlier data stays visible).
The site only listens on `127.0.0.1`. Do not put it online in this mode: anyone who can open it can read and change everything.
Set `AUTH_DISABLED=false` to bring the login back.

Class and deadline alarms fire only while the site is open in a browser tab.

## Quick Start (Self-Hosted Docker Compose)

```bash
cp .env.example .env
# Edit .env with strong JWT, Postgres, Redis, MinIO, and OAuth secrets
docker compose up -d --build
```

- Web / PWA: `https://localhost` (or `http://localhost` during local testing)
- FastAPI Docs: `https://localhost/docs`
- Health check: `https://localhost/health`

## Local Development

### Backend
```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

### Worker & Scheduler
```bash
cd backend
arq app.workers.arq_settings.WorkerSettings
```

### Web / PWA
```bash
npm install
npm run dev:web
```

### Mobile (Android-first Expo)
Because `@notifee/react-native` and exact Android alarms require native modules, build a dev client with EAS or locally:
```bash
cd apps/mobile
npx expo prebuild --platform android
npx expo run:android
```

## Architecture
- `backend/` — Python 3.12, FastAPI, SQLAlchemy 2.0 (async), Alembic, ARQ worker, PyMuPDF/pdfplumber/Tesseract parser
- `packages/shared/` — Shared TypeScript types, API client, and 40/60 math engine
- `apps/web/` — Next.js 15 App Router + PWA + Service Worker (Web Push)
- `apps/mobile/` — Expo / React Native (Android-first) + FCM + `@notifee` exact local alarms
- `infra/` — PostgreSQL init SQL and MinIO private bucket bootstrap script
