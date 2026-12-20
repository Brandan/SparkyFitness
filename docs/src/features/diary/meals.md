# Meals & Meal Categories

This section provides an overview of meal-related features in SparkyFitness.

---

## Suggested Meal Category Times

SparkyFitness dynamically suggests the appropriate meal category (e.g., Breakfast, Lunch, Dinner, Snacks, or custom categories) when you log food based on your current time of day.

### How Suggested Times Work

Each meal category can have a **Default Time** assigned to it:

- When you log food, the app finds the meal category whose `default_time` is the **latest time that is less than or equal to your current time** ($\le \text{now}$).
- Each meal category's default time defines the start of its window until the next scheduled meal.
- For example, if **Snacks** is set to `5:00 PM` (`17:00`) and **Dinner** is set to `7:00 PM` (`19:00`):
  - Logging food between `5:00 PM` and `6:59 PM` will automatically suggest **Snacks**.
  - Logging food at or after `7:00 PM` will automatically suggest **Dinner**.

### Customizing Default Times

You can customize the target start time for any meal category on both Web and Mobile:

- **Web**: Go to **Settings → Meal Categories** and edit the **Default Time** (`HH:MM`) for any category.
- **Mobile**: Go to **Settings → Food Settings → Suggested Meal Times** and adjust the target times (`HH:MM`).

### Changing the Order of Meal Categories

You can put your meal categories in any order, the defaults included. For example, you can move Snacks below Dinner. The order is yours alone. Moving a default category doesn't change it for anyone else on the server. The Diary, reports, meal plans and planned meals all list meals in this order.

- **Web**: Go to **Settings → Meal Categories** and drag a category by its grip. With the keyboard, focus the grip, press Space, move it with the arrow keys and press Space again. **Undo** appears after each move.
- **Mobile**: Go to **Settings → Food Settings → Meal Types** and drag a row by its handle. With a screen reader, use the row's Move up and Move down actions. **Undo** appears after each move.

A new category goes at the end of the list.

### Deleting a Custom Meal Category

Custom meal categories can be deleted from **Settings → Meal Categories** on Web. System defaults (Breakfast, Lunch, Dinner, Snacks) cannot be deleted, only hidden.

If the category has never been used, it is removed immediately. If anything still references it, a dialog shows exactly what is affected — diary entries, logged meals, planned items, and meal plan template items — and offers two choices:

- **Move items and delete** — everything is reassigned to another meal category you pick. Nutrition values, dates, and times are preserved; only the category label changes, so daily totals stay the same. This is the recommended option.
- **Delete everything** — permanently removes those records along with their logged nutrition. This cannot be undone.

If someone you share your diary with has entries in that category, the delete is refused until those are cleared, since they are not yours to remove.

::: info
Prefer hiding a category (the eye icon) if you only want it out of your diary. Hiding keeps all history intact.
:::
---

## Custom Meals

Custom meals can be created and consist of previously added foods. That way, you can group foods together and don't have to add them one by one. An example of how this might look like is provided below:

Meal Management:
![image](https://github.com/user-attachments/assets/4d7cb5e2-d188-4915-b8d5-0f17bf1dad88)

Adding a meal:
![image](https://github.com/user-attachments/assets/827cc881-5472-461f-94e4-3f86023b58c1)

## Meal Plans

A meal plan lists foods and meals for each day of the week, between a start date and an optional end date. To repeat something every day, put it on all seven days. You can keep several plans active at once, for example one that always applies and another for a few weeks.

Each plan has an **Add to diary** choice (a switch on mobile):

- **I add them** (the default for new plans). The plan's items appear in the matching meal of the Diary, marked **Planned**. They are not part of that day's totals until you tap **Add to diary**, which logs the meal and every food in it. A planned item shows its calories and its protein, carbs, and fat, colored the same way as in the plan, and each meal subtotals them. The same food planned more than once is listed once for each time it is on the plan. A planned item also shows its picture when the food or meal has one (a meal without one shows the first picture of the foods inside it), and **Add all** logs every planned item of a meal in one tap. Planned items stay on past days, so you can still add something you forgot to log. Use **Skip** to drop an item from just that day; it does not come back, even if you delete the entries you added. **Undo** appears after adding or skipping. If **Add all** stops part way, the message says how many were added and which one failed. The Nutrition Summary on the web and the Summary at the top of the mobile Diary show what the day's planned items would add next to each total (for example **+600 kcal planned**), with the calorie total they would make and a fainter section on each progress bar. The Daily Energy Goal ring draws that same amount as a lighter arc, and each meal's calorie line includes its own planned subtotal, with protein, carbs, and fat (for example **0 / 723kcal · +441 planned · P: 34.8g C: 24.5g F: 48.8g**). On the phone, planned foods are grouped under their meal with that meal's calories, macros, and the day's planned total, and the Dashboard ring draws the lighter arc too. These figures are never counted in the totals themselves.
- **Automatically.** The plan writes its entries into your Diary ahead of time, as earlier versions did. Plans you made before this option existed keep working this way.

To fill the week quickly, plan one day, then use **Copy to…** (web) or **Copy to other days…** (mobile) to copy it onto the other days. Days that are still empty are ticked for you, so for a new plan it is one tap; a day that already has items says it will be replaced and stays unticked unless you pick it. **Undo** appears after copying.

To change the order of a meal's items on web, drag them by the grip on the right of each item (or focus the grip, press Space, move with the arrow keys and press Space again). The new order is saved with the plan. Planned items are listed in that order, and **Add all** and automatic plans add them to the Diary in that order. Ordering never gives an entry a time.

On the web, each item in the plan shows its picture when the food or meal has one — the same picture the Diary shows, including a meal that borrows the first picture of the foods inside it. Tap the picture to see it larger. A food's brand appears beside its name.

Switching a plan from automatic to planned keeps today's entries exactly as they are and turns only the days after today into planned items. Changing a plan changes what is shown as planned straight away. Entries you already added from a plan are your own diary entries and are kept when you edit or delete the plan.

### Planning a single food for one day

To plan something without a meal plan (a birthday cake on Saturday, tomorrow's lunch), use the add-food screen as usual and choose **Planned** instead of **Eaten**. On a future day **Planned** is already selected; on today or a past day **Eaten** is. The choice applies only to that food and is never remembered. A planned food needs a saved food, so a result from an online search has to be saved first, and meals cannot be planned this way.

The food appears in that day's meal as a **Planned · one-off** item, next to anything a meal plan puts there. It looks and behaves the same: it shows its calories and macros, counts toward the **planned** figures and not the day's totals, and has **Add to diary**, **Skip** and **Undo**. A one-off item that was not added stays on the day it was planned for; it is never carried forward.

### Changing a planned item

Every planned item has **Edit**. It changes the amount, the serving, the meal, the day and the time the item is planned for (the time is optional; **Clear** removes it). An item moved to another meal or day goes to the end of that meal. A planned time is shown on the item, and **Add to diary** logs the entry at that time; with no planned time, the entry gets the time you added it.

Editing an item that comes from a meal plan changes it for that day only: the plan and its other days stay the same. That day's item becomes a one-off copy with your changes.

### Arranging a meal

A meal's items, logged and planned, share one order, so a planned item can sit between foods you have already logged. Moving an item never changes anyone's time. On the web, drag an item by the grip on its right (or focus the grip, press Space, move with the arrow keys and press Space again); **Undo** appears after each move. On the phone, tap **Reorder** next to the meal's name, move items with the up and down arrows, then tap **Done**. A meal you have never arranged is listed by time, as before, and something logged after you arranged a meal goes to the end. When you add a planned item to the diary, the entry keeps the item's place.

To change several logged times at once on the web, open the meal's **⋯** menu and choose **Set times…**. It lists the meal's logged items with their times; **Space out from the first time** fills the rest at a chosen interval. Changing a time there does not move anything, and **Undo** appears after saving. The same menu holds the meal's copy actions and **Create Meal from Diary**.

### Importing a recipe as a meal

Choose **Import recipe ingredients** in your meals library to turn a Mealie, Tandoor or Norish recipe into a normal editable meal. Review the ingredient-to-food matches and the amounts used for the whole dish. See [Recipe ingredient meals](/features/settings/external-providers#mealie-ingredient-meals) for setup, optional AI suggestions and Mealie nutrition sync.

You can portion an imported meal by servings or by its finished cooked weight. For example, a whole dish containing **2,400 kcal** that weighs **1,800 g** after cooking provides **600 kcal** for a **450 g** portion. Enter the cooked whole-dish weight without the pot during import; enter the grams you actually ate when logging it. Cooking water changes the weight used for portioning, while ingredient nutrition determines the total calories.

Adjust the ingredient amounts or swap a food in the meal editor for your next cooking session. Previously logged diary entries retain their saved nutrition. These local changes do not automatically update the original source recipe.
