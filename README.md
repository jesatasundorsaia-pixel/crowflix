# CrowFlix — Neon Gaming Website

A responsive gaming discovery website with:
- Neon/dark gaming design
- Search across game titles, categories and descriptions
- Browse by category and save favorite games to your account
- User registration and login
- Admin-only dashboard to add and remove games
- SQLite database for users, games and sessions
- Password hashing, session cookies, rate limiting, Helmet security headers

## Requirements

- Node.js 18 or newer
- npm

## Run locally

1. Extract the ZIP and open a terminal in the `crowflix` folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create your environment file:

   **Windows PowerShell**
   ```powershell
   Copy-Item .env.example .env
   ```

   **macOS / Linux**
   ```bash
   cp .env.example .env
   ```

4. Open `.env` and change `SESSION_SECRET` and `ADMIN_PASSWORD`.
   - `SESSION_SECRET`: use a long random string (at least 32 characters).
   - `ADMIN_EMAIL`: your admin login email.
   - `ADMIN_PASSWORD`: at least 12 characters.
5. Start the site:

   ```bash
   npm start
   ```

6. Visit **http://localhost:3000** in your browser.

## Admin dashboard

Sign in with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`.
Click the admin user chip in the top-right corner to open the dashboard.
The dashboard can add games and remove games. New games need an HTTPS cover image URL.
The starter library contains sample games and links to their official websites.

## Database

The app creates `data/crowflix.sqlite` automatically on first run. Back up the `data/` folder to preserve users, games and sessions.

## Deployment checklist

Before making the site public:
- Set `NODE_ENV=production`.
- Set a strong unique `SESSION_SECRET` and a strong `ADMIN_PASSWORD`.
- Use HTTPS and a hosting provider with persistent disk storage (SQLite needs persistent storage).
- Keep `.env` private; never commit it to Git.
- Back up the database.
- Configure your host's trusted proxy settings if required for secure cookies.
- Replace sample game artwork/links with assets and links you have permission to use.

## Important notes

- This project is a functional starter website, not a game installer or game hosting platform. Game buttons open the official game pages supplied in the catalog; they do not provide unauthorized copies of paid games.
- This project does not include payment processing, email verification, password reset or user-uploaded files.
- The first admin account is created from `.env` on first startup if that email is not already registered. Changing the environment password later does not automatically reset an existing admin password.
