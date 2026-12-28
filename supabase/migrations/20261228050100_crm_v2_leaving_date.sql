-- Leaving date (owner-approved Dec 2026): the first day a person no longer works here.
-- From that day: no access, no new cases or tasks, and a payout whose pay day is on or after it is not paid.
-- Everything is worked out from the date, so correcting the date corrects everything.
alter table public.staff add column leaving_date date;
comment on column public.staff.leaving_date is 'First day the person no longer works here. Null = staying.';

create or replace function public.has_left(p_staff uuid, p_on date) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select s.leaving_date <= p_on from public.staff s where s.id = p_staff), false) $$;
revoke execute on function public.has_left(uuid, date) from public, anon;
grant execute on function public.has_left(uuid, date) to authenticated;

-- Access ends by itself on the leaving date.
create or replace function public.current_staff_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select s.id from public.staff s where s.auth_user_id = auth.uid() and s.active
        and (s.leaving_date is null or s.leaving_date > public.today_bangkok()) $$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.current_staff_id() is not null $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select case when auth.uid() is null then true   -- service role / maintenance
              else coalesce((select s.role = 'admin' from public.staff s where s.id = public.current_staff_id()), false) end
$$;

create or replace function public.is_viewer() returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce((select s.role = 'viewer' from public.staff s where s.id = public.current_staff_id()), false) $$;

-- You cannot set your own leaving date: nobody could undo it.
create or replace function public.staff_leaving_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.leaving_date is not null and new.leaving_date is distinct from old.leaving_date and new.id = public.current_staff_id() then
    raise exception 'You cannot set your own leaving date';
  end if;
  return new;
end $$;
create trigger staff_leaving_guard before update of leaving_date on public.staff for each row execute function public.staff_leaving_guard();

-- No new cases or tasks for someone who has left.
create or replace function public.check_case_staff() returns trigger
language plpgsql set search_path = '' as $$ begin
  if not (select s.handles_cases from public.staff s where s.id = new.staff_id) then
    raise exception 'This staff member does not handle cases';
  end if;
  if new.end_date is null and (tg_op = 'INSERT' or new.staff_id is distinct from old.staff_id)
     and public.has_left(new.staff_id, public.today_bangkok()) then
    raise exception 'This person has left, so they cannot be put on a case';
  end if;
  if new.end_date is null and (
     select count(*) from public.case_staff cs
     where cs.case_id = new.case_id and cs.end_date is null and cs.id <> new.id) >= 2 then
    raise exception 'A case can have at most 2 active staff';
  end if;
  return new;
end $$;

create or replace function public.tasks_leaver_guard() returns trigger
language plpgsql set search_path = '' as $$ begin
  if new.done_at is null and new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and public.has_left(new.assigned_to, public.today_bangkok()) then
    raise exception 'This person has left, so they cannot be given a task';
  end if;
  return new;
end $$;
-- Named to run after tasks_before, which fills in the default person.
create trigger tasks_leaver_guard before insert or update of assigned_to on public.tasks for each row execute function public.tasks_leaver_guard();

-- Not paid: a round whose pay day is on or after the leaving date. What was already paid stays as it is.
create or replace function public.payout_forfeited(p_staff uuid, p_pay_date date, p_status text) returns boolean
language sql stable security definer set search_path = ''
as $$ select p_staff is not null and p_status <> 'paid' and public.has_left(p_staff, p_pay_date) $$;
revoke execute on function public.payout_forfeited(uuid, date, text) from public, anon;
grant execute on function public.payout_forfeited(uuid, date, text) to authenticated;

create or replace function public.payouts_leaver_guard() returns trigger
language plpgsql set search_path = '' as $$ begin
  if new.status = 'paid' and old.status <> 'paid' and public.has_left(new.staff_id, new.pay_date) then
    raise exception 'This person left before the pay day, so this round is not paid';
  end if;
  return new;
end $$;
create trigger payouts_leaver_guard before update of status on public.payouts for each row execute function public.payouts_leaver_guard();

-- Hand over: open cases and open tasks go to someone else, in one step. Closed cases keep their history.
create or replace function public.move_open_work(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x record; n_cases int := 0; n_tasks int := 0; today date := public.today_bangkok();
begin
  if not public.is_admin() then raise exception 'Only admin can move cases and tasks'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'Choose who takes the cases and tasks'; end if;
  if not exists (select 1 from public.staff s where s.id = p_to and s.active and s.handles_cases and s.role <> 'viewer' and s.leaving_date is null) then
    raise exception 'Choose someone who handles cases and is not leaving';
  end if;
  for x in select cs.id, cs.case_id from public.case_staff cs join public.cases c on c.id = cs.case_id
            where cs.staff_id = p_from and cs.end_date is null and c.overall_status in ('not_started', 'in_progress')
  loop
    update public.case_staff set end_date = greatest(today, start_date) where id = x.id;
    if not exists (select 1 from public.case_staff cs where cs.case_id = x.case_id and cs.staff_id = p_to and cs.end_date is null) then
      insert into public.case_staff (case_id, staff_id) values (x.case_id, p_to);
    end if;
    n_cases := n_cases + 1;
  end loop;
  update public.tasks set assigned_to = p_to where assigned_to = p_from and done_at is null;
  get diagnostics n_tasks = row_count;
  return jsonb_build_object('cases', n_cases, 'tasks', n_tasks);
end $$;
revoke execute on function public.move_open_work(uuid, uuid) from public, anon;
grant execute on function public.move_open_work(uuid, uuid) to authenticated;

-- Team commission: from the month after someone has left, the split no longer counts them.
CREATE OR REPLACE FUNCTION public.generate_payouts(p_cycle text, p_period_start date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sch public.payout_schedules; r public.payout_rules; x record; s record;
  n_staff int; amt numeric; pid uuid; created int := 0;
begin
  if not public.is_admin() then raise exception 'Only admin can generate payouts'; end if;
  select * into sch from public.payout_schedules where cycle = p_cycle and period_start = p_period_start;
  if sch.id is null then raise exception 'No payout schedule for % starting %', p_cycle, p_period_start; end if;

  for x in
    select pl.id as pl_id, pl.revenue_ex_vat, rv.id as rv_id, rv.type, c.id as case_id, c.sub_agent_id, c.sub_agent_pct
    from public.payment_lines pl
    join public.payments p on p.id = pl.payment_id
    join public.receivables rv on rv.id = pl.receivable_id
    join public.cases c on c.id = rv.case_id
    where p.received_date between sch.period_start and sch.period_end and rv.type <> 'refund'
  loop
    r := public.rule_for(x.case_id, x.type);
    if r.id is not null and r.cycle = p_cycle and r.count_when = 'payment' and r.method <> 'manual' then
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
          pid := public.get_open_payout('staff', s.staff_id, null, sch.pay_date);
          insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, payment_line_id, base_thb, share, amount)
          values (pid, 'commission', r.id, x.case_id, x.pl_id, x.revenue_ex_vat, round(1.0 / n_staff, 6), amt);
          created := created + 1;
        end loop;
      end if;
    end if;

    if x.sub_agent_id is not null and coalesce(x.sub_agent_pct, 0) > 0 and not exists (
         select 1 from public.payout_lines l where l.payment_line_id = x.pl_id and l.line_type = 'sub_agent') then
      pid := public.get_open_payout('partner', null, x.sub_agent_id, coalesce(sch.partner_pay_date, sch.pay_date));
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
        pid := public.get_open_payout('staff', s.staff_id, null, sch.pay_date);
        insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, stage_update_id, share, amount)
        values (pid, 'commission', r.id, x.case_id, x.su_id, round(1.0 / n_staff, 6), round(r.value / n_staff, 2));
        created := created + 1;
      end loop;
    end loop;
  end loop;
  return created;
end $function$;
