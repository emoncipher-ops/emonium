-- ============================================================
-- Emonium.com — shared database schema (Supabase / Postgres)
-- Run this ONCE in Supabase → SQL Editor → New query → Run.
-- Safe to review before running: it creates profiles, articles
-- and mod applications tables with row-level security, plus
-- the four sample articles from the demo build.
-- ============================================================

-- ---------- profiles (one row per signed-up user) ----------
create table if not exists public.profiles (
  id         uuid primary key,
  name       text not null default '',
  email      text not null default '',
  role       text not null default 'viewer'
             check (role in ('owner','moderator','poster','viewer','mod-pending')),
  created_at timestamptz not null default now()
);

-- current signed-in user's role (used by security policies below)
create or replace function public.my_role()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- guard: nobody can change their own role except the owner
create or replace function public.guard_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and public.my_role() is distinct from 'owner' then
    raise exception 'Only the owner can change roles';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_role_change();

-- automatically create a profile when someone signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'role', 'viewer')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- articles ----------
create table if not exists public.articles (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  category      text not null default 'Essays',
  excerpt       text not null default '',
  body          text not null default '',
  cover         int  not null default 0,
  featured      boolean not null default false,
  author_id     uuid REFERENCES public.profiles(id) on delete set null,
  author_name   text not null default '',
  status        text not null default 'pending'
                check (status in ('published','pending','rejected')),
  reject_reason text not null default '',
  decided_by    uuid,
  reads         int not null default 0,
  likes         text[] not null default '{}',
  bookmarked_by text[] not null default '{}',
  created_at    timestamptz not null default now(),
  published_at  timestamptz
);

-- ---------- moderator applications ----------
create table if not exists public.applications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid REFERENCES public.profiles(id) on delete cascade,
  name       text not null default '',
  email      text not null default '',
  experience text not null default '',
  reason     text not null default '',
  prev_role  text not null default 'viewer',
  status     text not null default 'pending'
             check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

-- ---------- row level security ----------
alter table public.profiles     enable row level security;
alter table public.articles     enable row level security;
alter table public.applications enable row level security;

-- API access grants (the RLS policies below still decide who may do what)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles     to anon, authenticated;
grant select, insert, update, delete on public.articles     to anon, authenticated;
grant select, insert, update, delete on public.applications to anon, authenticated;

-- profiles: you see your own row (owner/mods see all), owner manages
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select
  using (id = auth.uid() or public.my_role() in ('moderator','owner'));
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert
  with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (id = auth.uid() or public.my_role() = 'owner')
  with check (id = auth.uid() or public.my_role() = 'owner');
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete
  using (public.my_role() = 'owner');

-- articles: published is public; drafts/rejected only for author + mods + owner
drop policy if exists articles_select on public.articles;
create policy articles_select on public.articles for select
  using (
    status = 'published'
    or author_id = auth.uid()
    or public.my_role() in ('moderator','owner')
  );
drop policy if exists articles_insert on public.articles;
create policy articles_insert on public.articles for insert
  with check (author_id = auth.uid());
drop policy if exists articles_update on public.articles;
create policy articles_update on public.articles for update
  using (author_id = auth.uid() or public.my_role() in ('moderator','owner'))
  with check (author_id = auth.uid() or public.my_role() in ('moderator','owner'));
drop policy if exists articles_delete on public.articles;
create policy articles_delete on public.articles for delete
  using (author_id = auth.uid() or public.my_role() = 'owner');

-- applications: applicants see their own; mods/owner see all; owner decides
drop policy if exists applications_select on public.applications;
create policy applications_select on public.applications for select
  using (user_id = auth.uid() or public.my_role() in ('moderator','owner'));
drop policy if exists applications_insert on public.applications;
create policy applications_insert on public.applications for insert
  with check (user_id = auth.uid());
drop policy if exists applications_update on public.applications;
create policy applications_update on public.applications for update
  using (public.my_role() = 'owner')
  with check (public.my_role() = 'owner');
drop policy if exists applications_delete on public.applications;
create policy applications_delete on public.applications for delete
  using (public.my_role() = 'owner');

-- live updates across devices (optional but nice)
do $$
begin
  alter publication supabase_realtime add table public.articles;
exception when duplicate_object then null;
end $$;

-- ============================================================
-- Sample articles (same four as the demo build)
-- ============================================================
insert into public.articles
  (title, category, excerpt, body, cover, featured, author_id, author_name, status, reads, likes, bookmarked_by, created_at, published_at)
values
(
  'The Memory Palace Is Real — And It''s Older Than You Think',
  'Science',
  'Two thousand years before spaced repetition apps, Roman orators were walking through imaginary buildings to remember speeches. Neuroscience is now explaining why the trick works — and why it still beats flashcards.',
  $body$## A building you carry in your head

In the first century BC, the Roman rhetorician Cicero described a technique for remembering long speeches: imagine a large house, walk through its rooms in a fixed order, and place a vivid image of each thing you must remember in a specific spot. To recall, you simply walk the same route again.

It sounds like a parlour trick. It is not. Memory competitors still use memory palaces — also called loci journeys — to memorise shuffled decks of cards in under a minute and pi digits by the thousand.

## Why place beats lists

The hippocampus does not store words well, but it stores **space** superbly. Evolutionarily, an animal that cannot remember where food was, where water was, and where the predator came from does not survive. Navigation is ancient machinery; vocabulary is new.

## Try it tonight

Pick a route you know blindfolded — your home works. Choose five things you keep forgetting. At five fixed stations, place an exaggerated little scene. Tomorrow, walk the route in your head before coffee.

The Romans were not being poetic. They were being practical — and it turns out they were using the best filing system the brain ever built.$body$,
  1, true, null, 'Alex Rivera', 'published', 1284, '{}', '{}', now() - interval '9 days', now() - interval '8 days'
),
(
  'Slow Reading in a Fast Feed',
  'Essays',
  'The feed trains us to skim everything and finish nothing. Slow reading is not nostalgia — it is a skill, and like every skill it can be trained back.',
  $body$## The skim is not reading

Open any feed and watch your thumb. You are not reading articles; you are triaging them. Headline, first line, verdict, scroll.

Skimming builds familiarity — the feeling of knowing — without the structure of knowing.

## What slow reading actually is

Slow reading is a deliberate mismatch with the medium. One text. A pencil. You read until you can **state the argument back in your own words**, then you argue with it in the margin.

## A small practice

1. Choose one article per day that earns a full read. Let the rest go.
2. Set a single question before you start: what would change my mind here?
3. After reading, write three sentences of your own thinking.

The feed will still be there tomorrow. It is designed to be. The question is whether you will be reading it, or merely passing through it.$body$,
  0, true, null, 'Alex Rivera', 'published', 932, '{}', '{}', now() - interval '5 days', now() - interval '5 days'
),
(
  'Why We Remember Songs We Hate',
  'Culture',
  'That advert jingle from 2009 lives in your head rent-free while your own name sometimes does not. The earworm is not a bug — it is memory doing exactly what it was built to do.',
  $body$## The jingle outlives the song

Ask a room of adults to sing a song from their wedding playlist and most will manage a hum. Ask them to sing a thirty-year-old advertising jingle and the whole room will manage the words — every syllable, in unison, with feeling.

## Repetition with a hook

Jingles are engineered the way memory likes: short, melodic, rhythmically predictable, and repeated hundreds of times. The brain rehearses loops almost automatically — the same machinery behind the earworm songs that cycle uninvited through a Tuesday afternoon.

Emotion usually strengthens memory, but **sheer repetition builds a second, quieter road**.

## Use it on purpose

Set a fact to a rhythm and it sticks; set it to a melody you already know and it sticks faster. The hated song in your head is proof of concept — the machinery works even when the material is worthless.$body$,
  2, false, null, 'Alex Rivera', 'published', 641, '{}', '{}', now() - interval '3 days', now() - interval '2 days'
),
(
  'A Field Guide to Forgetting on Purpose',
  'Essays',
  'We treat forgetting as failure, but a healthy memory is supposed to let go. On the strange relief of deliberate forgetting — and how to do it well.',
  $body$## Forgetting is a feature

Every archivist knows: a system that keeps everything keeps nothing well. Human memory follows the same rule. Forgetting is not the slow leaking of a broken vessel; it is active, regulated, and essential.

## How to forget on purpose

Deliberate forgetting rarely means erasing. It means **demoting**: stop rehearsing, stop re-telling, change the cues that bring the memory back.

- Starve the loop: decline the retellings that feel like rehearsals.
- Change the context: new routes, new rooms, new associations.
- Replace, do not suppress: suppression rebounds; substitution does not.

## The relief

To forget on purpose is to decide what gets to stay in the small, bright room of attention. The archive can keep the rest.$body$,
  4, false, null, 'Alex Rivera', 'pending', 0, '{}', '{}', now() - interval '1 day', null
);

-- ============================================================
-- AFTER you sign up on the live site with your owner email,
-- run ONE of these (edit the email) to claim the owner role:
--
-- update public.profiles set role = 'owner'
--   where email = 'you@example.com';
--
-- Then refresh the site — the Owner console appears.
-- ============================================================
