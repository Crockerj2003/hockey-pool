-- Phone reminder signup. Run this in the Supabase SQL editor.
-- Phone numbers stay off the public players table.

create table if not exists sms_subscriptions (
  player_id uuid primary key references players(id) on delete cascade,
  phone_e164 text not null,
  remind_to_pick boolean not null default true,
  weekend_updates boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists sms_log (
  id uuid primary key default uuid_generate_v4(),
  player_id uuid references players(id) on delete cascade,
  kind text not null,
  week_id uuid references weeks(id) on delete cascade,
  body text not null,
  sent_at timestamptz default now(),
  unique (player_id, kind, week_id)
);

alter table sms_subscriptions enable row level security;
alter table sms_log enable row level security;

-- No anon policies: only the server service role reads or writes phone numbers.
