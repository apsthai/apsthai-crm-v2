-- Owner, 28 Dec 2026: a type only admin adds (Career Test) is seen only by the people in it: the usual people, and anybody
-- who is on one of its items. A type everyone may add to is seen by everyone. Admin and the viewer see all types.
create or replace function public.my_piece_types() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.piece_types t
  where public.is_admin() or public.is_viewer() or not t.admin_only
     or exists (select 1 from public.piece_type_people p where p.type_id = t.id and p.staff_id = public.current_staff_id())
     or exists (select 1 from public.work_items w join public.work_item_people x on x.item_id = w.id
                 where w.type_id = t.id and x.staff_id = public.current_staff_id())
$$;
revoke execute on function public.my_piece_types() from public, anon;
grant execute on function public.my_piece_types() to authenticated;

alter policy piece_types_read on public.piece_types using ((select public.is_staff()) and id in (select public.my_piece_types()));
alter policy piece_type_people_read on public.piece_type_people using ((select public.is_staff()) and type_id in (select public.my_piece_types()));
alter policy piece_rates_read on public.piece_rates using ((select public.is_staff()) and type_id in (select public.my_piece_types()));
alter policy work_items_read on public.work_items using ((select public.is_staff()) and type_id in (select public.my_piece_types()));
-- The items a person may see decide which of these rows they see.
alter policy work_item_people_read on public.work_item_people using ((select public.is_staff()) and item_id in (select w.id from public.work_items w));

create or replace function public.work_item_rounds(p_type uuid, p_from date, p_to date)
returns table (item_id uuid, pay_date date, locked boolean)
language sql stable security definer set search_path = '' as $$
  select w.id, min(p.pay_date), bool_or(p.status <> 'draft')
  from public.work_items w join public.payout_lines l on l.work_item_id = w.id join public.payouts p on p.id = l.payout_id
  where public.is_staff() and w.type_id = p_type and p_type in (select public.my_piece_types()) and w.date between p_from and p_to
  group by w.id
$$;
