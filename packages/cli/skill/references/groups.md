<!-- scenes web -->

# Where a scene goes

The folders are the list the reviewer sees: Group / Screen / Part / Scene. Screen and Scene always exist; add the others only when a rule below says so, because each level is one more click for the reviewer.

- **Group**: a code area with two or more screens, such as `Billing`. A small app has none. Only a very large app gets one more level inside a group.
- **Screen**: one route or page. The app's main tabs are screens. Something that opens over several screens is a screen of its own.
- **Part**: a menu, sheet, dialog, picker or side panel with the screen still visible behind it, a tab inside the page, or one step of a page. Make a part when it has several scenes of its own; one scene of it stays with the screen. One part level only.
- **Scene**: the state alone, in one to four words: `Empty`, `LoadFailed`. Empty, loading and error are scenes, not parts.

Do not group by user journey, and do not put numbers in names to force an order: both stop being true when the app changes.

## What exists wins

Look for the screen in the scene files first, then read the `Groups` comment at the top of `app.mocks.ts`. If there are groups, or the comment says none, follow that and do not ask again. A new screen goes into the group that fits; if none fits, leave it at the top and say so.

## Propose groups once

Do this when there are none yet and you cover five screens or more. For fewer, do not ask about groups. With nobody to ask, make no groups and say so in your closing message: moving files into groups later keeps their pictures.

1. Read the folders of the route files. With no file router, read the folders of the screens' own source files. Skip words that say nothing about the product: `src`, `app`, `pages`, `screens`, `features`, `components`, `auth`, `tabs`, `shared`. Do not choose by menus, buttons or URLs: they change more often than the code's own areas.
2. Keep a folder only when it holds two or more screens, and about 10 groups at most. Welcome, login, sign-up and password reset may form `SigningIn`. A screen that would be alone stays at the top.
3. Show the person each group with its screens, or say that the app needs none. Wait for a yes or for changes.
4. Make the folders, and write what was agreed at the top of `app.mocks.ts`, so that the next session keeps it:

```ts
// Groups, agreed 2026-01-15:
// Billing: plan, invoices, cards
// Teams: members, invites
```

With no groups: `// Groups: none, small app (agreed 2026-01-15)`. If the comment and the folders disagree, the folders win: correct the comment.

## Names

Names are PascalCase, start with a letter (`TwoFactor`, not `2fa`) and come from the code, not from labels on the screen. A part's folder is named without its screen: `Inbox/Filters/`, not `Inbox/InboxFilters/`. Sherlo refuses the second, so that one `include` or `exclude` pattern in `sherlo.config.json` matches both the name the reviewer sees and the file's path.

A scenes file is named like its folder, or like its last folders joined. Use the joined name for a part, because a scene id holds no folder, and two screens may both have `Filters`:

- `Billing/Plan/Plan.scenes.ts`: shown as `Billing/Plan`, ids start with `plan--`
- `Inbox/Filters/InboxFilters.scenes.ts`: shown as `Inbox/Filters`, ids start with `inboxfilters--`

A part may import the mocks of its screen, in the folder above. It may not import those of another part: put what both need in `data/` or in the screen's mocks.

## Moving is safe, renaming is not

Moving a file to another folder keeps its approved pictures and comments, as long as the file keeps its name: correct its relative imports. Renaming the file or a scene gives a new id and loses them, so do it only when the person agrees. When two scenes get one id, rename the newer file.
<!-- /scenes web -->
<!-- scenes -->

On a phone, `include` and `exclude` in `sherlo.config.json` match the shown name (`Inbox/Filters - Full`), which changes with the folder. After a move, correct the patterns.
<!-- /scenes -->
