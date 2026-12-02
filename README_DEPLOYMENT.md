# Deployment Guide

This guide covers deploying **Kin (HiveHold)** with **MongoDB Atlas** (database), **Render** (Express backend), and **Vercel** (Vite React frontend).

## Prerequisites

- GitHub repository pushed with latest code
- MongoDB Atlas cluster
- Render account (`https://render.com`)
- Vercel account (`https://vercel.com`)

---

## 1. Set Up MongoDB Atlas

1. Create a free/paid cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Under **Database Access**, create a database user with read/write access.
3. Under **Network Access**, allow access from your deployment hosts (`0.0.0.0/0` for Render dynamic IPs, or static outbound IPs if using paid Render plans).
4. Copy the connection URI (`mongodb+srv://...`) and replace `<password>`.

---

## 2. Deploy the Backend to Render

1. Create a new **Web Service** on [Render](https://dashboard.render.com) pointing to your repository.
2. Configure:
   - **Root Directory**: `backend`
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
3. Add **Environment Variables**:
   - `PORT`: `10000`
   - `MONGO_URI`: Your MongoDB Atlas connection string
   - `JWT_SECRET`: Strong random secret (`>= 32` chars)
   - `STORAGE_DRIVER`: `local` (attach a Render Persistent Disk mounted to `LOCAL_UPLOAD_DIR` so uploaded receipts/documents survive redeploys; otherwise files on ephemeral disk reset on restart)
   - `LOCAL_UPLOAD_DIR`: e.g. `/var/data/kin-uploads` (if using a Render Persistent Disk)
   - `MAX_UPLOAD_MB`: `5`
   - `DEFAULT_CURRENCY`: `INR`
   - `FX_API_URL`: `https://open.er-api.com/v6/latest/USD`
   - `FX_FALLBACK_ENABLED`: `true`
   - `INVITE_DEFAULT_EXPIRY_DAYS`: `7`
   - `CRON_ENABLED`: `true` (set `false` on worker replicas if running multiple backend instances to prevent duplicate cron triggers)
4. Deploy and copy the live backend URL (e.g. `https://kin-backend.onrender.com`).

### Upgrading Existing Databases

Run the idempotent migrations against your `MONGO_URI` in order:

```bash
node backend/scripts/migrate-currency.js
node backend/scripts/migrate-phase1.js
node backend/scripts/migrate-phase2.js
node backend/scripts/migrate-phase3.js
```

Optional demo data (safe to re-run):

```bash
node backend/scripts/seed-demo.js
```

---

## 3. Deploy the Frontend to Vercel

1. Import your GitHub repository in [Vercel](https://vercel.com).
2. Configure:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `frontend`
3. Add **Environment Variables**:
   - `VITE_API_URL`: `https://kin-backend.onrender.com/api` (your Render URL + `/api`)
4. Deploy. `frontend/src/api.js` reads `import.meta.env.VITE_API_URL` automatically and falls back to `http://localhost:5000/api` for local development.

---

## 4. Post-Deploy Smoke Checks

1. Register or sign in via the Vercel URL and verify currency preference saves.
2. Verify `/api/currency/rates` returns FX rates (`200 OK`).
3. Create a house invite link, record a test expense + receipt upload, and confirm notifications appear in the header bell.
