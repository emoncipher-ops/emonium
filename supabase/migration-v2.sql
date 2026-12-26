-- ============================================================
-- Emonium migration v2 — run once in Supabase SQL Editor.
-- 1) Lets signed-in users upgrade themselves (viewer -> poster,
--    viewer/poster -> mod applicant) while keeping all other
--    role changes owner-only.
-- 2) Lets any signed-in user update article rows (needed for
--    likes, bookmarks and read counts); publishing/rejecting
--    decisions are still moderator/owner actions in the app,
--    and deletes stay author/owner-only.
-- ============================================================

create or replace function public.guard_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    -- the owner can change anyone's role
    if public.my_role() = 'owner' then
      return new;
    end if;
    -- a signed-in user may upgrade themselves along these paths only
    if auth.uid() = new.id and (
         (old.role = 'viewer' and new.role in ('poster', 'mod-pending'))
      or (old.role = 'poster' and new.role = 'mod-pending')
      or (old.role = 'mod-pending' and new.role in ('viewer', 'poster'))
    ) then
      return new;
    end if;
    raise exception 'Only the owner can change roles';
  end if;
  return new;
end;
$$;

drop policy if exists articles_update on public.articles;
create policy articles_update on public.articles for update
  using (auth.uid() is not null)
  with check (auth.uid() is not null);
