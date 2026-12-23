# Hockey Pool

A mobile-first web app for picking NHL game winners with your friends. Pick every Friday, Saturday, and Sunday game, track standings, and see how everyone's doing.

## Features

- **Pick Games**: Select the winner of every NHL game on the weekend (Fri/Sat/Sun)
- **Leaderboard**: Track standings for the current weekend and all-time
- **View All Picks**: Collapsible view showing each player's picks and results
- **Auto-Sync**: NHL API integration automatically loads games and updates scores
- **Admin Panel**: Add/remove players, manually sync games, override results
- **Mobile-First**: Designed primarily for phones with a bottom navigation bar

## Tech Stack

- **Next.js 14** (App Router) - React framework
- **Tailwind CSS** - Styling
- **Supabase** - PostgreSQL database
- **NHL API** - Game schedules and scores (free, no key needed)
- **Vercel** - Hosting with cron jobs

## Setup

### 1. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and create a free project
2. Go to the **SQL Editor** in your Supabase dashboard
3. Copy and paste the contents of `supabase/migration.sql` and run it. For an existing database, also run `supabase/sms.sql` before phone signup can save.
4. Go to **Settings > API** and copy your project URL and keys

### 2. Install Dependencies

```bash
cd hockey-pool
npm install
```

### 3. Configure Environment Variables

Edit `.env.local` and fill in your values:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
ADMIN_PASSWORD=pick-a-strong-password
CRON_SECRET=pick-a-random-secret
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
TWILIO_FROM_NUMBER=+15555550100
```

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 5. Initial Setup

1. Go to `/admin` and log in with your `ADMIN_PASSWORD`
2. Add your friends' names in the **Players** tab
3. Click **Sync Games & Scores** in the **Sync** tab to pull this weekend's games

### 6. Deploy to Vercel

1. Push this repo to GitHub
2. Go to [vercel.com](https://vercel.com), import the repo
3. Add environment variables in the Vercel dashboard:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `ADMIN_PASSWORD`
   - `CRON_SECRET`
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER` if you want texts to send. The Saturday, Sunday, Monday, and reminder dispatch records Twilio's response, with the destination shown as the last four digits.
4. Deploy! The cron jobs in `vercel.json` sync weekend games and scores, and send opted-in texts.
5. After deploy, run `supabase/rls-tighten.sql` in the Supabase SQL editor so picks cannot be read directly with the public anon key. Run `supabase/sms.sql` if the phone tables are not there yet.

### Cron Job

`vercel.json` syncs every 30 minutes Monday-Thursday from 12:00-23:00 UTC, every 10 minutes Friday-Sunday from 12:00-23:00 UTC, and every 10 minutes from 00:00-05:00 UTC on Saturday, Sunday, and Monday so late games still update. Playoff stats sync every 2 hours once the playoff UI is on and picks are locked. Phone texts go out Thursday at 7:00 PM AST for missing picks, and at 9:00 AM AST on Saturday, Sunday, and Monday for results.

For the Vercel cron to authenticate, it sends the `CRON_SECRET` as a bearer token. Make sure this env var is set.

Live site: https://hockey-pool-2026.vercel.app

## How It Works

1. **Admin** adds player names via the admin panel
2. **Games sync** automatically from the NHL API (or manually via admin)
3. **Players** visit the site, select their name, and pick winners for each game
4. **Picks lock** when the first game of the weekend starts
5. **Scores update** automatically via the cron job
6. **Leaderboard** shows who's winning this weekend and all-time win percentage
7. Until lock, players can review their own submitted picks, and everyone can see who still needs to pick
8. Players can opt in to phone reminders and weekend updates from the pick sheet
