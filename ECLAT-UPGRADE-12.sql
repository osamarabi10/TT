-- Maison Éclat upgrade 12: customer feedback on the storefront.
-- Customers send feedback from the website; it stays hidden until you approve it in the back office.
-- Safe to run more than once. Paste ALL of it into Supabase → SQL Editor → New query → Run.

create table if not exists public.feedback(
  id text primary key default ('f'||substr(md5(random()::text||clock_timestamp()::text),1,10)),
  name text not null check (char_length(name) between 1 and 60),
  rating int not null check (rating between 1 and 5),
  message text not null check (char_length(message) between 3 and 600),
  approved boolean not null default false,
  created bigint not null default (extract(epoch from now())*1000)::bigint
);
alter table public.feedback enable row level security;

-- anyone can SEND feedback, but it always starts hidden
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback for insert to anon, authenticated with check (approved=false);

-- the public can only READ feedback you approved
drop policy if exists "public reads approved feedback" on public.feedback;
create policy "public reads approved feedback" on public.feedback for select to anon, authenticated using (approved=true);

-- admins can see, approve, hide and delete everything
drop policy if exists "admin feedback" on public.feedback;
create policy "admin feedback" on public.feedback for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- visitors can never edit or delete
revoke all on public.feedback from anon;
grant select, insert on public.feedback to anon;
grant select, insert, update, delete on public.feedback to authenticated;

-- tidy the text, stop floods (10 per 10 minutes shop-wide) and skip exact duplicates
create or replace function public.eclat_feedback_guard() returns trigger language plpgsql set search_path=public as $$
begin
  new.name:=trim(new.name);
  new.message:=trim(new.message);
  if (select count(*) from public.feedback where created > (extract(epoch from now())*1000)::bigint - 600000) >= 10 then
    raise exception 'Too many messages right now, please try again later';
  end if;
  if exists(select 1 from public.feedback where lower(name)=lower(new.name) and lower(message)=lower(new.message)) then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.eclat_feedback_guard() from public, anon, authenticated;
drop trigger if exists eclat_feedback_guard on public.feedback;
create trigger eclat_feedback_guard before insert on public.feedback for each row execute function public.eclat_feedback_guard();

notify pgrst, 'reload schema';
