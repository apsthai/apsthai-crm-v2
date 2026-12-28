-- Owner, 28 Dec 2026: staff see a Work log type only when they are in it, also a type everyone in it may add to (TikTok):
-- a usual person, on one of its items, or the person who added one. Admin and the viewer see all types.
create or replace function public.my_piece_types() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select t.id from public.piece_types t
  where public.is_admin() or public.is_viewer()
     or exists (select 1 from public.piece_type_people p where p.type_id = t.id and p.staff_id = public.current_staff_id())
     or exists (select 1 from public.work_items w where w.type_id = t.id and w.created_by = public.current_staff_id())
     or exists (select 1 from public.work_items w join public.work_item_people x on x.item_id = w.id
                 where w.type_id = t.id and x.staff_id = public.current_staff_id())
$$;

-- Nobody adds to a type they do not see.
create or replace function public.work_items_own_type() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.current_staff_id() is not null and new.type_id not in (select public.my_piece_types()) then
    raise exception 'You are not in this type of work. Ask admin to add you in Admin, Types';
  end if;
  return new;
end $$;
revoke execute on function public.work_items_own_type() from public, anon, authenticated;
create trigger work_items_own_type before insert on public.work_items for each row execute function public.work_items_own_type();
