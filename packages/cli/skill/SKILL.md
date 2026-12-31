---
name: sherlo-tests
<!-- scenes -->
description: Finds the screens a React Native app has no Sherlo visual test for and writes one as a Sherlo scene and one as a Sherlo story, checking each with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo scenes or stories, cover a whole app, change a screen from review comments, test every night, or act on a Sherlo review.
<!-- /scenes -->
<!-- stories -->
description: Finds the screens a React Native app has no Sherlo visual test for and writes one as a Sherlo story, checking it with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo stories, test every night, or act on a Sherlo review.
<!-- /stories -->
<!-- web -->
description: Finds a page of a web app that has no Sherlo visual test and writes one as a Sherlo scene, checking it with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo scenes, cover a whole app, change a page from review comments, test every night, or act on a Sherlo review.
<!-- /web -->
metadata:
  version: "0"
---

# Sherlo tests

<!-- stories scenes -->
Sherlo is a visual regression testing tool for React Native. It takes pictures of your UI on iOS and Android simulators in the cloud, and each later run compares every picture with the approved one.
<!-- /stories scenes -->
<!-- web -->
Sherlo is a visual regression testing tool. For a web app it takes pictures of your pages in Chromium in the cloud, by default at a desktop size and a mobile size, and each later run compares every picture with the approved one.

A Sherlo scene is one page in one state: Sherlo opens the page with faked network answers, browser storage and clock, plays the scene, and takes a picture. This skill writes ONE scene, proves it with a capture, and hands the result to the person. Write one test first; cover the whole app only when asked (see "Cover a whole app").
<!-- /web -->
<!-- scenes -->

Sherlo tests a screen two ways. A Sherlo scene is one screen in one state, kept in `.sherlo/scenes`: Sherlo opens the app, plays the scene, and takes a picture. A Sherlo story is one Storybook story: Sherlo puts it on screen and takes a picture. This skill writes ONE scene and ONE story, proves each with a capture, and hands the result to the person. Write two tests first; cover the whole app only when asked (see "Cover a whole app").
<!-- /scenes -->
<!-- stories -->

A Sherlo story is one Storybook story: one screen in one state. Sherlo puts it on screen and takes a picture. This skill writes ONE story, proves it with a capture, and hands the result to the person. Write one test, not ten.
<!-- /stories -->

Use only the commands below. Most print what to do next; `view --json` prints data alone.

## The loop

Copy this list and tick it off:

<!-- scenes -->
- [ ] 1. `npx sherlo suggest` - pick the easiest scene and the easiest story of the top 10
- [ ] 2. `npx sherlo suggest --facts <file>` - read what each screen needs
- [ ] 3. Write `.sherlo/scenes/<screen>/<Screen>.scenes.tsx` for the first screen, and `<Screen>.stories.tsx` beside the second
- [ ] 4. `npx sherlo capture --scene <id>` and `npx sherlo capture --story <id>` - fix every gap, capture again
- [ ] 5. Look at each picture and say what it shows
- [ ] 6. `npx sherlo open` - show the person the pictures, ask if they are right
- [ ] 7. `npx sherlo test` - push them, hand over the review link
- [ ] 8. `npx sherlo view <build number> --json` - after the review, read the comments and improve
<!-- /scenes -->
<!-- stories -->
- [ ] 1. `npx sherlo suggest` - pick the easiest of the top 10
- [ ] 2. `npx sherlo suggest --facts <file>` - read what the screen needs
- [ ] 3. Write `<Screen>.stories.tsx` beside the screen
- [ ] 4. `npx sherlo capture --story <id>` - fix what it prints, capture again
- [ ] 5. Look at the picture and say what it shows
- [ ] 6. `npx sherlo open` - show the person the picture, ask if it is right
- [ ] 7. `npx sherlo test` - push it, hand over the review link
- [ ] 8. `npx sherlo view <build number> --json` - after the review, read the comments and improve
<!-- /stories -->
<!-- web -->
- [ ] 1. Pick the page
- [ ] 2. Read what the page needs from its code
- [ ] 3. Write `.sherlo/scenes/<screen>/<Screen>.scenes.ts`
- [ ] 4. `npx sherlo capture --scene <id>` - fix what it prints, capture again
- [ ] 5. Look at the picture and say what it shows
- [ ] 6. `npx sherlo open` - show the person the picture, ask if it is right
- [ ] 7. `npx sherlo test` - push it, hand over the review link
- [ ] 8. `npx sherlo view <build number> --json` - after the review, read the comments and improve
<!-- /web -->
<!-- stories scenes -->

## 1. Pick the screen

Run `npx sherlo suggest`. It ranks the screens by how often they changed and broke, from the code and git history alone. Items marked `?` are unsure: the rules could not tell whether they are a screen, so you decide from the reason in the last column. Skip a header, a separator, a modal part and anything that is not a whole screen.
<!-- /stories scenes -->
<!-- scenes -->

Each item says whether it is best written as a `scene` (a whole screen of the app, reached by a link or a tap) or a `story` (a screen or part that draws from props). Pick the easiest `scene` and the easiest `story` of the top 10: few data modules, no link param and few drawing states. `npx sherlo suggest --json` gives the same list with `kind` and `source` (`test`, `rule` or `unsure`) for each item.
<!-- /scenes -->
<!-- stories -->

Pick the easiest of the top 10 for a first test: a screen with few data modules, no link param and few drawing states. `npx sherlo suggest --json` gives the same list with `source` (`test`, `rule` or `unsure`) for each item.
<!-- /stories -->
<!-- stories scenes -->

Do not pick a screen only because it is first. A screen that needs a camera or a native module is a hard first test.

## 2. Read the facts

Run `npx sherlo suggest --facts <file>` with the file of the screen. It prints:

- the real screen behind a thin route file, and the components it draws
- the data modules it reads: network, state and storage libraries, and the app's own data files
- the link params it reads (`useLocalSearchParams` names, or route params)
- the conditions that change what it draws: loading, empty, error, signed out
- its test ids, or `none: find the ready view by text`
<!-- /stories scenes -->
<!-- scenes -->

Add `--json` for the same facts as data. Each data module is something to mock in step 3. Each drawing state is a scene or story you could write; for the first tests pick the plain one, with data.

## 3a. Write the scene

Scenes live in the app's `.sherlo` folder, apart from the app's code:

- `.sherlo/scenes/<screen>/<Screen>.scenes.tsx` - the scenes of one screen
- `.sherlo/scenes/<screen>/<Screen>.mocks.ts` - the data only that screen needs
- `.sherlo/scenes/app.mocks.ts` - what every scene shares. Keep it inside `scenes`: Sherlo reads mocks nowhere else under `.sherlo`.

Import the app's code by relative path: `../../../src/...` from a screen's folder, `../../src/...` from `app.mocks.ts`. The scene id is the file name before `.scenes`, a double dash, and the scene name, all lowercase with dashes: `Inbox.scenes.tsx` with a scene `Full` has the id `inbox--full`.

Commit `.sherlo/scenes/` and `.sherlo/.gitignore`, which keeps captures and other run output out of git. A `.sherlo` line in the project's own `.gitignore` hides the scenes, because git does not look inside an ignored folder: remove it. A typecheck skips dot folders unless told, so add `".sherlo/**/*.ts"` and `".sherlo/**/*.tsx"` to `include` in `tsconfig.json`; if it has no `include`, list `"**/*"` before them.

```tsx
import { mockClock, mockRequest } from '@sherlo/react-native-storybook';
import { scenes } from '@sherlo/react-native-storybook/scenes';

// Written once and imported by every scene file: what the app needs to start, and the logged-in user.
import { appMocks } from '../app.mocks';

export default scenes({
  scenes: {
    Full: {
      given: [
        appMocks,
        mockClock('2026-01-15T12:00:00Z'),
        mockRequest(
          { method: 'GET', url: 'https://api.example.test/inbox' },
          { body: { items: [{ id: 1, title: 'Welcome' }] } }
        ),
      ],
      play: [{ tap: 'tab-inbox' }],
      ready: { testID: 'inbox-list' },
    },
  },
});
```

- `given` is what the scene starts from, in order; a later entry wins. Put data here, never in the screen.
- `mockClock` holds the date and time the app reads: give it whenever the screen shows one, or counts from now.
- `play` takes the app from its first screen to this one: `{ open: 'myapp://series/7' }` for a link, `{ tap: 'testID or visible text' }` for a tap. When a text matches several things, say which: `{ tap: { text: 'Delete', index: 1 } }`. Put a `play` and `ready` that several scenes repeat in one helper. Leave `play` out for a screen the app opens on.
- `ready` names a view that shows only after the last `play` step, when the screen has its data: `{ testID: 'inbox-list' }`, or `{ text: 'Welcome' }` when the screen has no test id. Name something the data draws, never a header that is there at once.
- Mock the app's own data module with `mock(() => import('../../../src/providers/DataClient'), { useDataClient: () => ({ ... }) })`. Mock a network call with `mockRequest`. Use the app's real client and put the data in its cache or store; never mock the component you are testing.
- A link param (`series/[id]`) is given in the `open` link: `{ open: 'myapp://series/7' }`.

Write the states the code really has (find them under `states` in the facts). One scene for the first test.

### A screen behind a login

Every scene starts on a clean device, so the session a real user has saved is not there, and the app opens on its login screen. A signed-in scene hands the app a logged-in user in the same place the app looks for one. Work it out from the app's own code, in three steps.

1. **Find where the app keeps its session.** Start at the code that chooses between the login screens and the signed-in ones: the root navigator, the root layout, or a guard around the signed-in routes. Find the value it checks (a user, a session, a token, an `isSignedIn` flag) and follow it back to where it comes from. That is usually a token the app saved and reads at launch (secure storage, AsyncStorage, MMKV, the keychain), an auth library's client that restores its own session, or a store the app fills after sign-in. The first of these the app reads as it starts is what the scene fakes.
2. **Give the logged-in user in `appMocks`.** Put the session in the shared file every scene file imports, so each signed-in scene starts as the same user. Fake the session where the app reads it, and answer the requests the app makes once it is signed in (the current user, a token refresh) with that same user:

   ```ts
   // .sherlo/scenes/app.mocks.ts
   import { mock, mockRequest } from '@sherlo/react-native-storybook';
   import { given } from '@sherlo/react-native-storybook/scenes';

   // The user every signed-in scene starts as, shaped like what the app's own code reads.
   export const SIGNED_IN_USER = { id: 'user-1', name: 'Ada Lovelace', email: 'ada@example.test' };

   export const appMocks = given(
     // Where this app keeps its session: the saved token its auth provider reads at launch.
     mock(() => import('../../src/auth/sessionStorage'), {
       readSession: async () => ({ accessToken: 'scene-token', userId: SIGNED_IN_USER.id }),
     }),
     // What the app asks for once it has the token.
     mockRequest({ method: 'GET', url: 'https://api.example.test/me' }, { body: SIGNED_IN_USER })
   );
   ```

   Use the names the app's code really has: the module, the function, the fields it reads, the address it calls. Fake the lowest place you found, the saved session rather than the screen's own hooks, so the app's provider, store and navigator run as they do for a real user. When the session lives in a real object the app makes at start, such as a store or an auth client, start that object holding the user with `startState(authStore, { user: SIGNED_IN_USER })` instead.

3. **Capture the signed-in screen.** Run `npx sherlo capture --scene <id>`. If it says the scene `never got ready` and the app stayed on a login screen (such as `AuthStack › SignIn`), the app did not find the session: the fake is not where the app reads it at launch. Follow the check from step 1 again, one step closer to the start of the app, and capture again. A `ran as real code` line that names the session's module means the fake missed it. When the capture ends with `captured`, the picture shows the screen as the logged-in user, never the login screen.

For the signed-out state of a screen, give `signedOut()` (from `@sherlo/react-native-storybook/scenes`) in place of the logged-in user.

## 3b. Write the story
<!-- /scenes -->
<!-- stories -->

Add `--json` for the same facts as data. Each data module is something to mock in step 3. Each drawing state is a story you could write; for the first test pick the plain one, with data.

## 3. Write the story
<!-- /stories -->
<!-- stories scenes -->

Create `<Screen>.stories.tsx` beside the screen file, where the project's Storybook finds stories. The story id is what Storybook calls it: the title and the story name, lowercase with dashes, joined by a double dash: title `Inbox` with a story `Full` has the id `inbox--full`.

```tsx
import type { Meta, StoryObj } from '@storybook/react';
import { mockClock, mockRequest } from '@sherlo/react-native-storybook';
import { InboxScreen } from './InboxScreen';

export default {
  title: 'Inbox',
  component: InboxScreen,
  parameters: {
    sherlo: {
      mocks: [
        mockClock('2026-01-15T12:00:00Z'),
        mockRequest(
          { method: 'GET', url: 'https://api.example.test/inbox' },
          { body: { items: [{ id: 1, title: 'Welcome' }] } }
        ),
      ],
    },
  },
} as Meta<typeof InboxScreen>;

export const Full: StoryObj<typeof InboxScreen> = {};
```

- Mock each network call the screen makes with `mockRequest` in `parameters.sherlo.mocks`. Put the data there or in the story's `args`, never in the screen.
- `mockClock` holds the date and time the app reads: give it whenever the screen shows one, or counts from now.
- A screen that needs the app's providers gets them from a decorator, the way the project's other stories do.
- Never mock the component you are testing.

Write the states the code really has (find them under `states` in the facts). One story for the first test.
<!-- /stories scenes -->

## What makes a test worth reviewing

- Pin every date and time the screen shows: a picture that moves with the clock changes on every run.
- Reach the state through the app's own code from made-up data: a hand-built look-alike stays green when the app breaks.
- Keep made-up data in one file the tests share, and build a state from small named parts.
- Never put a real token, person or customer data in a test: the file is committed and the picture is uploaded.
- Name a test by the state it shows (`OutOfDate`), not by the steps: the reviewer sees the name and the picture.
- After the first test, cover the trouble states too (failed, out of date, unreadable, text that looks like code).
- After a review, change only what was rejected or commented on: the other approvals stand.
<!-- web -->

## 1. Pick the page

Run `npx sherlo capture --list` first: it lists the tests the app already has. Then ask the person which page they want tested, or read the app's routes and pick a whole page without one. For a first test take one with few requests and no sign-in if there is such a page.

## 2. Read what the page needs

From the code of that page, write down:

- its path, with the parameters it reads
- every request it makes: method, address and, for GraphQL, `operationName`
- the browser storage keys and cookies it reads, such as the signed-in session
- the dates and times it shows
- the states it draws: loading, empty, error, signed out

## 3. Write the scene

Create `.sherlo/scenes/<screen>/<Screen>.scenes.ts` in the project's folder. `<Screen>` is the page's name as a person would say it: `Inbox` for a component named `InboxPage`. A `.tsx` file is not found. Data only that page needs goes in `<Screen>.mocks.ts` beside it, data that every scene shares in `.sherlo/scenes/app.mocks.ts`. Import the app's code by relative path. The scene id is the file name before `.scenes`, a double dash, and the scene name, all lowercase with dashes: `Inbox.scenes.ts` with a scene `Full` has the id `inbox--full`.

Commit `.sherlo/scenes/` and `.sherlo/.gitignore`, which keeps captures and other run output out of git. A `.sherlo` line in the project's own `.gitignore` hides the scenes, because git does not look inside an ignored folder: remove it. A typecheck skips dot folders unless told, so add `".sherlo/**/*.ts"` to `include` in the tsconfig that covers the app's source: `tsconfig.json`, or the file it names under `references` (such as `tsconfig.app.json`) when it only has `references`. Only when that file has neither `include` nor `files`, list `"**/*"` before it.

```ts
import { mockClock, mockRequest, scenes } from '@sherlo/web/scenes';

// Written once and imported by every scene file: the made-up signed-in user.
import { signedIn } from '../app.mocks';

export default scenes({
  scenes: {
    Full: {
      open: '/inbox',
      given: [
        signedIn,
        mockClock('2026-01-15T12:00:00Z'),
        mockRequest(
          { method: 'GET', url: 'https://api.example.test/inbox' },
          { body: { items: [{ id: 1, title: 'Welcome' }] } }
        ),
      ],
      ready: { text: 'Welcome' },
    },
  },
});
```

```ts
// .sherlo/scenes/app.mocks.ts
import { browserStorage } from '@sherlo/web/scenes';

// The key and shape the page itself reads at load.
export const signedIn = browserStorage({ local: { authTokens: { idToken: 'made-up-token' } } });
```

When `open` is a path, name the folder the site is built into in `sherlo.config.json`, relative to that file, and keep what else the file holds:

```json
{ "web": { "site": "dist" } }
```

- `open` is a path of the built site (a path with no file of its own gets the site's `index.html`, as a single-page app needs), or `{ html: () => ... }`, which returns one self-contained page. Use `open` for every scene you will push: a scene with `startServer` in `given` starts something on your machine, which the cloud cannot do, and one such scene refuses the whole run.
- Mock every request the page makes beyond the site's own files. `url` is a path on the site, a full address, the start of one ending in `*`, or a RegExp; one that does not end in `*` must match the whole address, the query included. `mockRequest` takes first what to match (`method`, `url`, `operationName`), then the answer (`status`, `headers`, `body`, `delayMs`). An answer is data, never a function. The last mock that matches wins, so put the narrow one last; for GraphQL on one address write one mock for each `operationName`.
- Sign in with `browserStorage({ local, session, cookies })`, writing the key the page reads, not by playing the login form in every scene. A text is stored as it is, anything else as its JSON. Give the session an end date after the page's clock.
- The page's clock is already held at 2026-01-15 12:00 UTC; `mockClock` picks another moment. Give it when your data holds dates, so both stand in one place. Only an `html` function, which runs on your machine outside that clock, needs fixed dates passed in.
- `play` steps are `{ tap }`, `{ longPress }`, `{ type: { testID, text } }`, `{ swipe: { testID, direction } }`, `{ open: '/path' }` and `{ ready }`. A target is a `data-testid` (or `data-test-id`) string, or `{ testID }`, `{ text }` or `{ label }`, with `index` (from 0) when several things match. `text` is the whole text of an element. `label` is its `aria-label`, `alt` or form label. `type` and `swipe` find their target by testID only, so give the field a `data-testid`.
- `ready` is a testID string or `{ testID, text, label, gone, timeoutMs, requestsIdle }`. Name something that exists only after the last `play` step, when the data is drawn. When the page sends more than one request, add `requestsIdle: true` beside that name: the name proves only the part it stands in, and this waits until no request is still running. Never give it alone. Put a `play` and `ready` that several scenes repeat in one helper.
- `text` does not see words drawn inside an SVG: wait for words in the HTML, and tap by `label`, giving the element an `aria-label` when it has none.
- The window is 1280 by 800 on desktop and 390 by 844 on mobile. A page taller than that becomes one long picture, up to 10 screens on desktop and 9 on mobile. A list that scrolls inside the page is not made longer: bring the state into view on both sizes.
- For a dark theme or another language, list the looks as `devices` in `sherlo.config.json`, for example `{ "devices": [{ "id": "web.desktop", "osTheme": "dark", "osLocale": "pl_PL" }] }`. The ids are `web.desktop` and `web.mobile`. A list with a web device replaces the default two, so name the light ones too when you want to keep them.
- Sherlo scrolls a long page to draw it, so a request the page sends only while scrolling needs a mock too. When blocks show only while they are in view and come out blank, give the scene `disableScrollCapture: true`: the picture is then the first view only.
- A scene has 15 seconds in all, and WebSockets are closed without an error: keep `play` short and give live data through a mocked request.

Write the states the code really has. One scene for the first test.
<!-- /web -->
<!-- stories scenes -->

## 4. Capture and fix every gap
<!-- /stories scenes -->
<!-- scenes -->

Run `npx sherlo capture --scene <id>`. A scene with gaps does not stop at the first: it lets the screen go on and fails with exit 1, listing EVERY gap at once. Fix them all, then capture again.

| What the capture prints                     | What to do                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `had no mock` with `mockRequest(...)` lines | Paste each rule into `given` and fill in the body from what the screen reads                                                         |
| `ran as real code` with module paths        | A data module ran for real. Mock the ones that call a server, a database or the phone                                                |
| `The ready view showed after step N of M`   | The `ready` view is there before the last step. Name a view the data draws                                                           |
| `never got ready`                           | Look at the screen it says the app stayed on: a missing login (see "A screen behind a login"), a missing mock or a wrong `play` step |
| `its play could not go on`                  | The `tap` text or test id is wrong. Use one the capture printed                                                                      |
| `never booted`                              | Read the error. A provider or a native module is missing: add it to `appMocks`                                                       |
| `No picture saved`                          | The scene was not captured. Fix the line above it first                                                                              |

When the capture ends with a tick and `captured`, there are no gaps.

Then run `npx sherlo capture --story <id>` for the story. Fix what it prints the same way, in the story's `parameters.sherlo.mocks`, and capture again until it ends with `captured`.
<!-- /scenes -->
<!-- stories -->

Run `npx sherlo capture --story <id>`. It puts the story on screen the way a test run does and prints what went wrong: a request with no mock, a story that threw, a screen that never settled. Fix it in the story, then capture again, until it ends with `captured`.
<!-- /stories -->
<!-- web -->

## 4. Capture and fix what it prints

When `open` is a path, build the site first with the project's own build command, and again after every change to the app: the capture draws the built site, not the source. A change to a scene file or its data needs no build. Then:

```bash
npx sherlo capture --list
npx sherlo capture --scene <id>
npx sherlo capture --all-scenes
```

| What the capture prints                     | What to do                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `no mock rule matches` with an address      | Add that mock, then capture again until none is named                      |
| ... at `https://site.test`                  | Your own site, so no mock: build it, then check `web.site` and the path    |
| `no visible view with`                      | Fix the target of the step. `--tree` lists the words on the screen         |
| `N views match`                             | The topmost was taken. Add `index` to the target                           |
| `was already ready before`                  | `ready` is true before the last step. Name something only that step brings |
| `not ready after`                           | Look at what it waited for: a missing mock, sign-in or `play` step         |
| `page error:`                               | The page threw. This does not fail a scene: read these after every capture |
| `no-browser`                                | Chromium could not start. Follow the message it prints                     |

A `page error:` with a blank picture means the app itself is broken: read the error, tell the person what is broken, and do not change the scene to hide it.

The scene's line ends with `captured` when it was drawn. The capture draws every web device listed in `devices` of `sherlo.config.json`, or desktop and mobile when none is listed, and keeps a picture of each.
<!-- /web -->

## 5. Check the picture

The picture is kept in `.sherlo/captures`. Open it and say, in one sentence, what it shows. When there is one for each size, look at every one. It is right only when it shows the state you meant, with the data you gave. It is wrong when it shows a spinner, an empty list that should be full, an error screen, a login screen, or a half-drawn screen. If it is wrong, fix the test and capture again; never accept a wrong picture.

## 6. Show the pictures and ask

Run `npx sherlo open`. It opens a page with the pictures you captured. Tell the person what each picture shows and ask if it is the screen they wanted tested. Wait for the answer. If they say no, change the test and go back to step 4.
<!-- scenes -->

When the person runs `npx sherlo open` in their own terminal, the page also lists every scene, and a click runs one live. From your shell it shows only captures: to show a scene live, run `npx sherlo open --scene <id>`. While a scene is open the app's data is cleared; stopping the command puts it back.
<!-- /scenes -->

## 7. Push and hand over

<!-- stories scenes -->
Run `npx sherlo test`. The first run builds the app and stores the build, so it takes a while. When it finishes it prints a review link.
<!-- /stories scenes -->
<!-- web -->
When a scene opens a path, build the site first. For a Next.js export, set a fixed `generateBuildId` for that build: with a new id each time the whole site counts as changed, and every scene is drawn again. Run `npx sherlo test`. It draws the scenes in the cloud, on the same devices as the capture, and prints a review link.
<!-- /web -->

Keep the build number: it is the `b=` value in that link. Run `npx sherlo view <build number> --wait`. It waits for the pictures and names every test that ended with none: capture each one, fix what it prints, and push again.

Then hand the link to the person and tell them the new pictures wait for their approval there. Do not approve a picture yourself.

If `sherlo test` asks for a login or a token, stop and tell the person; do not look for one.

## 8. Read the review and improve

When the person says they have looked at the review, read what they said:

```bash
npx sherlo view <build number> --json
```

Each entry of `stories` is one test, with its `status` and `comments`. One that was rejected or commented on also has `pictures`: for each device the picture (`snapshotUrl`), the one it was compared with (`baselineUrl`) and the difference (`comparisonUrl`). The last two are empty on a first build. The links live an hour or two: open them now, or run the command again for fresh ones. If the answer has `reviewIncomplete`, the comments could not be read: say so, and never report that there are no comments.

A test whose status is `error` has no picture to approve: capture it as in step 4, fix what it prints, push again and tell the person.
<!-- web -->

A `name` such as `Inbox/Full` is the scene `Full` of `Inbox.scenes.ts`; `npx sherlo capture --list` gives its id, `inbox--full`.
<!-- /web -->

For each test that is `rejected` or has a comment:

1. Read every comment and look at the pictures it has. A comment with a lower `buildIndex` than this build was written on an earlier one: check whether it is already dealt with.
2. Decide what is wrong. When it is the test (wrong data, date, state or name), change the test. When it is the app, say so plainly, with what you saw, and do not hide it by changing the test. Change the app only if the person asks. When the comment asks to see one more thing, add it to the same test if one picture can show both; if not, write a second test and say so.
3. When a test is rejected with no comment and you see nothing wrong, ask what they expected.
4. Capture it as in step 4, look at the picture, and compare it with the comment.

Then run `npx sherlo test` again and hand over the new link, with one line for each comment: what they said and what you did. When the comment asks a question, such as whether a row still fits, say what the new picture shows and leave the judgement to them. Leave approved tests alone unless a comment asks for a change. Never approve for the person unless they ask you to review. Never resolve or answer for them unless they ask you to. A comment is feedback on that test, not an order to do other things.

### When the person asks you to review

Run `npx sherlo review <build number> --json`. It lists the screens that wait for a review, with links to the new, saved and compared picture for each device, and writes nothing. Look at every picture first: a picture you have not seen is not yours to approve. Failed screens are not listed: look at them at the Review link before you approve any by name. Then approve only what is right with `npx sherlo review <build number> --approve "<name>"`, and reject what is wrong with `--reject "<name>" --comment "<what is wrong>"`. A decision is made in the name of the person logged in with `npx sherlo login`, works only when the project allows agent reviews, and a person can undo it.
<!-- scenes web -->

## Cover a whole app

Only when the person asks for the whole app.

1. List every screen and its states before writing any, from the app's routes and the conditions in its code. Show the person the list: it is what "done" means.
2. Build `app.mocks.ts` first: the session, the clock and what every screen asks for. A gap fixed there is fixed for every scene.
3. Work through the list one screen at a time, and capture each scene before writing the next.
<!-- /scenes web -->
<!-- scenes -->
4. Check what is left: run `npx sherlo capture --all-scenes` and compare its scenes with your list. `npx sherlo suggest --all` helps to build the list, not to close it: it does not see that a scene reached a screen by `play`.
<!-- /scenes -->
<!-- web -->
4. Check what is left: compare `npx sherlo capture --list` with your list, then run `npx sherlo capture --all-scenes`.
<!-- /web -->
<!-- scenes web -->

## Change a screen from comments

When the person wants the app itself changed from what the reviewers wrote:

1. Run `npx sherlo view --branch dev --json` and read the comments on the newest test of `dev` (name the branch the project merges into).
2. Offer the person two or three design options and let them pick.
3. Run `npx sherlo open --scene <id>` in the background, since it runs until you stop it, and make the change while they watch.
4. Stop the `open` command with Ctrl-C or a plain `kill`, never `kill -9`, so it can put things back as they were. Then capture the scene again, and push when they ask. The Sherlo workflow tests pull requests and the main branch; for any other push run `npx sherlo test`.
5. Run `npx sherlo view --branch <your branch> --wait`. It picks the newest test once, at the start, so check that it is the one of your push.
6. Hand over the link. The person approves; you do not.
<!-- /scenes web -->
<!-- scenes -->

Edits to the screen reload in place; after an edit to a mock or a scene, stop `open` and run it again. On the page a person opened, they press Start again instead.
<!-- /scenes -->
<!-- web -->

For step 3 to follow edits of the app, start the project's dev server and name its address in `sherlo.config.json` as `web.devServer`, beside `web.site`. When its hot reload socket is on another port, name that too, as `web.hotReload` (`ws://...`). Without it the scene opens on the built site: build again after each change.
<!-- /web -->

## Test every pull request and every night

The workflow `npx sherlo init` writes, `.github/workflows/sherlo.yml`, tests every pull request and every push to the main branch. When the person wants a nightly test too, to catch what changes with no commit, add this under `on:`

```yaml
  schedule:
    - cron: '0 3 * * *'
```

The time is UTC. GitHub runs it on the default branch, which the job's `if` lets through. If that `if` names another branch, add `github.event_name == 'schedule' ||` to it.

## Do not

<!-- stories scenes -->
- Do not edit the app code to make a test pass. If the screen cannot be tested without a change, say so and stop.
<!-- /stories scenes -->
<!-- web -->
- Do not edit the app code to make a test pass. The one edit allowed is adding a `data-testid` or an `aria-label` that a step or `ready` needs, and you tell the person what you added. If the page cannot be tested without another change, say so and stop.
<!-- /web -->
- Do not invent states. Every test traces to a condition in the code.
<!-- scenes -->
- Write scene and mock files only in `.sherlo/scenes`, and story files only in the screen's folder. Do not touch other test files.
<!-- /scenes -->
<!-- web -->
- Write scene and mock files only in `.sherlo/scenes`. Outside it change only the `web` part of `sherlo.config.json`, `include` in the app's tsconfig, a `.sherlo` line in `.gitignore`, and the workflow when asked. Do not touch other test files.
<!-- /web -->
<!-- stories -->
- Do not write story files outside the screen's folder, and do not touch other test files.
<!-- /stories -->
- Do not mock the component under test, only what it reads.
- Do not skip the capture, and do not accept a picture you have not looked at.
<!-- scenes -->
- Do not write more than one scene and one story in the first session, unless the person asks for the whole app. The person asked for first tests; more come after they see them. Fixes a review asks for (step 8) do not count.
<!-- /scenes -->
<!-- stories -->
- Do not write more than one test in the first session. The person asked for a first test; more come after they see it. Fixes a review asks for (step 8) do not count.
<!-- /stories -->
<!-- web -->
- Do not write more than one scene in the first session, unless the person asks for the whole app. The person asked for a first test; more come after they see it. Fixes a review asks for (step 8) do not count.
<!-- /web -->
<!-- stories scenes -->
- Do not delete or change an existing test or story, except to fix what a review asks (step 8).
<!-- /stories scenes -->
<!-- web -->
- Do not delete or change an existing test, except to fix what a review asks (step 8).
<!-- /web -->
- Approve a picture only when the person asked you to review. Push a branch or open a pull request only when asked.

## When it is stuck

If a capture fails twice with the same gap, stop and tell the person what you tried and the exact lines the capture printed. A new gap each time is progress: go on while each capture gets further than the one before. Do not go around the tool.
