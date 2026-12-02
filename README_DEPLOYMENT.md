# Deployment Guide

This document provides a step-by-step guide to deploying the HiveHold application. The backend will be deployed to **Render** and the frontend to **Vercel**.

## Prerequisites
- A GitHub account.
- A Render account (https://render.com).
- A Vercel account (https://vercel.com).
- A MongoDB Atlas account for your database.
- Push your local code repository to a GitHub repository.

---

## 1. Setting up MongoDB Atlas (Database)
If you haven't already deployed your database to MongoDB Atlas:
1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) and sign in.
2. Create a new Cluster (the free tier works fine).
3. Under **Database Access**, create a new database user with a username and password.
4. Under **Network Access**, click **Add IP Address** and choose **Allow Access from Anywhere** (0.0.0.0/0).
5. Click **Connect** on your cluster, select **Connect your application**, and copy the connection string (URI). Replace `<password>` with your database user's password. Keep this URI handy.

---

## 2. Deploying the Backend to Render

1. Log in to [Render](https://dashboard.render.com).
2. Click on **New** and select **Web Service**.
3. Connect your GitHub account and select your `HiveHold` repository.
4. Fill in the following details:
   - **Name:** Choose a name (e.g., `hivehold-backend`).
   - **Root Directory:** `backend`
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start` (or `node server.js` if you don't have a start script)
5. Scroll down to **Environment Variables** and click **Add Environment Variable**. Add the following:
   - `PORT`: `10000`
   - `MONGO_URI`: *(Paste your MongoDB Atlas connection string here)*
   - `JWT_SECRET`: *(Create a strong random string for signing JWT tokens)*
6. Choose the **Free** instance type (or whichever suits you).
7. Click **Create Web Service**.
8. Wait for the deployment to finish. Once it says "Live", copy the Render web service URL (e.g., `https://hivehold-backend.onrender.com`). You will need this for the frontend!

---

## 3. Preparing the Frontend for Deployment

Before deploying the frontend to Vercel, make sure it points to the new Render backend.

1. Open your frontend code (specifically wherever your API base URL is defined, such as `frontend/src/api.js`).
2. Make sure it uses an environment variable for the backend URL. For example:
   ```javascript
   const api = axios.create({
     baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
   });
   ```
3. Commit and push any changes to your GitHub repository.

---

## 4. Deploying the Frontend to Vercel

1. Log in to [Vercel](https://vercel.com).
2. Click **Add New...** and select **Project**.
3. Connect your GitHub account and import the `HiveHold` repository.
4. Configure the Project:
   - **Project Name:** Choose a name (e.g., `hivehold`).
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend` (Click edit and select the `frontend` folder).
5. Open the **Environment Variables** section and add:
   - **Name:** `VITE_API_URL`
   - **Value:** *(Paste your Render backend URL, appending `/api` if needed. e.g., `https://hivehold-backend.onrender.com/api`)*
6. Click **Deploy**.
7. Vercel will build and deploy your Vite React application.
8. Once the deployment is complete, Vercel will provide you with a live domain link for your frontend.

---

## 5. Final Checks
- Open your Vercel frontend URL in the browser.
- Try creating an account or logging in to test if the frontend communicates properly with the Render backend.
- Ensure that creating communities, joining houses, and pinning notes works as expected.

Congratulations! Your HiveHold application is now live on the web!
