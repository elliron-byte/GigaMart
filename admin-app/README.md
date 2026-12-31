# GigaMart Admin Portal (Standalone App)

This directory is a self-contained Vite + React Admin Portal designed to be hosted separately on **Vercel** with its own private link while staying 100% synced in real time with your storefront and Firebase project (`gigamart-26c26`).

## Features
- **Firebase Admin Gate**: Verifies your Firebase account against Firestore `admins/{uid}` before unlocking the Admin Panel.
- **Full Admin Controls**: Manage customer accounts & order statuses, reply/clear real-time customer support chats, post broadcast notifications, update bundle & checker prices live, and manage your Admin username, password, and security questions.
- **No Storefront Clutter**: Includes `<meta name="robots" content="noindex, nofollow" />`, clean header, and `© 2026 GigaMart Ghana. All rights reserved.` footer.

## Deploy to Vercel

### Option A — Deploy directly from this monorepo
1. Push your repository to GitHub/GitLab/Bitbucket.
2. In **Vercel → Add New Project**, import your repository.
3. Under **Root Directory**, click **Edit** and select `admin-app`.
4. Confirm **Framework Preset** is `Vite`, **Build Command** is `npm run build`, and **Output Directory** is `dist`.
5. Click **Deploy** to get your standalone Admin Portal URL (e.g. `https://gigamart-admin.vercel.app`).

### Option B — Deploy as a separate GitHub repository
Copy the entire `admin-app/` folder into its own repository and deploy it to Vercel with default Vite settings.

## Required Firebase Step After Deploying
Add your new Vercel domain so Google Sign-In works on the live Admin URL:
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and enter your Vercel hostname (e.g. `gigamart-admin.vercel.app` or your custom domain).

## Optional Environment Variable
- `VITE_STOREFRONT_API_URL`: Optional URL of your main storefront server (e.g. `https://your-storefront.com`) if you also want the **Delivery Tracker** tab to query your storefront server endpoints. Leave unset to run purely via Firebase real-time sync.
