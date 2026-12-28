-- Owner, 28 Dec 2026: on a Work log item the team picks only from the usual people of the type. Admin can add anybody.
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

  -- The rate in force on that date; nobody types another one (p_rate is not used). An item keeps its own rate until its date changes.
  select r.rate into v_rate from public.piece_rates r where r.type_id = p_type and r.from_date <= p_date order by r.from_date desc limit 1;
  if p_id is not null and w.date = p_date then v_rate := w.rate; end if;
  if v_rate is null then raise exception 'There is no rate for % on this date yet. Set one in Admin, Types', t.name; end if;

  select count(distinct x) into n from unnest(p_staff) x;
  if coalesce(n, 0) = 0 then raise exception 'Choose who receives it'; end if;
  select string_agg(coalesce(st.codename, '?'), ', ') into bad from (select distinct x from unnest(p_staff) x) q left join public.staff st on st.id = q.x
   where st.id is null or st.role <> 'staff' or not st.active or public.has_left(st.id, p_date);
  if bad is not null then raise exception '% cannot receive a share on this date', bad; end if;

  -- The team picks from the usual people; only admin adds somebody else. A person admin already put on the item may stay.
  if not admin then
    select string_agg(st.codename, ', ' order by st.codename) into bad from public.staff st
     where st.id = any(p_staff)
       and not exists (select 1 from public.piece_type_people p where p.type_id = p_type and p.staff_id = st.id)
       and not exists (select 1 from public.work_item_people x where x.item_id = p_id and x.staff_id = st.id);
    if bad is not null then raise exception '% is not one of the usual people. Only admin can add somebody else', bad; end if;
  end if;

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
