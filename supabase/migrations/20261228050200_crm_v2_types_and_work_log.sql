-- Types (Admin) and Work log (owner-approved Dec 2026).
-- Types are lists the owner edits, never hard coded. Work log items are paid per piece and go into the payout rounds.

-- ===== Activity types: starting values for a new activity (the Activities pages come later)
create table public.activity_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  team_pct numeric(5,2) not null check (team_pct >= 0 and team_pct <= 100),
  supervisor_id uuid references public.staff(id),
  supervisor_pct numeric(5,2) not null default 15 check (supervisor_pct >= 0 and supervisor_pct <= 100),
  off_from date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.activity_type_people (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.activity_types(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (type_id, staff_id)
);

-- ===== Piece types: each one is a tab in Work log
create table public.piece_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 1 and 60),
  unit text not null check (length(btrim(unit)) between 1 and 30),          -- "clip": ฿300 per clip
  date_label text not null default 'Date' check (length(btrim(date_label)) between 1 and 40),
  has_link boolean not null default false,       -- each item has its own link, which cannot be added twice
  counts_many boolean not null default false,    -- one entry can count several pieces
  admin_only boolean not null default false,     -- only admin adds items
  cycle text not null default 'next_month' check (cycle in ('next_month', 'quarterly')),
  off_from date,
  sort_order int not null default 0,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.piece_type_people (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.piece_types(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (type_id, staff_id)
);
create table public.piece_rates (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.piece_types(id) on delete cascade,
  rate numeric(12,2) not null check (rate > 0),
  from_date date not null,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (type_id, from_date)
);

-- ===== Work log. The rate and the people are kept on the item, so later changes in Types never touch it.
create table public.work_items (
  id uuid primary key default gen_random_uuid(),
  type_id uuid not null references public.piece_types(id),
  date date not null,
  link text,
  link_key text,           -- the link without the parts that change each time it is shared
  title text,
  qty int not null default 1 check (qty between 1 and 1000),
  rate numeric(12,2) not null check (rate > 0),
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (type_id, link_key)
);
create index work_items_type_date on public.work_items (type_id, date desc);
create table public.work_item_people (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.work_items(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  amount numeric(12,2) not null,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (item_id, staff_id)
);

alter table public.payout_lines add column work_item_id uuid references public.work_items(id);
create index payout_lines_work_item on public.payout_lines (work_item_id) where work_item_id is not null;

-- ===== Rights: everyone on the team reads. Types: admin writes. Work items: only through the functions below.
do $$
declare t text;
begin
  foreach t in array array['activity_types','activity_type_people','piece_types','piece_type_people','piece_rates','work_items','work_item_people'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.is_staff()))', t || '_read', t);
    if t in ('work_items', 'work_item_people') then
      execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    else
      execute format('create policy %I on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t || '_admin', t);
    end if;
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not (select public.is_viewer()))', t || '_no_viewer_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not (select public.is_viewer())) with check (not (select public.is_viewer()))', t || '_no_viewer_update', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_viewer()))', t || '_no_viewer_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.is_viewer()))', t || '_viewer_read', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_changes()', t || '_log', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ===== A rate already used by an item is locked: it cannot be changed or deleted.
create or replace function public.piece_rate_used(p_type uuid, p_from date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.work_items w where w.type_id = p_type and w.date >= p_from
                   and w.date < coalesce((select min(r.from_date) from public.piece_rates r where r.type_id = p_type and r.from_date > p_from), 'infinity'::date))
$$;
revoke execute on function public.piece_rate_used(uuid, date) from public, anon;
grant execute on function public.piece_rate_used(uuid, date) to authenticated;

create or replace function public.piece_rates_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Deleting the whole type (only possible with no items) takes its rates along.
  if public.piece_rate_used(old.type_id, old.from_date) then
    raise exception 'This rate is already used by an item in Work log. Add a new rate from a later date instead';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.piece_rates_guard() from public, anon, authenticated;
create trigger piece_rates_guard before update or delete on public.piece_rates for each row execute function public.piece_rates_guard();

-- How a type is paid cannot change once it has items: their round is already set.
create or replace function public.piece_types_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cycle <> old.cycle and exists (select 1 from public.work_items w where w.type_id = new.id) then
    raise exception 'This type already has items, so monthly or quarterly cannot change. Switch it off and add a new type';
  end if;
  return new;
end $$;
revoke execute on function public.piece_types_guard() from public, anon, authenticated;
create trigger piece_types_guard before update on public.piece_types for each row execute function public.piece_types_guard();

-- ===== Payout rounds
-- The round of an item: its month or quarter, or the next one of the same kind if that round is already checked or paid.
create or replace function public.open_pay_date(p_cycle text, p_date date) returns date
language plpgsql stable security definer set search_path = '' as $$
declare s record;
begin
  for s in select ps.pay_date from public.payout_schedules ps where ps.cycle = p_cycle and ps.period_end >= p_date order by ps.period_start loop
    if not exists (select 1 from public.payouts p where p.recipient_type = 'staff' and p.pay_date = s.pay_date and p.status <> 'draft') then
      return s.pay_date;
    end if;
  end loop;
  raise exception 'No pay date is set up for % yet', to_char(p_date, 'FMDD Mon YYYY');
end $$;
revoke execute on function public.open_pay_date(text, date) from public, anon, authenticated;

create or replace function public.work_item_locked(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payout_lines l join public.payouts p on p.id = l.payout_id where l.work_item_id = p_id and p.status <> 'draft')
$$;
revoke execute on function public.work_item_locked(uuid) from public, anon;
grant execute on function public.work_item_locked(uuid) to authenticated;

-- For the Work log list: which round each item is in, and whether that round is already checked. No amounts.
create or replace function public.work_item_rounds(p_type uuid, p_from date, p_to date)
returns table (item_id uuid, pay_date date, locked boolean)
language sql stable security definer set search_path = '' as $$
  select w.id, min(p.pay_date), bool_or(p.status <> 'draft')
  from public.work_items w join public.payout_lines l on l.work_item_id = w.id join public.payouts p on p.id = l.payout_id
  where public.is_staff() and w.type_id = p_type and w.date between p_from and p_to
  group by w.id
$$;
revoke execute on function public.work_item_rounds(uuid, date, date) from public, anon;
grant execute on function public.work_item_rounds(uuid, date, date) to authenticated;

create or replace function public.drop_work_lines(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pids uuid[];
begin
  select array_agg(distinct payout_id) into pids from public.payout_lines where work_item_id = p_id;
  delete from public.payout_lines where work_item_id = p_id;
  delete from public.payouts p where p.id = any(pids) and p.status = 'draft'
     and not exists (select 1 from public.payout_lines l where l.payout_id = p.id);
end $$;
revoke execute on function public.drop_work_lines(uuid) from public, anon, authenticated;

create or replace function public.link_key(p_link text) returns text
language sql immutable set search_path = '' as $$
  -- TikTok adds ?_r=... to each shared link; other sites may need what is after the "?" (YouTube).
  -- Upper and lower case can matter after the site name (short links, YouTube), so only the site name is lowered.
  select lower(split_part(x, '/', 1)) || substr(x, length(split_part(x, '/', 1)) + 1)
  from (select rtrim(case when b ~* '^[^/]*tiktok\.com/' then split_part(b, '?', 1) else b end, '/') as x
        from (select split_part(regexp_replace(btrim(p_link), '^https?://(www\.|m\.)?', '', 'i'), '#', 1) as b) q) z
$$;
revoke execute on function public.link_key(text) from public, anon;

-- Add (p_id null) or change an item, its people and its payout lines, in one step.
create or replace function public.save_work_item(
  p_id uuid, p_type uuid, p_date date, p_link text, p_title text, p_qty int, p_rate numeric, p_staff uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.piece_types; w public.work_items; me uuid := public.current_staff_id(); admin boolean := public.is_admin();
  v_rate numeric; v_link text := nullif(btrim(p_link), ''); v_qty int; total numeric; n int; i int := 0; s record; amt numeric; pid uuid; pay date; bad text;
begin
  if not admin and (me is null or public.is_viewer()) then raise exception 'Not allowed'; end if;
  select * into t from public.piece_types where id = p_type;
  if t.id is null then raise exception 'Choose the type of work'; end if;
  if t.admin_only and not admin then raise exception 'Only admin adds %', t.name; end if;
  if p_date is null then raise exception 'Enter the date'; end if;

  if p_id is not null then
    select * into w from public.work_items where id = p_id for update;
    if w.id is null then raise exception 'This item no longer exists'; end if;
    if w.type_id <> p_type then raise exception 'An item cannot move to another type'; end if;
    if not admin and w.created_by is distinct from me then raise exception 'Only the person who added this item, or admin, can change it'; end if;
    if public.work_item_locked(p_id) then raise exception 'The round of this item is already checked, so it cannot be changed'; end if;
  end if;
  if t.off_from is not null and p_date >= t.off_from then raise exception '% is switched off from %', t.name, to_char(t.off_from, 'FMDD Mon YYYY'); end if;

  if t.has_link then
    if v_link is null then raise exception 'Paste the link first'; end if;
    if v_link !~* '^https?://[^/\s]+\.[^/\s]+/\S+$' then raise exception 'The link must start with https:// and point to one clip or page'; end if;
    if exists (select 1 from public.work_items x where x.type_id = p_type and x.link_key = public.link_key(v_link) and x.id is distinct from p_id) then
      raise exception 'This link is already in the list';
    end if;
  else v_link := null; end if;

  v_qty := case when t.counts_many then p_qty else 1 end;
  if v_qty is null or v_qty < 1 or v_qty > 1000 then raise exception 'Enter how many, as a whole number'; end if;

  -- The rate in force on that date. Only admin can type another one for an item.
  select r.rate into v_rate from public.piece_rates r where r.type_id = p_type and r.from_date <= p_date order by r.from_date desc limit 1;
  if v_rate is null then raise exception 'There is no rate for % on this date yet. Set one in Admin, Types', t.name; end if;
  if admin and p_rate is not null then v_rate := p_rate;
  elsif not admin and p_id is not null and w.date = p_date then v_rate := w.rate; end if;
  if v_rate <= 0 then raise exception 'Enter the amount for each one'; end if;

  select count(distinct x) into n from unnest(p_staff) x;
  if coalesce(n, 0) = 0 then raise exception 'Choose who receives it'; end if;
  select string_agg(coalesce(st.codename, '?'), ', ') into bad from (select distinct x from unnest(p_staff) x) q left join public.staff st on st.id = q.x
   where st.id is null or st.role <> 'staff' or not st.active or public.has_left(st.id, p_date);
  if bad is not null then raise exception '% cannot receive a share on this date', bad; end if;

  if p_id is null then
    insert into public.work_items (type_id, date, link, link_key, title, qty, rate)
    values (p_type, p_date, v_link, public.link_key(v_link), nullif(btrim(p_title), ''), v_qty, v_rate) returning * into w;
  else
    perform public.drop_work_lines(p_id);
    delete from public.work_item_people where item_id = p_id;
    update public.work_items set date = p_date, link = v_link, link_key = public.link_key(v_link), title = nullif(btrim(p_title), ''), qty = v_qty, rate = v_rate
     where id = p_id returning * into w;
  end if;

  -- Split equally; the parts always add up to the total to the satang.
  total := w.qty * w.rate;
  pay := public.open_pay_date(t.cycle, w.date);
  for s in select st.id from public.staff st where st.id = any(p_staff) order by st.codename loop
    i := i + 1;
    amt := round(total * i / n, 2) - round(total * (i - 1) / n, 2);
    insert into public.work_item_people (item_id, staff_id, amount) values (w.id, s.id, amt);
    pid := public.get_open_payout('staff', s.id, null, pay);
    insert into public.payout_lines (payout_id, line_type, work_item_id, base_thb, share, amount)
    values (pid, 'commission', w.id, total, round(1.0 / n, 6), amt);
  end loop;
  return w.id;
end $$;
revoke execute on function public.save_work_item(uuid, uuid, date, text, text, int, numeric, uuid[]) from public, anon;
grant execute on function public.save_work_item(uuid, uuid, date, text, text, int, numeric, uuid[]) to authenticated;

create or replace function public.delete_work_item(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.work_items; me uuid := public.current_staff_id();
begin
  select * into w from public.work_items where id = p_id for update;
  if w.id is null then return; end if;
  if not public.is_admin() and (me is null or public.is_viewer() or w.created_by is distinct from me) then
    raise exception 'Only the person who added this item, or admin, can delete it';
  end if;
  if public.work_item_locked(p_id) then raise exception 'The round of this item is already checked, so it cannot be deleted'; end if;
  perform public.drop_work_lines(p_id);
  delete from public.work_items where id = p_id;
end $$;
revoke execute on function public.delete_work_item(uuid) from public, anon;
grant execute on function public.delete_work_item(uuid) to authenticated;

-- ===== Starting lists (all can be changed in Admin, Types)
insert into public.activity_types (name, team_pct, supervisor_id, supervisor_pct, sort_order)
select v.name, v.pct, (select id from public.staff where codename = 'Beer'), 15, v.ord
from (values ('Course', 30, 1), ('Competition', 50, 2), ('US Application (Bachelor)', 30, 3)) v(name, pct, ord);
insert into public.activity_type_people (type_id, staff_id)
select t.id, s.id from public.activity_types t join public.staff s on s.codename in ('June', 'Kung', 'Beer') where t.name = 'Competition';

insert into public.piece_types (name, unit, date_label, has_link, counts_many, admin_only, cycle, sort_order) values
 ('TikTok', 'clip', 'Published on', true, false, false, 'next_month', 1),
 ('Career Test', 'report', 'Report finished', false, true, true, 'quarterly', 2);
insert into public.piece_rates (type_id, rate, from_date)
select id, case name when 'TikTok' then 300 else 500 end, case name when 'TikTok' then date '2027-01-01' else date '2026-11-01' end from public.piece_types;
insert into public.piece_type_people (type_id, staff_id)
select t.id, s.id from public.piece_types t join public.staff s
  on (t.name = 'TikTok' and s.codename in ('Beer', 'Milk')) or (t.name = 'Career Test' and s.codename in ('Beer', 'June', 'Kung', 'Au', 'Paul', 'Fay'));

-- ===== Advisor: the work log and why a payout is not paid (no contact details)
create view analytics.work_log as
  select w.id, t.name as type, w.date, w.title, w.qty, w.rate, w.qty * w.rate as total_thb, s.codename as staff, p.amount
  from public.work_items w join public.piece_types t on t.id = w.type_id
  join public.work_item_people p on p.item_id = w.id join public.staff s on s.id = p.staff_id;
create or replace view analytics.payouts as
  select po.id, po.recipient_type, coalesce(s.codename, pa.name) as recipient, po.pay_date,
         case when public.payout_forfeited(po.staff_id, po.pay_date, po.status) then 'not_paid_left' else po.status end as status,
         po.total, po.paid_date, po.paid_amount, po.note
  from public.payouts po left join public.staff s on s.id = po.staff_id left join public.partners pa on pa.id = po.partner_id;
grant select on analytics.work_log, analytics.payouts to advisor_ro;
