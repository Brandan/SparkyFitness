-- A stored order for the rows of a diary meal, logged or planned, so a meal
-- can be rearranged without changing anyone's time. A row without a position
-- (everything logged before this, and anything added since the meal was last
-- rearranged) sorts after the positioned rows, by time, as before.
ALTER TABLE food_entries ADD COLUMN IF NOT EXISTS sort_order integer;
ALTER TABLE food_entry_meals ADD COLUMN IF NOT EXISTS sort_order integer;
ALTER TABLE planned_food_items ADD COLUMN IF NOT EXISTS sort_order integer;

-- A planned food or meal can carry the time it is planned for; Add to diary
-- writes it on the entry.
ALTER TABLE planned_food_items ADD COLUMN IF NOT EXISTS entry_time time;

-- A meal plan item changed for one day becomes a one-off copy. This keeps the
-- plan it came from, so the diary can still name the plan.
ALTER TABLE planned_food_items
  ADD COLUMN IF NOT EXISTS source_template_id uuid
  REFERENCES meal_plan_templates(id) ON DELETE SET NULL;

-- 'replaced': the plan item was swapped for a one-off copy on that day.
ALTER TABLE meal_plan_occurrences DROP CONSTRAINT IF EXISTS meal_plan_occurrences_status_check;
ALTER TABLE meal_plan_occurrences ADD CONSTRAINT meal_plan_occurrences_status_check
  CHECK (status IN ('added', 'skipped', 'replaced'));

-- A row moved to another meal or day loses its place: it goes to the end of
-- where it lands. Done in a trigger so every update path (edit dialogs, the
-- move endpoint, AI tools, imports) behaves the same.
CREATE OR REPLACE FUNCTION public.reset_meal_sort_order_on_move()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.meal_type_id IS DISTINCT FROM OLD.meal_type_id
     OR NEW.entry_date IS DISTINCT FROM OLD.entry_date THEN
    NEW.sort_order := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_planned_sort_order_on_move()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.meal_type_id IS DISTINCT FROM OLD.meal_type_id
     OR NEW.plan_date IS DISTINCT FROM OLD.plan_date THEN
    NEW.sort_order := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS food_entries_reset_sort_order ON food_entries;
CREATE TRIGGER food_entries_reset_sort_order
  BEFORE UPDATE OF meal_type_id, entry_date ON food_entries
  FOR EACH ROW EXECUTE FUNCTION public.reset_meal_sort_order_on_move();

DROP TRIGGER IF EXISTS food_entry_meals_reset_sort_order ON food_entry_meals;
CREATE TRIGGER food_entry_meals_reset_sort_order
  BEFORE UPDATE OF meal_type_id, entry_date ON food_entry_meals
  FOR EACH ROW EXECUTE FUNCTION public.reset_meal_sort_order_on_move();

DROP TRIGGER IF EXISTS planned_food_items_reset_sort_order ON planned_food_items;
CREATE TRIGGER planned_food_items_reset_sort_order
  BEFORE UPDATE OF meal_type_id, plan_date ON planned_food_items
  FOR EACH ROW EXECUTE FUNCTION public.reset_planned_sort_order_on_move();
