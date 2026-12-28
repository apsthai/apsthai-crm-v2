-- Team usage and notices (owner's design, 26 Dec 2026). Only the days somebody opened the CRM are kept, and when they last did:
-- no pages, clicks or hours. Kept for 60 days, seen by admin only.
create table public.staff_days (
  staff_id uuid not null references public.staff(id) on delete cascade,
  day date not null default public.today_bangkok(),
  last_at timestamptz not null default now(),
  primary key (staff_id, day)
);

-- A notice to the team. It stays on everybody's Today until they press "I have read this".
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  body text not null check (length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.notice_reads (
  notice_id uuid not null references public.notices(id) on delete cascade,
  staff_id uuid not null default public.current_staff_id() references public.staff(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, staff_id)
);
create index notice_reads_staff on public.notice_reads (staff_id);

alter table public.staff_days enable row level security;
alter table public.notices enable row level security;
alter table public.notice_reads enable row level security;
revoke all on public.staff_days, public.notices, public.notice_reads from anon, authenticated;
grant select on public.staff_days to authenticated;                         -- written only by crm_opened()
grant select, insert, update, delete on public.notices to authenticated;
grant select, insert on public.notice_reads to authenticated;
create policy staff_days_read on public.staff_days for select to authenticated using ((select public.is_admin()));
create policy notices_admin on public.notices for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy notices_read on public.notices for select to authenticated using ((select public.is_staff()));
create policy notice_reads_read on public.notice_reads for select to authenticated using ((select public.is_admin()) or staff_id = (select public.current_staff_id()));
create policy notice_reads_add on public.notice_reads for insert to authenticated with check (staff_id = (select public.current_staff_id()));
do $$
declare t text;
begin
  foreach t in array array['staff_days', 'notices', 'notice_reads'] loop
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not (select public.is_viewer()))', t || '_no_viewer_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not (select public.is_viewer())) with check (not (select public.is_viewer()))', t || '_no_viewer_update', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_viewer()))', t || '_no_viewer_delete', t);
  end loop;
end $$;
create trigger notices_log after insert or update or delete on public.notices for each row execute function public.log_changes();
create trigger notices_updated_at before update on public.notices for each row execute function public.set_updated_at();

-- The app calls this when somebody of the team opens it. Admin and the viewer are not counted.
create function public.crm_opened() returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := public.current_staff_id();
begin
  if me is null or not exists (select 1 from public.staff where id = me and role = 'staff') then return; end if;
  insert into public.staff_days (staff_id) values (me) on conflict (staff_id, day) do update set last_at = now();
  delete from public.staff_days where staff_id = me and day < public.today_bangkok() - 60;
end $$;
revoke execute on function public.crm_opened() from public, anon;
grant execute on function public.crm_opened() to authenticated;

-- Notices the person signed in has not read. Notices from before they joined do not count.
create function public.unread_notices() returns setof public.notices
language sql stable security definer set search_path to '' as $$
  select n.* from public.notices n join public.staff s on s.id = public.current_staff_id() and s.role = 'staff'
   where n.created_at >= s.created_at and not exists (select 1 from public.notice_reads r where r.notice_id = n.id and r.staff_id = s.id)
   order by n.created_at desc
$$;
revoke execute on function public.unread_notices() from public, anon;
grant execute on function public.unread_notices() to authenticated;

-- The number for the menu also counts notices that are not read yet.
create or replace function public.work_waiting() returns integer
language sql stable security definer set search_path to '' as $$
  select (select count(*) from public.sent_work w where w.to_id = public.current_staff_id() and w.accepted_at is null and w.done_at is null and w.cancelled_at is null)::int
       + (select count(*) from public.new_work_replies())::int
       + (select count(*) from public.unread_notices())::int
$$;
