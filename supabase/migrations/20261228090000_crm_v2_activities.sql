-- Activities (owner-approved Dec 2026; the word "Project" is not used): courses, competitions, US Application.
-- Profit = money in without VAT minus costs. The team shares a % of it, a supervisor can get a % of what is left.
-- Needs the Types, Money in and Visa migrations.

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  type_id uuid not null references public.activity_types(id),
  selling_price numeric(14,2) check (selling_price >= 0),        -- VAT included, for reference only
  from_date date not null,
  to_date date not null,
  all_costs_in boolean not null default false,
  team_pct numeric(5,2) not null check (team_pct between 0 and 100),
  supervisor_id uuid references public.staff(id),                -- empty = no supervisor
  supervisor_pct numeric(5,2) not null default 15 check (supervisor_pct between 0 and 100),
  -- Set when it is closed, and emptied when it is reopened. The shares are kept as they were worked out.
  closed_month date check (closed_month = date_trunc('month', closed_month)::date),
  closed_at timestamptz,
  team_thb numeric(14,2),
  supervisor_thb numeric(14,2),
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (to_date >= from_date),
  check ((closed_month is null) = (team_thb is null) and (closed_month is null) = (supervisor_thb is null))
);
create index activities_type on public.activities (type_id);
create table public.activity_people (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  staff_id uuid not null references public.staff(id),
  amount numeric(14,2),                                          -- set when the activity is closed
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (activity_id, staff_id)
);
-- Costs are typed as paid. With a tax invoice to claim (vat) the cost counts without VAT.
create table public.activity_costs (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id),
  seq int not null default 0,
  label text not null check (length(btrim(label)) between 1 and 200),
  paid_thb numeric(14,2) not null check (paid_thb > 0),
  vat boolean not null default false,
  counted_thb numeric(14,2) generated always as (case when vat then round(paid_thb / 1.07, 2) else paid_thb end) stored,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index activity_costs_activity on public.activity_costs (activity_id);

-- One bill of a foreign supplier can cover many activities. The THB and the tax are shared by the size of each line.
create table public.supplier_bills (
  id uuid primary key default gen_random_uuid(),
  supplier text not null check (length(btrim(supplier)) between 1 and 120),
  bill_no text not null check (length(btrim(bill_no)) between 1 and 80),
  paid_on date not null,
  total_gbp numeric(14,2) not null check (total_gbp > 0),
  paid_thb numeric(14,2) not null check (paid_thb > 0),          -- what left the bank
  no_tax boolean not null default false,
  pp36_thb numeric(14,2) check (pp36_thb >= 0),                  -- empty = not known yet
  pnd54_thb numeric(14,2) check (pnd54_thb >= 0),
  tax_known boolean not null generated always as (no_tax or (pp36_thb is not null and pnd54_thb is not null)) stored,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (not no_tax or (pp36_thb is null and pnd54_thb is null))
);
create unique index supplier_bills_once on public.supplier_bills (lower(supplier), lower(bill_no));
create table public.supplier_bill_lines (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.supplier_bills(id) on delete cascade,
  activity_id uuid not null references public.activities(id),
  seq int not null,
  label text not null check (length(btrim(label)) between 1 and 200),
  amount_gbp numeric(14,2) not null check (amount_gbp > 0),
  thb numeric(14,2) not null,
  tax_thb numeric(14,2) not null default 0,
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index supplier_bill_lines_bill on public.supplier_bill_lines (bill_id);
create index supplier_bill_lines_activity on public.supplier_bill_lines (activity_id);

alter table public.payments add column activity_id uuid references public.activities(id);
create index payments_activity on public.payments (activity_id) where activity_id is not null;
alter table public.payout_lines
  add column activity_id uuid references public.activities(id),
  add column activity_part text check (activity_part in ('team', 'supervisor')),
  add constraint payout_lines_activity check ((activity_id is null) = (activity_part is null));
create index payout_lines_activity on public.payout_lines (activity_id) where activity_id is not null;

-- ===== Rights. Only admin, the viewer and the activity's own team see it here; the others get names only, from activity_list.
create or replace function public.sees_activity(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or public.is_viewer()
      or exists (select 1 from public.activities a where a.id = p_id and a.supervisor_id = public.current_staff_id())
      or exists (select 1 from public.activity_people p where p.activity_id = p_id and p.staff_id = public.current_staff_id())
$$;
revoke execute on function public.sees_activity(uuid) from public, anon;
grant execute on function public.sees_activity(uuid) to authenticated;

do $$
declare t text; col text;
begin
  foreach t in array array['activities','activity_people','activity_costs','supplier_bills','supplier_bill_lines'] loop
    col := case when t = 'activities' then 'id' else 'activity_id' end;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);            -- written only through the functions below
    if t = 'supplier_bills' then
      execute format('create policy %I on public.%I for select to authenticated using ((select public.is_admin()))', t || '_read', t);
    else
      execute format('create policy %I on public.%I for select to authenticated using (public.sees_activity(%I))', t || '_read', t, col);
    end if;
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check (not (select public.is_viewer()))', t || '_no_viewer_insert', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (not (select public.is_viewer())) with check (not (select public.is_viewer()))', t || '_no_viewer_update', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_viewer()))', t || '_no_viewer_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.is_viewer()))', t || '_viewer_read', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_changes()', t || '_log', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ===== The figures of every activity, in one place. Not open to anyone directly: read through the functions below.
-- People who have left are taken off an open activity. A closed one keeps the shares worked out when it was closed.
create view public.activity_figures as
  select z.*, z.profit - z.team_amount - z.supervisor_amount as company_amount
  from (
    select y.*, case when y.closed_month is not null then y.supervisor_thb when y.supervisor_stays
                     then round((greatest(y.profit, 0) - y.team_amount) * y.supervisor_pct / 100, 2) else 0 end as supervisor_amount
    from (
      select x.*, case when x.closed_month is not null then x.team_thb when x.people > 0
                       then round(greatest(x.profit, 0) * x.team_pct / 100, 2) else 0 end as team_amount
      from (
        select a.*, coalesce(i.gross, 0) as income_gross, coalesce(i.net, 0) as income_net,
               coalesce(c.paid, 0) + coalesce(b.cost, 0) as cost_paid, coalesce(c.counted, 0) + coalesce(b.cost, 0) as cost_counted,
               coalesce(i.net, 0) - coalesce(c.counted, 0) - coalesce(b.cost, 0) as profit,
               coalesce(b.no_tax_yet, 0) as bills_waiting, coalesce(c.n, 0) + coalesce(b.n, 0) as cost_lines, coalesce(i.n, 0) as income_lines,
               p.people, s.id is not null as supervisor_stays
        from public.activities a
        left join lateral (select count(*) as n, sum(q.received_thb + q.wht_thb) as gross, sum(q.revenue_ex_vat) as net from public.payments q where q.activity_id = a.id) i on true
        left join lateral (select count(*) as n, sum(q.paid_thb) as paid, sum(q.counted_thb) as counted from public.activity_costs q where q.activity_id = a.id) c on true
        left join lateral (select count(*) as n, sum(l.thb + l.tax_thb) as cost, count(distinct v.id) filter (where not v.tax_known) as no_tax_yet
                             from public.supplier_bill_lines l join public.supplier_bills v on v.id = l.bill_id where l.activity_id = a.id) b on true
        left join lateral (select count(*) as people from public.activity_people q join public.staff st on st.id = q.staff_id
                            where q.activity_id = a.id and case when a.closed_month is not null then q.amount is not null
                              else st.leaving_date is null or st.leaving_date > (now() at time zone 'Asia/Bangkok')::date end) p on true
        left join public.staff s on s.id = a.supervisor_id
             and (s.leaving_date is null or s.leaving_date > (now() at time zone 'Asia/Bangkok')::date)
      ) x
    ) y
  ) z;
revoke all on public.activity_figures from public, anon, authenticated;

create or replace function public.activity_locked(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payout_lines l join public.payouts p on p.id = l.payout_id where l.activity_id = p_id and p.status <> 'draft')
$$;
revoke execute on function public.activity_locked(uuid) from public, anon;
grant execute on function public.activity_locked(uuid) to authenticated;

-- The list. Everyone on the team sees the names; the money only for admin, the viewer and the activity's own people.
create or replace function public.activity_list() returns table (
  id uuid, name text, type_id uuid, type text, from_date date, to_date date, closed_month date, state text, people text[], supervisor text, sees boolean,
  income_gross numeric, income_net numeric, cost_counted numeric, profit numeric, bills_waiting int, cost_lines int, team_paid date, supervisor_paid date)
language sql stable security definer set search_path = '' as $$
  select f.id, f.name, f.type_id, t.name, f.from_date, f.to_date, f.closed_month,
         case when f.closed_month is not null then 'closed'
              when f.all_costs_in and f.bills_waiting = 0 and f.income_gross > 0 and f.people > 0 then 'ready'
              when f.bills_waiting > 0 or (not f.all_costs_in and f.to_date < public.today_bangkok()) then 'waiting'
              else 'open' end,
         array(select s.codename from public.activity_people p join public.staff s on s.id = p.staff_id
                where p.activity_id = f.id and case when f.closed_month is not null then p.amount is not null else not public.has_left(s.id, public.today_bangkok()) end order by s.codename),
         (select s.codename from public.staff s where s.id = f.supervisor_id), v.sees,
         case when v.sees then f.income_gross end, case when v.sees then f.income_net end, case when v.sees then f.cost_counted end, case when v.sees then f.profit end,
         f.bills_waiting::int, case when v.sees then f.cost_lines::int end,
         (select min(p.pay_date) from public.payout_lines l join public.payouts p on p.id = l.payout_id where v.sees and l.activity_id = f.id and l.activity_part = 'team'),
         (select min(p.pay_date) from public.payout_lines l join public.payouts p on p.id = l.payout_id where v.sees and l.activity_id = f.id and l.activity_part = 'supervisor')
  from public.activity_figures f join public.activity_types t on t.id = f.type_id
  cross join lateral (select public.sees_activity(f.id) as sees) v
  where public.is_staff()
  order by f.closed_month desc nulls first, f.to_date, f.name
$$;
revoke execute on function public.activity_list() from public, anon;
grant execute on function public.activity_list() to authenticated;

-- What comes from other pages: the money in, and the lines on supplier bills. Its own people may see it, but not the payer.
create or replace function public.activity_money(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() or not public.sees_activity(p_id) then raise exception 'Only the team of this activity sees its money'; end if;
  return jsonb_build_object(
    'income', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'receipt_no', r.receipt_no, 'date', q.received_date, 'gross', q.received_thb + q.wht_thb, 'net', q.revenue_ex_vat) order by q.received_date, r.receipt_no)
                          from public.payments q left join public.receipts r on r.id = q.receipt_id where q.activity_id = p_id), '[]'),
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'bill_id', b.id, 'supplier', b.supplier, 'bill_no', b.bill_no, 'label', l.label, 'thb', l.thb, 'tax', l.tax_thb, 'tax_known', b.tax_known) order by b.paid_on, l.seq)
                         from public.supplier_bill_lines l join public.supplier_bills b on b.id = l.bill_id where l.activity_id = p_id), '[]'));
end $$;
revoke execute on function public.activity_money(uuid) from public, anon;
grant execute on function public.activity_money(uuid) to authenticated;

-- ===== A closed activity is locked: its money in cannot change either, from any page.
create or replace function public.payments_activity_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if tg_op = 'UPDATE' and new.activity_id is not distinct from old.activity_id and new.received_thb = old.received_thb
     and new.wht_thb = old.wht_thb and new.vat_thb = old.vat_thb and new.received_date = old.received_date then return new; end if;
  select a.name into v from public.activities a where a.closed_month is not null
     and a.id in (case when tg_op <> 'INSERT' then old.activity_id end, case when tg_op <> 'DELETE' then new.activity_id end) limit 1;
  if v is not null then raise exception '% is closed. Reopen it first', v; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function public.payments_activity_guard() from public, anon, authenticated;
create trigger payments_activity_guard before insert or update or delete on public.payments for each row execute function public.payments_activity_guard();

-- ===== Add (p_id null) or change an activity with its people and typed costs, in one step.
-- p_costs: [{id, label, paid, vat}]; a cost left out is deleted.
create or replace function public.save_activity(
  p_id uuid, p_name text, p_type uuid, p_price numeric, p_from date, p_to date, p_team_pct numeric, p_people uuid[],
  p_supervisor uuid, p_supervisor_pct numeric, p_all_costs boolean, p_costs jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.activities; t public.activity_types; v_id uuid := p_id; bad text; today date := public.today_bangkok(); v_costs jsonb := coalesce(p_costs, '[]');
begin
  if not public.is_admin() then raise exception 'Only admin changes activities'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'Enter the name'; end if;
  select * into t from public.activity_types where id = p_type;
  if t.id is null then raise exception 'Choose the type'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'The end date is before the start date'; end if;
  if p_price < 0 then raise exception 'Enter the selling price as a number'; end if;
  if p_team_pct is null or p_team_pct not between 0 and 100 or (p_supervisor is not null and (p_supervisor_pct is null or p_supervisor_pct not between 0 and 100)) then
    raise exception 'Enter each share as a number from 0 to 100';
  end if;
  if exists (select 1 from jsonb_array_elements(v_costs) e where nullif(btrim(e->>'label'), '') is null or coalesce((e->>'paid')::numeric, 0) <= 0
               or (e->>'paid')::numeric <> round((e->>'paid')::numeric, 2)) then
    raise exception 'Every cost needs a name and an amount';
  end if;
  if p_id is not null then
    select * into a from public.activities where id = p_id for update;
    if a.id is null then raise exception 'This activity no longer exists'; end if;
    if a.closed_month is not null then raise exception 'This activity is closed. Reopen it first'; end if;
  end if;
  if t.off_from <= today and a.type_id is distinct from p_type then raise exception '% is switched off', t.name; end if;
  select string_agg(coalesce(s.codename, '?'), ', ') into bad
    from (select unnest(p_people) as x union select p_supervisor where p_supervisor is not null) q left join public.staff s on s.id = q.x
   where s.id is null or s.role <> 'staff' or not s.active or public.has_left(s.id, today);
  if bad is not null then raise exception '% cannot receive a share', bad; end if;

  if p_id is null then
    insert into public.activities (name, type_id, selling_price, from_date, to_date, all_costs_in, team_pct, supervisor_id, supervisor_pct)
    values (btrim(p_name), p_type, p_price, p_from, p_to, coalesce(p_all_costs, false), p_team_pct, p_supervisor, coalesce(p_supervisor_pct, t.supervisor_pct)) returning id into v_id;
  else
    update public.activities set name = btrim(p_name), type_id = p_type, selling_price = p_price, from_date = p_from, to_date = p_to,
           all_costs_in = coalesce(p_all_costs, false), team_pct = p_team_pct, supervisor_id = p_supervisor, supervisor_pct = coalesce(p_supervisor_pct, supervisor_pct)
     where id = p_id;
  end if;
  delete from public.activity_people where activity_id = v_id and not staff_id = any(coalesce(p_people, '{}'));
  insert into public.activity_people (activity_id, staff_id) select distinct v_id, x from unnest(p_people) x on conflict (activity_id, staff_id) do nothing;

  -- Only what really changed is written, so the history stays readable.
  delete from public.activity_costs c where c.activity_id = v_id and not exists (select 1 from jsonb_array_elements(v_costs) e where (e->>'id')::uuid = c.id);
  update public.activity_costs c set label = btrim(e.v->>'label'), paid_thb = (e.v->>'paid')::numeric, vat = coalesce((e.v->>'vat')::boolean, false), seq = e.o
    from jsonb_array_elements(v_costs) with ordinality e(v, o) where c.activity_id = v_id and c.id = (e.v->>'id')::uuid
     and (c.label, c.paid_thb, c.vat, c.seq) is distinct from (btrim(e.v->>'label'), (e.v->>'paid')::numeric, coalesce((e.v->>'vat')::boolean, false), e.o::int);
  insert into public.activity_costs (activity_id, seq, label, paid_thb, vat)
  select v_id, e.o, btrim(e.v->>'label'), (e.v->>'paid')::numeric, coalesce((e.v->>'vat')::boolean, false)
    from jsonb_array_elements(v_costs) with ordinality e(v, o) where e.v->>'id' is null;
  return v_id;
end $$;
revoke execute on function public.save_activity(uuid, text, uuid, numeric, date, date, numeric, uuid[], uuid, numeric, boolean, jsonb) from public, anon;
grant execute on function public.save_activity(uuid, text, uuid, numeric, date, date, numeric, uuid[], uuid, numeric, boolean, jsonb) to authenticated;

create or replace function public.delete_activity(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.activity_figures;
begin
  if not public.is_admin() then raise exception 'Only admin can delete an activity'; end if;
  perform 1 from public.activities where id = p_id for update;
  select * into f from public.activity_figures where id = p_id;
  if f.id is null then return; end if;
  if f.closed_month is not null then raise exception 'This activity is closed. Reopen it first'; end if;
  if f.income_lines > 0 or f.cost_lines > 0 then raise exception 'It has money in or costs. Delete those first'; end if;
  delete from public.activities where id = p_id;
end $$;
revoke execute on function public.delete_activity(uuid) from public, anon;
grant execute on function public.delete_activity(uuid) to authenticated;

-- ===== Close: the figures are locked and the shares go into the payout rounds of that month and quarter.
create or replace function public.close_activity(p_id uuid, p_month date) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.activity_figures; m date := date_trunc('month', p_month)::date; s record; n int; i int := 0; each_amt numeric; amt numeric; pay date;
begin
  if not public.is_admin() then raise exception 'Only admin can close an activity'; end if;
  perform 1 from public.activities where id = p_id for update;
  select * into f from public.activity_figures where id = p_id;
  if f.id is null then raise exception 'This activity no longer exists'; end if;
  if f.closed_month is not null then raise exception 'This activity is already closed'; end if;
  if m is null then raise exception 'Choose the month'; end if;
  if f.bills_waiting > 0 then raise exception 'The tax of a supplier bill is not in yet'; end if;
  if not f.all_costs_in then raise exception 'Tick "All costs are in" first'; end if;
  if f.income_gross <= 0 then raise exception 'No money in is recorded for this activity yet'; end if;
  if f.people = 0 then raise exception 'Choose who receives the team share'; end if;

  n := f.people;
  each_amt := trunc(f.team_amount / n, 2);
  if f.team_amount > 0 then pay := public.open_pay_date('next_month', m); end if;
  for s in select p.id, p.staff_id from public.activity_people p join public.staff st on st.id = p.staff_id
            where p.activity_id = p_id and not public.has_left(st.id, public.today_bangkok()) order by st.codename loop
    -- Split equally; a satang left over goes to the first names, so the parts always add up.
    amt := each_amt + case when i < round((f.team_amount - each_amt * n) * 100) then 0.01 else 0 end;
    i := i + 1;
    update public.activity_people set amount = amt where id = s.id;
    if amt > 0 then
      insert into public.payout_lines (payout_id, line_type, activity_id, activity_part, base_thb, share, amount)
      values (public.get_open_payout('staff', s.staff_id, null, pay), 'commission', p_id, 'team', f.profit, round(1.0 / n, 6), amt);
    end if;
  end loop;
  if f.supervisor_amount > 0 then
    insert into public.payout_lines (payout_id, line_type, activity_id, activity_part, base_thb, share, amount)
    values (public.get_open_payout('staff', f.supervisor_id, null, public.open_pay_date('quarterly', m)), 'commission', p_id, 'supervisor', f.profit - f.team_amount, 1, f.supervisor_amount);
  end if;
  update public.activities set closed_month = m, closed_at = now(), team_thb = f.team_amount, supervisor_thb = f.supervisor_amount where id = p_id;
end $$;
revoke execute on function public.close_activity(uuid, date) from public, anon;
grant execute on function public.close_activity(uuid, date) to authenticated;

create or replace function public.reopen_activity(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pids uuid[];
begin
  if not public.is_admin() then raise exception 'Only admin can reopen an activity'; end if;
  perform 1 from public.activities where id = p_id and closed_month is not null for update;
  if not found then return; end if;
  if public.activity_locked(p_id) then raise exception 'The round of this activity is already checked, so it cannot be reopened. Correct it in the next round'; end if;
  select array_agg(distinct payout_id) into pids from public.payout_lines where activity_id = p_id;
  delete from public.payout_lines where activity_id = p_id;
  delete from public.payouts p where p.id = any(pids) and p.status = 'draft' and not exists (select 1 from public.payout_lines l where l.payout_id = p.id);
  update public.activity_people set amount = null where activity_id = p_id and amount is not null;
  update public.activities set closed_month = null, closed_at = null, team_thb = null, supervisor_thb = null where id = p_id;
end $$;
revoke execute on function public.reopen_activity(uuid) from public, anon;
grant execute on function public.reopen_activity(uuid) to authenticated;

-- ===== Supplier bills
create or replace function public.bill_closed_activity(p_bill uuid, p_more uuid[]) returns text
language sql stable security definer set search_path = '' as $$
  select a.name from public.activities a where a.closed_month is not null
     and (a.id = any(p_more) or a.id in (select l.activity_id from public.supplier_bill_lines l where l.bill_id = p_bill)) limit 1
$$;
revoke execute on function public.bill_closed_activity(uuid, uuid[]) from public, anon, authenticated;

-- p_lines: [{label, activity_id, amount}] in GBP. They must add up to the bill.
create or replace function public.save_supplier_bill(
  p_id uuid, p_supplier text, p_no text, p_paid_on date, p_total numeric, p_thb numeric, p_no_tax boolean, p_pp36 numeric, p_pnd54 numeric, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id; v text; x record; n int; tax numeric; used_thb numeric := 0; used_tax numeric := 0; a_thb numeric; a_tax numeric; acts uuid[];
begin
  if not public.is_admin() then raise exception 'Only admin records supplier bills'; end if;
  if nullif(btrim(p_supplier), '') is null then raise exception 'Choose the supplier'; end if;
  if nullif(btrim(p_no), '') is null then raise exception 'Type the bill number'; end if;
  if p_paid_on is null then raise exception 'Enter the date it was paid'; end if;
  if coalesce(p_total, 0) <= 0 or coalesce(p_thb, 0) <= 0 then raise exception 'Type the bill total and the THB that left the bank'; end if;
  if p_pp36 < 0 or p_pnd54 < 0 then raise exception 'Type the tax as a number'; end if;
  n := coalesce(jsonb_array_length(p_lines), 0);
  if n = 0 or exists (select 1 from jsonb_array_elements(p_lines) e where nullif(btrim(e->>'label'), '') is null or coalesce((e->>'amount')::numeric, 0) <= 0) then
    raise exception 'Every line needs a name and an amount';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e where e->>'activity_id' is null) then raise exception 'Choose the activity of every line'; end if;
  if (select sum((e->>'amount')::numeric) from jsonb_array_elements(p_lines) e) <> p_total then raise exception 'The lines must add up to the bill'; end if;
  if exists (select 1 from public.supplier_bills b where lower(b.supplier) = lower(btrim(p_supplier)) and lower(b.bill_no) = lower(btrim(p_no)) and b.id is distinct from p_id) then
    raise exception 'Bill % of % is already recorded', btrim(p_no), btrim(p_supplier);
  end if;
  if p_id is not null then
    perform 1 from public.supplier_bills where id = p_id for update;
    if not found then raise exception 'This bill no longer exists'; end if;
  end if;
  select array_agg(distinct (e->>'activity_id')::uuid) into acts from jsonb_array_elements(p_lines) e;
  perform 1 from public.activities a where a.id = any(acts) or a.id in (select l.activity_id from public.supplier_bill_lines l where l.bill_id = p_id) order by a.id for update;
  v := public.bill_closed_activity(p_id, acts);
  if v is not null then raise exception '% is closed. Reopen it first', v; end if;

  if p_id is null then
    insert into public.supplier_bills (supplier, bill_no, paid_on, total_gbp, paid_thb, no_tax, pp36_thb, pnd54_thb)
    values (btrim(p_supplier), btrim(p_no), p_paid_on, p_total, p_thb, coalesce(p_no_tax, false), case when not coalesce(p_no_tax, false) then p_pp36 end, case when not coalesce(p_no_tax, false) then p_pnd54 end) returning id into v_id;
  else
    update public.supplier_bills set supplier = btrim(p_supplier), bill_no = btrim(p_no), paid_on = p_paid_on, total_gbp = p_total, paid_thb = p_thb, no_tax = coalesce(p_no_tax, false),
           pp36_thb = case when not coalesce(p_no_tax, false) then p_pp36 end, pnd54_thb = case when not coalesce(p_no_tax, false) then p_pnd54 end where id = p_id;
    delete from public.supplier_bill_lines where bill_id = p_id;
  end if;
  tax := case when coalesce(p_no_tax, false) then 0 else coalesce(p_pp36, 0) + coalesce(p_pnd54, 0) end;
  for x in select e, o from jsonb_array_elements(p_lines) with ordinality t(e, o) order by o loop
    -- The last line takes the rounding, so the lines always add up to what was paid.
    a_thb := case when x.o = n then p_thb - used_thb else round(p_thb * (x.e->>'amount')::numeric / p_total, 2) end;
    a_tax := case when x.o = n then tax - used_tax else round(tax * (x.e->>'amount')::numeric / p_total, 2) end;
    used_thb := used_thb + a_thb; used_tax := used_tax + a_tax;
    insert into public.supplier_bill_lines (bill_id, activity_id, seq, label, amount_gbp, thb, tax_thb)
    values (v_id, (x.e->>'activity_id')::uuid, x.o, btrim(x.e->>'label'), (x.e->>'amount')::numeric, a_thb, a_tax);
  end loop;
  return v_id;
end $$;
revoke execute on function public.save_supplier_bill(uuid, text, text, date, numeric, numeric, boolean, numeric, numeric, jsonb) from public, anon;
grant execute on function public.save_supplier_bill(uuid, text, text, date, numeric, numeric, boolean, numeric, numeric, jsonb) to authenticated;

create or replace function public.delete_supplier_bill(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not public.is_admin() then raise exception 'Only admin can delete a bill'; end if;
  perform 1 from public.activities a where a.id in (select l.activity_id from public.supplier_bill_lines l where l.bill_id = p_id) order by a.id for update;
  v := public.bill_closed_activity(p_id, null);
  if v is not null then raise exception '% is closed. Reopen it first', v; end if;
  delete from public.supplier_bills where id = p_id;
end $$;
revoke execute on function public.delete_supplier_bill(uuid) from public, anon;
grant execute on function public.delete_supplier_bill(uuid) to authenticated;

-- ===== Payouts: an invoice can be paid into an activity (US Application). The case's staff get no commission on it.
CREATE OR REPLACE FUNCTION public.generate_payouts(p_cycle text, p_period_start date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sch public.payout_schedules; r public.payout_rules; x record; s record;
  n_staff int; amt numeric; pid uuid; created int := 0; pay date; partner_pay date;
begin
  if not public.is_admin() then raise exception 'Only admin can generate payouts'; end if;
  select * into sch from public.payout_schedules where cycle = p_cycle and period_start = p_period_start;
  if sch.id is null then raise exception 'No payout schedule for % starting %', p_cycle, p_period_start; end if;
  pay := public.open_pay_date(p_cycle, sch.period_start);
  partner_pay := public.open_partner_pay_date(sch.period_start);

  for x in
    select pl.id as pl_id, pl.revenue_ex_vat, p.kind, rv.id as rv_id, rv.type, c.id as case_id, c.sub_agent_id, c.sub_agent_pct
    from public.payment_lines pl
    join public.payments p on p.id = pl.payment_id
    join public.receivables rv on rv.id = pl.receivable_id
    join public.cases c on c.id = rv.case_id
    where p.received_date between sch.period_start and sch.period_end and rv.type <> 'refund'
  loop
    r := public.rule_for(x.case_id, x.type);
    -- Money of an activity is shared when the activity is closed, never as commission too.
    if r.id is not null and x.kind <> 'activity' and r.cycle = p_cycle and r.count_when = 'payment' and r.method <> 'manual' then
      if r.recipient = 'team' then
        select count(*) into n_staff from public.team_members where team_id = r.team_id and not public.has_left(staff_id, sch.period_start);
      else
        select count(*) into n_staff from public.case_staff where case_id = x.case_id and end_date is null and not public.has_left(staff_id, sch.period_start);
      end if;
      if n_staff > 0 and not (r.method = 'fixed_per_case' and exists (
            select 1 from public.payout_lines l where l.payout_rule_id = r.id and l.case_id = x.case_id)) then
        for s in
          select tm.staff_id from public.team_members tm where r.recipient = 'team' and tm.team_id = r.team_id and not public.has_left(tm.staff_id, sch.period_start)
          union all
          select cs.staff_id from public.case_staff cs where r.recipient = 'case_staff' and cs.case_id = x.case_id and cs.end_date is null and not public.has_left(cs.staff_id, sch.period_start)
        loop
          continue when exists (select 1 from public.payout_lines l join public.payouts po on po.id = l.payout_id
                                where l.payment_line_id = x.pl_id and l.payout_rule_id = r.id and po.staff_id = s.staff_id);
          amt := case when r.method = 'percent' then round(x.revenue_ex_vat * r.value / 100 / n_staff, 2)
                      else round(r.value / n_staff, 2) end;
          continue when amt = 0;
          pid := public.get_open_payout('staff', s.staff_id, null, pay);
          insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, payment_line_id, base_thb, share, amount)
          values (pid, 'commission', r.id, x.case_id, x.pl_id, x.revenue_ex_vat, round(1.0 / n_staff, 6), amt);
          created := created + 1;
        end loop;
      end if;
    end if;

    if x.sub_agent_id is not null and coalesce(x.sub_agent_pct, 0) > 0 and not exists (
         select 1 from public.payout_lines l where l.payment_line_id = x.pl_id and l.line_type = 'sub_agent') then
      pid := public.get_open_payout('partner', null, x.sub_agent_id, partner_pay);
      insert into public.payout_lines (payout_id, line_type, case_id, payment_line_id, base_thb, share, amount)
      values (pid, 'sub_agent', x.case_id, x.pl_id, round(x.revenue_ex_vat * 1.07, 2), x.sub_agent_pct / 100,
              round(x.revenue_ex_vat * 1.07 * x.sub_agent_pct / 100, 2));
      created := created + 1;
    end if;
  end loop;

  for x in
    select distinct on (su.case_id, su.stage_id) su.id as su_id, su.case_id, su.stage_id
    from public.stage_updates su
    where su.status = 'completed' and su.date between sch.period_start and sch.period_end
    order by su.case_id, su.stage_id, su.date
  loop
    for r in select pr.* from public.payout_rules pr join public.cases c on c.id = x.case_id
             where pr.category_id = c.category_id and pr.count_when = 'stage' and pr.count_stage_id = x.stage_id
               and pr.cycle = p_cycle and pr.method <> 'manual' and pr.effective_intake <= c.intake
             order by pr.effective_intake desc limit 1
    loop
      continue when exists (select 1 from public.payout_lines l where l.payout_rule_id = r.id and l.case_id = x.case_id);
      if r.recipient = 'team' then
        select count(*) into n_staff from public.team_members where team_id = r.team_id and not public.has_left(staff_id, sch.period_start);
      else
        select count(*) into n_staff from public.case_staff where case_id = x.case_id and end_date is null and not public.has_left(staff_id, sch.period_start);
      end if;
      continue when n_staff = 0;
      for s in
        select tm.staff_id from public.team_members tm where r.recipient = 'team' and tm.team_id = r.team_id and not public.has_left(tm.staff_id, sch.period_start)
        union all
        select cs.staff_id from public.case_staff cs where r.recipient = 'case_staff' and cs.case_id = x.case_id and cs.end_date is null and not public.has_left(cs.staff_id, sch.period_start)
      loop
        pid := public.get_open_payout('staff', s.staff_id, null, pay);
        insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, stage_update_id, share, amount)
        values (pid, 'commission', r.id, x.case_id, x.su_id, round(1.0 / n_staff, 6), round(r.value / n_staff, 2));
        created := created + 1;
      end loop;
    end loop;
  end loop;
  return created;
end $function$;

-- ===== Money in: an activity is now chosen, not typed, and its money can pay an invoice. Otherwise the same as before.
-- p_parts: [{kind, amount, invoice_id, lines: [{receivable_id, amount}], case_id, activity_id, what}]
create or replace function public.save_receipt(
  p_id uuid, p_no text, p_date date, p_payer text, p_amount numeric, p_wht numeric, p_parts jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.receipts; v_no text := upper(btrim(p_no)); v_wht numeric := coalesce(p_wht, 0); x record; n int; i int := 0;
  cum numeric := 0; w numeric; amt numeric; pid uuid; inv public.invoices; rv uuid; k text; same boolean; made timestamptz; v_case uuid; old_cases uuid[]; bad boolean;
begin
  if not public.is_admin() then raise exception 'Only admin records money in'; end if;
  if v_no is null or v_no !~ '^T1[0-9]{4}(0[1-9]|1[0-2])[0-9]{3}$' then raise exception 'The receipt number should look like T1202701008'; end if;
  if p_date is null then raise exception 'Enter the date on the receipt'; end if;
  if substr(v_no, 3, 6) <> to_char(p_date, 'YYYYMM') then
    raise exception 'The number % belongs to another month than the date %', v_no, to_char(p_date, 'FMDD Mon YYYY');
  end if;
  if exists (select 1 from public.receipts q where q.receipt_no = v_no and q.id is distinct from p_id) then raise exception '% is already recorded', v_no; end if;
  if nullif(btrim(p_payer), '') is null then raise exception 'Enter the payer'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Enter the amount on the receipt'; end if;
  if v_wht < 0 or v_wht >= p_amount or v_wht <> round(v_wht, 2) then raise exception 'Tax withheld must be less than the amount'; end if;

  n := coalesce(jsonb_array_length(p_parts), 0);
  if n = 0 then raise exception 'Choose what it is for'; end if;
  select bool_or(coalesce((e->>'amount')::numeric, 0) <= 0 or (e->>'amount')::numeric <> round((e->>'amount')::numeric, 2)) into bad from jsonb_array_elements(p_parts) e;
  if bad then raise exception 'Enter an amount for every part'; end if;
  if (select sum((e->>'amount')::numeric) from jsonb_array_elements(p_parts) e) <> p_amount then raise exception 'The parts must add up to the receipt'; end if;
  if exists (select 1 from jsonb_array_elements(p_parts) e
              group by e->>'kind', e->>'invoice_id', e->>'case_id', e->>'activity_id', lower(btrim(coalesce(e->>'what', ''))) having count(*) > 1) then
    raise exception 'Two parts are for the same thing. Join them into one';
  end if;

  if p_id is not null then
    select * into r from public.receipts where id = p_id for update;
    if r.id is null then raise exception 'This receipt no longer exists'; end if;
    -- Nothing about the money changed: only the number or the payer. Always allowed.
    select r.date = p_date and r.amount_thb = p_amount and r.wht_thb = v_wht
       and (select count(*) from public.payments where receipt_id = p_id) = n
       and not exists (select 1 from jsonb_array_elements(p_parts) e where not exists (
             select 1 from public.payments pm where pm.receipt_id = p_id and pm.kind = e->>'kind'
                and pm.invoice_id is not distinct from (e->>'invoice_id')::uuid and pm.case_id is not distinct from (e->>'case_id')::uuid
                and pm.activity_id is not distinct from (e->>'activity_id')::uuid
                and coalesce(pm.what, '') = coalesce(btrim(e->>'what'), '') and pm.received_thb + pm.wht_thb = (e->>'amount')::numeric
                and (e->'lines' is null or jsonb_typeof(e->'lines') <> 'array' or not exists (
                      select 1 from jsonb_array_elements(e->'lines') q left join public.payment_lines l
                        on l.payment_id = pm.id and l.receivable_id = (q->>'receivable_id')::uuid
                       where coalesce(l.amount, 0) <> (q->>'amount')::numeric)))) into same;
    if not same and public.receipt_locked(p_id) then
      raise exception 'The commission from this receipt is already checked or paid, so only the number and the payer can change. Correct the amount in the next round';
    end if;
    if same then
      update public.receipts set receipt_no = v_no, payer = btrim(p_payer) where id = p_id;
      return p_id;
    end if;
    made := r.created_at;
    select array_agg(case_id) into old_cases from public.payments where receipt_id = p_id and case_id is not null;
    perform public.drop_receipt_payments(p_id);
    update public.receipts set receipt_no = v_no, date = p_date, payer = btrim(p_payer), amount_thb = p_amount, wht_thb = v_wht where id = p_id;
  else
    insert into public.receipts (receipt_no, date, payer, amount_thb, wht_thb) values (v_no, p_date, btrim(p_payer), p_amount, v_wht) returning * into r;
    made := r.created_at;
  end if;

  for x in select e from jsonb_array_elements(p_parts) with ordinality t(e, o) order by o loop
    i := i + 1; k := x.e->>'kind'; amt := (x.e->>'amount')::numeric; v_case := null;
    -- Tax withheld is shared by the size of each part, to the satang.
    w := round(v_wht * (cum + amt) / p_amount, 2) - round(v_wht * cum / p_amount, 2);
    cum := cum + amt;
    if k = 'activity' and x.e->>'invoice_id' is not null and x.e->>'activity_id' is null then raise exception 'Choose the activity'; end if;
    if k = 'commission' or (k = 'activity' and x.e->>'invoice_id' is not null) then
      select * into inv from public.invoices where id = (x.e->>'invoice_id')::uuid for update;
      if inv.id is null then raise exception 'Choose the invoice'; end if;
      if inv.status not in ('issued', 'partially_paid') then raise exception 'Invoice % is not waiting for money', coalesce(inv.invoice_no, '(draft)'); end if;
      if jsonb_typeof(x.e->'lines') = 'array' then
        if not exists (select 1 from jsonb_array_elements(x.e->'lines') q where (q->>'amount')::numeric > 0) then raise exception 'Enter how much of each student was paid'; end if;
        if exists (select 1 from jsonb_array_elements(x.e->'lines') q where (q->>'amount')::numeric < 0
              or (q->>'amount')::numeric > coalesce((select sum(il.amount) from public.invoice_lines il where il.invoice_id = inv.id and il.receivable_id = (q->>'receivable_id')::uuid), 0)
                   - coalesce((select sum(l.amount) from public.payment_lines l where l.receivable_id = (q->>'receivable_id')::uuid), 0)) then
          raise exception 'A student cannot be paid more than what is left on the invoice';
        end if;
        pid := public.record_payment(inv.id, p_date, amt - w, 0, w, x.e->'lines');
      else
        pid := public.record_payment(inv.id, p_date, amt - w, 0, w, null);
      end if;
    elsif k = 'visa' then
      v_case := (x.e->>'case_id')::uuid;
      if v_case is null then
        insert into public.payments (received_date, received_thb, wht_thb) values (p_date, amt - w, w) returning id into pid;
      else
        if not exists (select 1 from public.cases c join public.categories g on g.id = c.category_id where c.id = v_case and g.name_en = 'Visa') then
          raise exception 'Choose a Visa case';
        end if;
        -- The fee waiting to be billed on this case, or a new one: no invoice is needed for Visa.
        select q.id into rv from public.receivables q where q.case_id = v_case and q.type = 'service_fee' and q.status = 'expected'
           and not exists (select 1 from public.invoice_lines il join public.invoices v on v.id = il.invoice_id where il.receivable_id = q.id and v.status <> 'cancelled')
         order by q.created_at limit 1;
        if rv is null then
          insert into public.receivables (type, payer_type, payer_name, case_id, application_id, income_term_id, amount, currency, expected_date, from_receipt)
          select 'service_fee', 'individual', btrim(p_payer), v_case, a.id, a.term, amt, 'THB', p_date, true
            from (select 1) one left join lateral (
                   select ap.id, it.id as term from public.applications ap left join public.income_terms it on it.product_id = ap.product_id and it.type = 'service_fee'
                      and not exists (select 1 from public.receivables z where z.application_id = ap.id and z.income_term_id = it.id)
                    where ap.case_id = v_case order by it.seq nulls last limit 1) a on true
          returning id into rv;
        else
          update public.receivables set amount = amt, currency = 'THB' where id = rv;
        end if;
        pid := public.record_payment(null, p_date, amt - w, 0, w, jsonb_build_array(jsonb_build_object('receivable_id', rv, 'amount', amt)));
      end if;
    elsif k in ('activity', 'career_test', 'other') then
      if k = 'other' and nullif(btrim(x.e->>'what'), '') is null then raise exception 'Enter the kind of income'; end if;
      -- A name typed before the Activities pages existed stays until the activity is chosen.
      if k = 'activity' and x.e->>'activity_id' is null and (p_id is null or nullif(btrim(x.e->>'what'), '') is null) then
        raise exception 'Choose the activity';
      end if;
      insert into public.payments (received_date, received_thb, wht_thb) values (p_date, amt - w, w) returning id into pid;
    else
      raise exception 'Choose what it is for';
    end if;
    update public.payments set receipt_id = r.id, part = i, kind = k, case_id = v_case, created_at = made,
           activity_id = case when k = 'activity' then (x.e->>'activity_id')::uuid end,
           what = case when k = 'other' or (k = 'activity' and x.e->>'activity_id' is null) then nullif(btrim(x.e->>'what'), '') end
     where id = pid;
  end loop;

  -- Work out the commission straight away.
  if exists (select 1 from jsonb_array_elements(p_parts) e where e->>'kind' = 'commission' or e->>'invoice_id' is not null or (e->>'kind' = 'visa' and e->>'case_id' is not null)) then
    perform public.generate_payouts('next_month', date_trunc('month', p_date)::date);
  end if;
  perform public.recount_visa(old_cases);
  return r.id;
end $$;

-- ===== Advisor: activities with their figures (no payer, no supplier, no cost names)
create view analytics.activities as
  select f.id, f.name, t.name as type, f.from_date, f.to_date, f.closed_month, f.selling_price, f.income_gross, f.income_net, f.cost_counted as costs, f.profit,
         f.team_pct, f.team_amount, s.codename as supervisor, f.supervisor_pct, f.supervisor_amount, f.company_amount,
         array(select st.codename from public.activity_people p join public.staff st on st.id = p.staff_id where p.activity_id = f.id order by 1) as team
  from public.activity_figures f join public.activity_types t on t.id = f.type_id left join public.staff s on s.id = f.supervisor_id;
grant select on analytics.activities to advisor_ro;
