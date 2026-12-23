-- Run this in the Supabase SQL editor after deploying the app update.
-- Picks stay readable only through the Next.js API, which hides selections until lock.
-- The service role used by the API bypasses RLS.

drop policy if exists "Public read access" on picks;
drop policy if exists "Public insert picks" on picks;
drop policy if exists "Public update picks" on picks;
drop policy if exists "Public read playoff_picks" on playoff_picks;
drop policy if exists "Public insert playoff_picks" on playoff_picks;

-- No anon policies on picks / playoff_picks: browser clients cannot read or write them.
-- Server routes use the service role key.
