<!-- scenes web -->

# What should be a scene

A scene is one distinct look that a person can reach. A route is not a scene: one route often has ten looks. Most missed scenes sit behind a tap, so a page that has one scene is not covered.

The examples use a made-up chat app with two screens, Inbox and Conversation.

In this file: find the candidates, decide yes or no, combine with care, know when you are finished, when time or budget is short, when the code changes.

## Find the candidates

Do these six passes for each screen, in this order. Write down every find before you judge any. One line may cover a group of finds, and a pass that finds nothing is finished. Search every folder the screen imports from, shared packages included: put them all in place of `src`.
<!-- /scenes web -->
<!-- scenes -->

`npx sherlo suggest --facts <file> --all` is a quick start for passes 1 to 3: it prints what the screen's code may open, its switches, compared values, states and controls. It reads names in the code, so it misses some looks and names some that are none: still read the code.
<!-- /scenes -->
<!-- scenes web -->

1. **Screens.** List the routes.

<!-- /scenes web -->
<!-- web -->

Look in the `pages` or `app` folder, and for `<Route` and `createBrowserRouter`.
<!-- /web -->
<!-- scenes -->

Look in the `app` folder of Expo Router, and for `.Screen`, `createStackNavigator` and `linking`.
<!-- /scenes -->
<!-- scenes web -->

Add full-screen steps that have no route, such as onboarding, sign-in steps, a demo, and the page shown while the first result is awaited. For each link the app sends out, such as an invite, a reset or a share link, name what a person sees who opens it signed out, signed in, after it was already used, and when it is not valid.

2. **What opens, switches or selects.** This pass finds the most.

- View settings: read every `useState`, `useReducer` and value in the app's own store. Note the default; every other value is a candidate. To find them by name: `git grep -howE "[a-z][A-Za-z]*(Open|Visible|Shown|Expanded|Selected|Active|Toggle|Mode|Tab|Step|View)" -- src | sort -u`. Names such as `removing` or `tab` are not caught by it, so read the code too.
- Conditional drawing: `git grep -nE "(\?|&&) *(<|\()" -- src`, and every type or map named Variant, Status, State, Kind or Step.
- Controls: `git grep -nE "on[A-Z][A-Za-z]*=\{" -- src`. Follow each handler. If it changes what is drawn, note the result. A control with no handler gets no scene: tell the person.
- Parts that open: `git grep -nE "<[A-Za-z.]*(Modal|Dialog|Drawer|Sheet|Menu|Dropdown|Popover|Panel|Tab|Accordion|Select|Picker)" -- src`.

<!-- /scenes web -->
<!-- scenes -->

- Also `Alert.alert`, `ActionSheet`, long press, swipe actions, links that open a part, and values kept on the device.

<!-- /scenes -->
<!-- web -->

- Also keyboard shortcuts, long press, links that open a part, and values kept in browser storage.

<!-- /web -->
<!-- scenes web -->

- Short-lived messages: search for toast, snackbar, tooltip, popover and banner, and list what each one is called with.
- The frame around the pages, such as the header, the side bar and the account menu: list it once, as a screen of its own. Open each of its menus, and note the pages where a part of it is absent.
- Repeat this pass inside every panel, drawer or dialog you found: what can be picked there, and what appears after the pick.

3. **Data.** For each list, say what it looks like in each of these cases. Answer every one, because the last is the easiest to forget:
   - empty
   - one item
   - many items, and the longest text
   - narrowed by the person, with a search or a filter
   - narrowed by the app without being asked, and which controls around the list change then

   For each status or type: every value. For each limit: reached, and each level on the way that has its own color or message. For each number: zero, also inside a dialog. For each optional field: present and missing. For each picture: what is drawn when there is none or it fails to load. For each small mark, such as a dot, a count or a reminder: shown. For each record: the newest one, and one that is old, closed or replaced.

   Follow the code for a missing value to the end: the app may hide the part, draw something else, or crash. A crash, or a region left blank with no word why, is a bug to tell the person, not a scene.

4. **Who is looking, and when.** Signed out, each role, read-only, each plan, each feature flag that people really have.
   - Make a small table. Each role and each early stage of an account is a row, and each screen and settings page is a column. Each cell where something appears, disappears or is disabled gets a line on the list.
   - A role, and a stage not reached yet, are two causes. Write both down, even when they hide the same button, and compare the rest of the screen before they share a scene.
   - Follow a new person's path in order and write each step: nothing made, first item made and waiting, first result good, first result failed. For a guided tour take the first step, and the last one too when its buttons differ. Middle steps with only other words share the first scene.
5. **What goes wrong.** The page fails to load. For each part that loads on its own, the next page of a list included, name its waiting look and its failed look. A save is refused. A form shows its field errors. Access is denied, also at sign-in when the account is disabled. A link leads to something deleted. Where the code has a table or a switch of error codes, read every row: each page that refuses a person is a candidate. So is each way back from another service, such as a payment or a sign-in provider: accepted, cancelled, refused.

<!-- /scenes web -->
<!-- scenes -->

Also the app's own screen after a refused permission, and its offline look.
<!-- /scenes -->
<!-- scenes web -->

6. **Space and position.** Look for the app's own layout rules: a width at which something moves, hides or turns into a menu button, a header that changes after scrolling, a bar that sticks. Write the widths in order: each band between two of them is a candidate, the middle one too, where some parts fold and others stay. A part that only a narrow screen has, such as the menu behind its button, is one more when it is open.

Then read the shared fake data. Each `null`, `false`, `0`, `[]`, single fixed value, or value left out of a type can hide a look: `comments: []` means that no scene can show a comment. Each one is a candidate too. Extend the data before you write the scene.
<!-- /scenes web -->
<!-- scenes -->

`npx sherlo suggest` lists these fields under `Fake data that is empty in every scene, by field name`.
<!-- /scenes -->
<!-- scenes web -->

## Decide yes or no

Ask in order, and stop at the first no:

1. Can a real person reach it in this app? If the code draws it but nothing leads there yet, it is a to do: tell the person. A part that no screen uses is not a scene. Look one level up too: a parent may replace the whole screen in just this case, such as a first-time page in place of an empty list. A part drawn only outside production, such as a developer button, is not a look a customer sees: leave it out, and say so on the list.
2. Does the layout, the content of a whole region, or the set of things to press differ from every scene on the list? Different words in the same layout are a no. Two exceptions. Another button or way out counts as different: a button that leads somewhere else, not one that only has other words on it. And a message that stops a person, refuses them or costs them money is kept, unless a scene already shows one with the same page, the same picture and the same way out.
3. Does it hold still for a picture?
4. Can you say in one sentence which bug only this picture would show?

**Always:**

- each screen with full, realistic data
- the signed-out look, when the app has one: one scene with `signedOutUser()`
- each panel, side pane, dialog, menu, tab, mode and step that passes the four questions, opened, with real content in it
- every value of a switch that changes how the main content is laid out
- the selected look, when selecting brings new content or buttons
- the empty look of each screen's main list, and of each panel that people fill themselves
- each step of a new person's path that has its own look
- each step and the result of the main job: sent, finished, all done, rejected
- anything that costs money, cannot be undone, is shown only once, or blocks a person
- a load failure, and a form with all its field errors in one picture

**Only when:**

- another role, plan or flag: when it changes what is shown or can be pressed. One scene for each screen it changes, not one for each menu and dialog there.
- long text, many items: when the layout can wrap, cut or scroll. Put them in the full scene when they fit, else in one scene of their own.
- one item: when it changes the layout
- waiting: when a person looks at it for more than a few seconds and it holds still, such as a queue or a running job
- loading: when the page has its own still skeleton. Loading with no look of its own gets no scene: give the reason on the list.
- a toast, a tooltip, a popover: once for each component and each kind it has, such as success and error. That it is brief is no reason to skip it: hold it open with `play`, or stop the clock. The same component with other words is the same scene.
- what only the pointer or the keyboard brings out: when a new part appears, such as the buttons of a row or a skip link. A change of color alone is a no.
- a control that cannot be used: one scene for each component, with the reason showing when the app gives one
- a dialog while its action runs: one scene stands for all dialogs that are built the same way
- paused or stopped: when something plays, records or runs, and the controls change
- after scrolling: when the code changes the layout then
- a small menu: once for each set of entries. Menus with the same entries are one scene.
- dark theme, language, text size, screen size: as a device setting, never as extra scenes. Each setting multiplies every scene. When the code has a layout rule between two sizes you capture, add a size there, or say on the list that nothing shows it.
- a part shared by many screens: open it once, on the plainest screen, and list it there only. Other screens name that line instead of repeating it. Each of its own steps follows these same rules there.
- two routes that draw the same template: one scene, unless a whole region differs

<!-- /scenes web -->
<!-- scenes -->

- the phone's keyboard: when it can cover the field or the button below it, and the capture shows it

<!-- /scenes -->
<!-- scenes web -->

**Never:** a hover or focus that only changes color, a bare spinner, a loading that is only an empty gap, half-done animations, pages of other companies (use a still stand-in when one is embedded in your own panel), permission and share dialogs of the system, debug screens, every mix of filters, and whether a tap saves (that is a job for a behavior test). An alert that the app itself opens is a dialog, not a system dialog.

## Combine with care

- Start from one full scene. Each other scene changes one thing. Name it by that thing: `CommentsOpen`, not `Full2`.
- Never multiply. 4 panels and 5 statuses are about 9 scenes, not 20.
- Put looks that do not hide each other in one picture: one Inbox with an unread, a muted, a failed and a very long row. First check in the code that they can all be true at the same time.
- Same layout, other words: one scene stands for the group, also when a type has ten values. Write the others beside it on the list. Create and rename forms are one group. Plain confirm dialogs are one group, but each one that destroys something or costs money has its own scene.
- Each different reason a person is stopped keeps its own line on the list. Lines share one scene only when the page, the picture and the way out are the same.
- Two differences deserve one scene only when one changes the other (a read-only guest with the message menu open), or when together they leave too little space for the main content and the code has a rule for that.
- A closed page does not cover what it opens. In a scene for an opened part, `ready` names something inside that part. An open menu or sheet needs no difference in `given`: the taps in `play` make it. Put a `{ ready }` step for the screen behind it before the tap, so the tap does not come too early.
- Before you fake a failed request, read how the app decides that it failed. An app that does not check the status takes a 500 for an answer: give it a body it cannot use instead.
- When a failure draws nothing of its own, let `ready` name a part that is still drawn, and put the test id of the missing part in `gone`. Tell the person that the app shows no error there.
- Reach a look by its data, link or stored value when the app reads one; otherwise by `play`, as a person would.

<!-- /scenes web -->
<!-- scenes -->

- A look that exists on one platform only: say so on the list.

<!-- /scenes -->
<!-- web -->

- A look that exists at one size only: say so on the list. Each scene is drawn at every size, and a tap fails at a size where the control is not shown. If nothing else opens the look, list it as blocked, which is not covered, and tell the person.

<!-- /web -->
<!-- scenes web -->

Last step before you write scenes: open the code each line comes from and check that it really draws that look. Then compare each line with its nearest neighbour. If the same dialog or field only holds another name or value, keep one scene and name the others on its line. If a small mark can be shown inside a full scene you already have, put it there.

## Know when you are finished

Keep the list in `.sherlo/scenes/coverage.md`, one line for each candidate or group. When you were asked for a part of the app, list only the screens you were asked for, and every scene you wrote. Show it to the person before you write many scenes, and again at the end.

```md
| Screen       | Look                  | Comes from      | Scene, or why not               |
| ------------ | --------------------- | --------------- | ------------------------------- |
| Conversation | Details panel open    | `isDetailsOpen` | conversation--details-open      |
| Conversation | Delete message dialog | `onDelete`      | conversation--delete-message    |
| Conversation | Typing dots           | `isTyping`      | no: moves                       |
| Inbox        | Muted by an admin     | `mutedBy`       | to do: shared data has no admin |
```

You are finished when every control, view setting, status value, role, first step, failure and layout rule from the six passes is on the list, and every line has a captured scene or a reason. "Hard to reach" is a to do, not a reason. Scenes that existed before belong on the list too. Tell the person the number of scenes, what you left out and why, and what is still to do or blocked. If you wrote only one scene, still list the looks of that screen and offer the next three.
<!-- /scenes web -->
<!-- scenes -->

`npx sherlo suggest` checks the list, under `To fix in .sherlo/scenes/coverage.md`: an id with no scene, an empty last column, and a scene that is not on the list.
<!-- /scenes -->
<!-- scenes web -->

## When time or budget is short

Go across all screens before you go deep in one: (1) each screen with full data, and the signed-out look, (2) the main job: what opens, the decision, the result, (3) money, no undo, shown once, blocked, (4) the other panels, dialogs, tabs and modes, (5) empty, a new person's path, failures, roles, (6) long data and the rest. Whatever you did not reach stays on the list as a to do.

Rough counts: a message page 1 or 2, a list or a form 3 to 6, settings 4 to 8, the main working screen 10 to 40. These are a check, not a limit. Far below: do pass 2 once more, and stop if it finds nothing new. Far above: look for repeated layouts.

## When the code changes

Read the diff and the list together.

- A new control, view setting, status value, role or failure: new lines, judged the same way.
- A new field in the shared data: give it a real value in one scene, not only an empty default.
- A look that changed: keep its scene, capture it again, and fix its data or steps if they no longer match.
- A look that is gone: tell the person which scene has no purpose now, and remove it when they agree.
- A visual bug that was fixed: name the scene that would have shown it. If there is none, add it.
- Only style or code structure changed: no new scene.

<!-- /scenes web -->
