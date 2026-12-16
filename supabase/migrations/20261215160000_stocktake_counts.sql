-- A stocktake or correction is a count, even when it finds nothing: an item that was "unknown"
-- (never counted) and is counted at zero becomes "out", not "unknown" forever.
-- Mirrored in src/features/inventory/stock-state.ts (applyDelta's `counted` flag).

create or replace function public.stock_events_apply()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.stock_items s
     set unopened = greatest(0, s.unopened + new.delta_unopened),
         open_fraction = least(1, greatest(0, s.open_fraction + new.delta_open)),
         -- Leaving "unknown" lets stock_items_set_state compute the real state (with the minimum).
         state = case
           when s.state = 'unknown' and new.reason in ('stocktake', 'correction')
             then public.compute_stock_state(
               greatest(0, s.unopened + new.delta_unopened),
               least(1, greatest(0, s.open_fraction + new.delta_open)),
               null)
           else s.state
         end
   where s.id = new.stock_item_id
     and s.user_id = new.user_id;
  return null;
end;
$$;
