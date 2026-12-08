-- Each person can put their meals in their own order, the four default meals
-- included. The defaults (Breakfast, Lunch, Snacks, Dinner) are one shared row
-- each, so their meal_types.sort_order cannot change without moving them for
-- everyone. A person's own position lives beside their other per-meal settings
-- (shown, quick log, default time); NULL means "use the meal's own order".
ALTER TABLE user_meal_visibilities ADD COLUMN IF NOT EXISTS sort_order integer;

-- Where a meal sits for one person: their own position, else the meal's own.
-- Every query that lists things by meal orders through this, so the diary,
-- reports, plans and pickers all agree.
CREATE OR REPLACE FUNCTION public.meal_type_position(p_meal_type_id uuid, p_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (SELECT umv.sort_order
       FROM public.user_meal_visibilities umv
      WHERE umv.meal_type_id = p_meal_type_id
        AND umv.user_id = p_user_id),
    (SELECT mt.sort_order
       FROM public.meal_types mt
      WHERE mt.id = p_meal_type_id)
  );
$$;
