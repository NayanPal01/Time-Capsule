# ⏳ Time-Capsule Storyteller

A location-based Progressive Web App (PWA) that allows users to drop digital "time capsules" at real-world coordinates and discover hidden memories left by others when they are physically nearby.

## ✨ Features

- **📍 Location-Based Drops**: Leave a message at your exact GPS coordinates.
- **🔓 Proximity Unlocking**: You can only read a capsule if you are within 50 meters of its physical drop location!
- **🔐 Secure Authentication**: 1-click Google OAuth login powered by Supabase.
- **⚡ Real-Time Sync**: Instant updates across all devices using Supabase Realtime subscriptions.
- **🎨 Premium UI**: Glassmorphism design, glowing orbs, smooth animations, and a responsive bottom drawer structure.
- **📱 PWA Ready**: Installable on mobile devices with offline caching support via Service Workers.

## 🛠️ Technology Stack

- **Frontend**: Vanilla HTML5, CSS3 (Custom properties, grid, flexbox), JavaScript (ES Modules).
- **Backend & Auth**: [Supabase](https://supabase.com) (PostgreSQL, Row Level Security, Google OAuth).
- **Maps**: Leaflet.js with OpenStreetMap tiles.

## 🚀 Getting Started Locally

### 1. Prerequisites
- Node.js installed on your machine.
- A Supabase Project.

### 2. Setup your Environment
Create a `.env` file in the root directory and add your Supabase credentials:

```ini
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your-anon-key
```

### 3. Generate Configuration
Run the build script to inject your `.env` variables into the JavaScript frontend securely:

```bash
node build-config.js
```

### 4. Run the App
Start a local web server (using `npx serve`, Python, or any live server tool):

```bash
npx serve .
```
Navigate to `http://localhost:3000` in your browser.

## ☁️ Deployment

This project is entirely static on the frontend. To deploy to **Vercel**:

1. Link your GitHub account and push this repository.
2. Go to Vercel and import the repository.
3. Once deployed, take your Vercel URL (e.g., `https://time-capsule.vercel.app`) and add it to:
   - **Google Cloud Console**: Under Authorized JavaScript origins and redirect URIs.
   - **Supabase Dashboard**: Under Authentication > URL Configuration > Site URL.

## 🔒 Security Notes
- The `.env` file is meant for local use and is ignored by Git. 
- The generated `config.js` is safe to deploy, as the Supabase `anon` key is designed to be public. Backend safety is strictly enforced using **Row Level Security (RLS)** inside the Supabase database.

---
*Built with ❤️ and designed to capture memories where they belong.*
