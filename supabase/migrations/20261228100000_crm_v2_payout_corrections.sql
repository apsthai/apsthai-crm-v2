-- Corrections (owner's rule, 27 Dec 2026): an item that is already checked or paid is never edited.
-- The difference goes into the next open round as an 'adjustment' line with a reason.
alter table public.payout_lines add column corrects_id uuid references public.payout_lines(id);
alter table public.payout_lines add constraint payout_lines_corrects check (corrects_id is null or (line_type = 'adjustment' and corrects_id <> id));
create index payout_lines_corrects on public.payout_lines (corrects_id) where corrects_id is not null;

-- The first round after p_after that nobody has checked yet. A round of the past counts only if something still waits in it.
create function public.next_correction_date(p_type text, p_after date) returns date
language sql stable security definer set search_path to '' as $$
  select x.d from (
    select case when p_type = 'partner' then coalesce(ps.partner_pay_date, ps.pay_date) else ps.pay_date end as d
      from public.payout_schedules ps where ps.cycle = 'next_month') x
   where (p_after is null or x.d > p_after)
     and not exists (select 1 from public.payouts p where p.recipient_type = p_type and p.pay_date = x.d and p.status <> 'draft')
     and (x.d >= public.today_bangkok() or exists (select 1 from public.payouts p where p.recipient_type = p_type and p.pay_date = x.d))
   order by x.d limit 1
$$;
revoke execute on function public.next_correction_date(text, date) from public, anon;
grant execute on function public.next_correction_date(text, date) to authenticated;

-- Save one correction. Three ways to call it:
--   p_id: change a correction that is still in an open round.
--   p_line: correct a line of a checked or paid round.
--   p_staff or p_partner: a correction with no line behind it (somebody who was left out).
-- p_right is what the line should have been: the database works out the difference, earlier corrections included.
-- With no line behind it, p_amount is the amount to add, or to take off when below 0.
create function public.save_correction(p_id uuid, p_line uuid, p_staff uuid, p_partner uuid, p_right numeric, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare
  v_id uuid := p_id; me public.payout_lines; src public.payout_lines; po public.payouts;
  v_root uuid; v_staff uuid := p_staff; v_partner uuid := p_partner; v_type text; v_after date; v_day date; diff numeric; left_on date; who text;
begin
  if not public.is_admin() then raise exception 'Only admin can correct a payout'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Write the reason'; end if;

  if v_id is not null then
    select * into me from public.payout_lines where id = v_id and line_type = 'adjustment' for update;
    if me.id is null then raise exception 'This correction does not exist any more'; end if;
    select * into po from public.payouts where id = me.payout_id;
    if po.status <> 'draft' then raise exception 'The round of this correction is already checked. Correct it again in the next round'; end if;
    v_root := me.corrects_id;
  elsif p_line is not null then
    select coalesce(corrects_id, id) into v_root from public.payout_lines where id = p_line;
    if v_root is null then raise exception 'This line does not exist any more'; end if;
  end if;

  if v_root is not null then
    select * into src from public.payout_lines where id = v_root for update;
    select * into po from public.payouts where id = src.payout_id;
    if po.status = 'draft' then raise exception 'This round is not checked yet, so change the item itself'; end if;
    if p_right is null or p_right < 0 then raise exception 'Type the right amount'; end if;
    v_staff := po.staff_id; v_partner := po.partner_id; v_after := po.pay_date;
    if v_id is null and exists (select 1 from public.payout_lines l join public.payouts p on p.id = l.payout_id
                                 where l.corrects_id = v_root and p.status = 'draft') then
      raise exception 'This line already has a correction waiting in an open round. Change that one';
    end if;
    diff := round(p_right, 2) - src.amount
      - coalesce((select sum(l.amount) from public.payout_lines l where l.corrects_id = v_root and l.id is distinct from v_id), 0);
    if diff = 0 then raise exception 'This is what was already paid, so there is nothing to correct'; end if;
  else
    diff := round(p_amount, 2);
    if coalesce(diff, 0) = 0 then raise exception 'Type the amount to add, or to take off with a minus'; end if;
  end if;

  if v_id is not null then
    update public.payout_lines set amount = diff, note = btrim(p_reason) where id = v_id;
    return v_id;
  end if;

  if (v_staff is null) = (v_partner is null) then raise exception 'Choose the person'; end if;
  v_type := case when v_staff is null then 'partner' else 'staff' end;
  v_day := public.next_correction_date(v_type, v_after);
  if v_day is null then raise exception 'No pay date is set up for the next round yet'; end if;
  select s.leaving_date, s.codename into left_on, who from public.staff s where s.id = v_staff;
  if left_on <= v_day then raise exception '% left before the next round is paid, so a correction there would never be paid', who; end if;

  insert into public.payout_lines (payout_id, line_type, corrects_id, amount, note)
  values (public.get_open_payout(v_type, v_staff, v_partner, v_day), 'adjustment', v_root, diff, btrim(p_reason)) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.save_correction(uuid, uuid, uuid, uuid, numeric, numeric, text) from public, anon;
grant execute on function public.save_correction(uuid, uuid, uuid, uuid, numeric, numeric, text) to authenticated;

create function public.delete_correction(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare po public.payouts;
begin
  if not public.is_admin() then raise exception 'Only admin can delete a correction'; end if;
  select p.* into po from public.payouts p join public.payout_lines l on l.payout_id = p.id where l.id = p_id and l.line_type = 'adjustment';
  if po.id is null then return; end if;
  if po.status <> 'draft' then raise exception 'The round of this correction is already checked, so it cannot be deleted'; end if;
  delete from public.payout_lines where id = p_id;
  delete from public.payouts p where p.id = po.id and not exists (select 1 from public.payout_lines l where l.payout_id = p.id);
end $$;
revoke execute on function public.delete_correction(uuid) from public, anon;
grant execute on function public.delete_correction(uuid) to authenticated;

-- A correction can take a round below 0. Nobody can be paid less than nothing, so such a round cannot be checked.
create function public.payouts_below_zero() returns trigger
language plpgsql security definer set search_path to '' as $$
declare who text;
begin
  if new.status <> 'draft' and old.status = 'draft' and new.total < 0 then
    select coalesce((select codename from public.staff where id = new.staff_id), (select name from public.partners where id = new.partner_id)) into who;
    raise exception 'The total of % is below 0. Make the correction smaller and take the rest off in a later round', who;
  end if;
  return new;
end $$;
revoke execute on function public.payouts_below_zero() from public, anon, authenticated;
create trigger payouts_below_zero before update of status on public.payouts for each row execute function public.payouts_below_zero();
