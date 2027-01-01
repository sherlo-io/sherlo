---
name: sherlo-tests
<!-- scenes -->
description: Finds the screens a React Native app has no Sherlo visual test for and writes one as a Sherlo scene and one as a Sherlo story, checking each with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo scenes or stories, cover a whole app, decide what to test or how to group the scenes, change a screen from review comments, test every night, or act on a Sherlo review.
<!-- /scenes -->
<!-- stories -->
description: Finds the screens a React Native app has no Sherlo visual test for and writes one as a Sherlo story, checking it with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo stories, test every night, or act on a Sherlo review.
<!-- /stories -->
<!-- web -->
description: Finds a page of a web app that has no Sherlo visual test and writes one as a Sherlo scene, checking it with a capture. Use when asked to add Sherlo tests, add visual tests, raise Sherlo coverage, write Sherlo scenes, cover a whole app, decide what to test or how to group the scenes, change a page from review comments, test every night, or act on a Sherlo review.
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

A Sherlo scene is one page in one state: Sherlo opens the page with faked network answers, browser storage and clock, plays the scene, and takes a picture. This skill writes ONE scene, proves it with a capture, and hands the result to the person. Write one test first; cover the whole app only when asked.
<!-- /web -->
<!-- scenes -->

Sherlo tests a screen two ways. A Sherlo scene is one screen in one state, kept in `.sherlo/scenes`: Sherlo opens the app, plays the scene, and takes a picture. A Sherlo story is one Storybook story: Sherlo puts it on screen and takes a picture. This skill writes ONE scene and ONE story, proves each with a capture, and hands the result to the person. Write two tests first; cover the whole app only when asked.
<!-- /scenes -->
<!-- stories -->

A Sherlo story is one Storybook story: one screen in one state. Sherlo puts it on screen and takes a picture. This skill writes ONE story, proves it with a capture, and hands the result to the person. Write one test, not ten.
<!-- /stories -->

Use only the commands this guide names. Most print what to do next; `view --json` prints data alone.
<!-- scenes web -->

These files stand beside this one. Read each when its moment comes, not before:

- references/new-project.md: the project has no `.sherlo/scenes` yet.
- references/what-to-test.md: you choose which looks get a scene, or the code of a tested screen changed. Most missed looks sit behind a tap, and this is how to find them.
- references/groups.md: you add a screen or a part, move or rename a file, or the scenes need groups.
- references/whole-app.md: the person asks for the whole app.
- references/change-a-screen.md: the person wants the app itself changed from review comments.
<!-- /scenes web -->

## The loop

Copy this list and tick it off:

<!-- scenes -->
- [ ] 1. `npx sherlo suggest` - pick the easiest scene and the easiest story of the top 10
- [ ] 2. `npx sherlo suggest --facts <file>` - read what each screen needs
- [ ] 3. Write `.sherlo/scenes/<Screen>/<Screen>.scenes.ts` and its data for the first screen, and `<Screen>.stories.tsx` beside the second
- [ ] 4. `npx sherlo capture --scene <id>` and `npx sherlo capture --story <id>` - fix every gap, capture again
<!-- /scenes -->
<!-- stories -->
- [ ] 1. `npx sherlo suggest` - pick the easiest of the top 10
- [ ] 2. `npx sherlo suggest --facts <file>` - read what the screen needs
- [ ] 3. Write `<Screen>.stories.tsx` beside the screen
- [ ] 4. `npx sherlo capture --story <id>` - fix what it prints, capture again
<!-- /stories -->
<!-- web -->
- [ ] 1. Pick the page
- [ ] 2. Read what the page needs from its code
- [ ] 3. Write `.sherlo/scenes/<Screen>/<Screen>.scenes.ts` and its data
- [ ] 4. `npx sherlo capture --scene <id>` - fix what it prints, capture again
<!-- /web -->
- [ ] 5. Look at each picture and say what it shows
- [ ] 6. `npx sherlo open` - show the person the pictures, ask if they are right
- [ ] 7. `npx sherlo test` - push them, hand over the review link
- [ ] 8. `npx sherlo view <build number> --json` - after the review, read the comments and improve
<!-- scenes web -->

## The scenes folder

Scenes live in `.sherlo/scenes`, apart from the app's code, and every project lays the folder out this way. `npx sherlo capture` and `npx sherlo test` refuse a file in the wrong place. A typecheck skips dot folders, so add `".sherlo/**/*.ts"` and `".sherlo/**/*.tsx"` to `include` in the app's `tsconfig.json`; references/new-project.md has the details.

```text
.sherlo/scenes/
  app.mocks.ts           the app, and who is using it
  app.steps.ts           taps and ready parts that screens share (optional)
  coverage.md            every look, with its scene or why it has none (optional)
  data/api.ts            the address, and how a request is answered
  data/messages.mocks.ts one file for each kind of data
  Inbox/Inbox.mocks.ts   this screen, normally filled (optional)
  Inbox/Inbox.scenes.ts  only the scenes
```

`given` is made of layers, always in this order, because a later entry wins. Example: `given: [appMocks, signedIn(), inboxMocks, messagesFailed()]`. A `mockClock` for this scene alone comes after all four.

1. **App**, `appMocks`: what the app asks for whoever uses it, such as its config.
2. **Person**, `signedIn()` or `signedOutUser()`: who is using the app. Another user or team is another person, `signedIn({ team: 'Support' })`. No other layer answers a request about the person. A scene has one person: a second one in the same `given` is refused.
3. **Screen**, `inboxMocks`: the data this screen normally shows.
4. **Difference**, `messagesFailed()` or `withMessages([])`: the one thing that is special in this scene. It is one named entry from `data/`; when one fact changes several answers, that entry returns a list. The plain scene has none. A scene has at most one: a second one is refused. A scene whose difference was never used fails, because its picture shows something else than its name says.
<!-- /scenes web -->
<!-- scenes -->
   On a phone, a difference that only native code could have asked for, such as a picture from the image loader, gives a warning instead: check in the picture that it took effect.
<!-- /scenes -->
<!-- scenes web -->

Where does a mock go? Take the first line that fits:

- It says who is using the app, or whether they are signed in: `signedIn()` and `signedOutUser()` in `app.mocks.ts`.
- Every screen asks for it: `appMocks` in `app.mocks.ts`.
- Anything else is a kind of data: `data/<thing>.mocks.ts`. When a scene overrides what the screen normally shows, list the normal data in `<Screen>.mocks.ts`, also when it is one entry. When no scene does, one such entry may stay in the scene's `given`; two or more go in `<Screen>.mocks.ts`. Data of one screen never goes in `appMocks`.

Entries merge like this: the last request mock that matches answers, plain objects merge by key, and a function, a list or a single value is replaced whole. So mock the saved session and the requests, not a hook that returns the user and the data together: a later mock of that hook would drop the user.

- **Names.** Screens and scenes are PascalCase, and the folder is named like its file. A scene belongs to the screen in the picture, not to the one it started on. The scene id is the file name, a double dash and the scene name, in lowercase, with dashes only in the scene name: `MenuOpen` in `SignIn.scenes.ts` is `signin--menu-open`. The approved pictures belong to the id, so a new name loses them.
- **Data files** export a record maker `message(changes)`, `withMessages(list)`, `messagesFailed()` and `messagesLoading()`. A mock function takes data and returns mocks: no branches, no loops, no on/off parameter, so its call in `given` says all it does. A ternary that picks a value is fine; one that chooses between mocks is not. An exported function that makes no mocks, such as a record maker, has no branches or loops either: build a list with `map` or `Array.from`. Every request mock names its `url`, also when it has an `operationName`.
- **Imports** go one way: `data/api.ts`, `data/`, `app.mocks.ts`, `app.steps.ts`, `<Screen>.mocks.ts`, scenes. Each may import the ones before it. Never import another screen's folder or a scenes file, and add no `index.ts`. Import the app's code by relative path.
- **A scenes file** holds imports, small constants and every scene written out, so a reader sees a whole scene in one place. No mock is made there, a constant never holds a mock entry, nothing is spread, and no helper builds a scene. It may be a `.tsx` file.
- **`ready`** names something this state draws: the first message, the empty text, the error text. Use the test id of that part when it has one, and its text only when it has none. It also waits for running requests by itself. Only a loading scene turns that off: give it `messagesLoading()` and `ready: { testID: 'inbox-loading', requestsIdle: false }`. Write a comment beside `requestsIdle: false` that says why this scene does not wait for its requests.
- **Same picture every time**: no `Date.now()`, no `new Date()` without a date, no `Math.random()`. A `*` that answers every request goes only in `appMocks`, before its other request mocks. A `*` for a whole host (`https://api.example.test/*`) goes only in `app.mocks.ts`. A `*` after part of a path (`https://api.example.test/users/*`) is fine anywhere. Never let a request through to a real server.

### A complete sample

Take the addresses, modules and fields from your app's own code.

```ts
// .sherlo/scenes/data/api.ts
<!-- /scenes web -->
<!-- scenes -->
import { mockRequest } from '@sherlo/react-native-storybook';
<!-- /scenes -->
<!-- web -->
import { mockRequest } from '@sherlo/web/scenes';
<!-- /web -->
<!-- scenes web -->

const get = (path: string) => ({ method: 'GET' as const, url: `https://api.example.test${path}` });

export const mockQuery = <Body>(path: string, body: Body) => mockRequest(get(path), { body });
export const failedQuery = (path: string, status = 500) => mockRequest(get(path), { status });
export const loadingQuery = (path: string) => mockRequest(get(path), { delayMs: 60_000 });
```

For GraphQL they take the operation's name instead of a path: match `{ url, operationName }`, answer `{ body: { data } }`, and fail with `{ body: { errors: [{ message: 'Failed' }] } }`.

```ts
// .sherlo/scenes/data/messages.mocks.ts
import type { Message } from '../../../src/api/types';
import { failedQuery, loadingQuery, mockQuery } from './api';

export const message = (changes: Partial<Message> = {}): Message => ({
  id: 'message-1',
  title: 'Welcome',
  sentAt: '2026-01-14T09:00:00Z',
  ...changes,
});

export const withMessages = (list: Message[]) => mockQuery('/messages', { items: list });
export const messagesFailed = () => failedQuery('/messages');
export const messagesLoading = () => loadingQuery('/messages');
export const withDraftCount = (count: number) => mockQuery('/messages/drafts', { count });
```

```ts
// .sherlo/scenes/Inbox/Inbox.mocks.ts
import { message, withDraftCount, withMessages } from '../data/messages.mocks';

export const inboxMocks = [withMessages([message()]), withDraftCount(2)];
```
<!-- /scenes web -->
<!-- scenes -->

```ts
// .sherlo/scenes/app.mocks.ts
import { mock, mockClock } from '@sherlo/react-native-storybook';
import { signedOut } from '@sherlo/react-native-storybook/scenes';
import type { User } from '../../src/api/types';
import { failedQuery, mockQuery } from './data/api';

export const appMocks = [mockClock('2026-01-15T12:00:00Z'), mockQuery('/config', { drafts: true })];

// The saved token the app reads when it starts.
const savedToken = (token: string | null) =>
  mock(() => import('../../src/auth/sessionStorage'), { readToken: async () => token });

export const signedIn = (changes: Partial<User> = {}) => [
  savedToken('made-up-token'),
  mockQuery<User>('/me', { id: 'user-1', name: 'Ada Lovelace', team: 'Sales', ...changes }),
];

export const signedOutUser = () => [signedOut(), savedToken(null), failedQuery('/me', 401)];
```

```ts
// .sherlo/scenes/Inbox/Inbox.scenes.ts
import { scenes } from '@sherlo/react-native-storybook/scenes';
import { appMocks, signedIn } from '../app.mocks';
import { message, messagesFailed, withMessages } from '../data/messages.mocks';
import { inboxMocks } from './Inbox.mocks';

const play = [{ tap: 'tab-inbox' }];

export default scenes({
  scenes: {
    Full: { play, given: [appMocks, signedIn(), inboxMocks], ready: { text: message().title } },
    Empty: {
      play,
      given: [appMocks, signedIn(), inboxMocks, withMessages([])],
      ready: { text: 'No messages yet' },
    },
    Failed: {
      play,
      given: [appMocks, signedIn(), inboxMocks, messagesFailed()],
      ready: { text: 'Could not load messages' },
    },
  },
});
```
<!-- /scenes -->
<!-- web -->

```ts
// .sherlo/scenes/app.mocks.ts
import { browserStorage } from '@sherlo/web/scenes';
import type { User } from '../../src/api/types';
import { failedQuery, mockQuery } from './data/api';

export const appMocks = [mockQuery('/config', { drafts: true })];

// The key and shape the page itself reads at load.
export const signedIn = (changes: Partial<User> = {}) => [
  browserStorage({ local: { authTokens: { idToken: 'made-up-token' } } }),
  mockQuery<User>('/me', { id: 'user-1', name: 'Ada Lovelace', team: 'Sales', ...changes }),
];

// Nothing is saved in the browser, so only the request needs an answer.
export const signedOutUser = () => failedQuery('/me', 401);
```

```ts
// .sherlo/scenes/Inbox/Inbox.scenes.ts
import { scenes } from '@sherlo/web/scenes';
import { appMocks, signedIn } from '../app.mocks';
import { message, messagesFailed, withMessages } from '../data/messages.mocks';
import { inboxMocks } from './Inbox.mocks';

const open = '/inbox';

export default scenes({
  scenes: {
    Full: { open, given: [appMocks, signedIn(), inboxMocks], ready: { text: message().title } },
    Empty: {
      open,
      given: [appMocks, signedIn(), inboxMocks, withMessages([])],
      ready: { text: 'No messages yet' },
    },
    Failed: {
      open,
      given: [appMocks, signedIn(), inboxMocks, messagesFailed()],
      ready: { text: 'Could not load messages' },
    },
  },
});
```
<!-- /web -->
<!-- scenes web -->

### Add a scene to an existing folder

1. Open the folder of the screen in the picture and copy its plain scene. Name the copy by its state.
2. Find the difference in `data/<thing>.mocks.ts`. If it is not there, add it there, then put it after the screen's entries in `given`.
3. Change `ready` to something only this state draws, and capture.
<!-- /scenes web -->
<!-- stories scenes -->

## 1. Pick the screen

Run `npx sherlo suggest`. Under `Test next` it ranks the screens by how often they changed and broke, from the code and git history alone. Items marked `?` are unsure: the rules could not tell whether they are a screen, so you decide from the reason in the last column. Skip a header, a separator, a modal part and anything that is not a whole screen.
<!-- /stories scenes -->
<!-- scenes -->
A skipped part is no item of its own: what a screen opens is a scene of that screen.

Each item says whether it is best written as a `scene` (a whole screen of the app, reached by a link or a tap) or a `story` (a screen or part that draws from props). Pick the easiest `scene` and the easiest `story` of the top 10: few data modules, no link param and few drawing states. Do not pick a screen only because it is first.
<!-- /scenes -->
<!-- stories -->

Pick the easiest of the top 10 for a first test, not simply the first: a screen with few data modules, no link param and few drawing states.
<!-- /stories -->
<!-- stories scenes -->
A screen that needs a camera or a native module is a hard first test. `--all` prints the whole list, `--json` gives it as data.

## 2. Read the facts

Run `npx sherlo suggest --facts <file>` with the file of the screen. It prints:

- the real screen behind a thin route file, and the components it draws
- the data modules it reads, its queries and its link params: what the test must give it
- what the screen may open, its switches, the values it compares, its states and its controls: the looks it can have
- its test ids, or `none (the ready view must be found by text)`

It reads names in the code, so take the looks as a start for the list, not the whole list. Long lists are cut: `--all` prints them whole, `--json` gives them as data. Each data module is something to mock in step 3.
<!-- /stories scenes -->
<!-- scenes -->

Each drawing state is a candidate, and so is everything a person can open or switch. For the first tests pick the plain one, with full data.

## 3a. Write the scene

Write it as "The scenes folder" says.

- `play` takes the app from its first screen to this one: `{ open: 'myapp://series/7' }` for a link (a link param such as `series/[id]` is given there), `{ tap: 'testID or visible text' }` for a tap. When a text matches several things, say which: `{ tap: { text: 'Delete', index: 1 } }`. To open a part there is also `{ longPress }`, `{ type: { testID, text } }` and `{ swipe: { testID, direction } }`. Leave `play` out for a screen the app opens on. Taps that several screens share go in `app.steps.ts`.
- `ready` names a view that shows only after the last `play` step: a test id as a string, or `{ testID, text, label, gone, timeoutMs, requestsIdle }`. Name something the data draws, never a header that is there at once. `text` is the whole text of a view, not a part of it. `gone` lists test ids that must not be there. It waits up to 30 seconds unless `timeoutMs` says otherwise. Between two taps, `{ ready }` is also a `play` step: it waits for the next target.
- When the app waits on a timer of its own, such as a splash delay, mock the module that holds the delay. A longer `timeoutMs` may not help, because on Android a screen that stands still ends the scene early.
- Add `mockClock` to `appMocks` when a screen shows or compares a date or time. Phone settings, such as `{ device: { permissions: { camera: 'denied' } } }`, come last in `given`.
- Data that comes from a module instead of a request is mocked in the same `data/` file, with `mock(() => import('../../../src/api/fetchMessages'), { fetchMessages: async () => [message()] })`. An exported list or constant is mocked the same way. Mock what returns only data; a hook only when it returns nothing about the person. Use the app's real client and put the data in its cache or store.

Decide what to write with references/what-to-test.md. One scene for the first test. After it, go on in the order of its "When time or budget is short".

### A screen behind a login

Every scene starts on a clean device, so the session a real user has saved is not there, and the app opens on its login screen. `signedIn()` hands the app a logged-in user in the same place the app looks for one. Work it out from the app's own code, in three steps.

1. **Find where the app keeps its session.** Start at the code that chooses between the login screens and the signed-in ones: the root navigator, the root layout, or a guard around the signed-in routes. Find the value it checks (a user, a session, a token, an `isSignedIn` flag) and follow it back to where it comes from. That is usually a token the app saved and reads at launch (secure storage, AsyncStorage, MMKV, the keychain), an auth library's client that restores its own session, or a store the app fills after sign-in. The first of these the app reads as it starts is what the scene fakes.
2. **Give the logged-in user in `signedIn()`.** Fake the session where the app reads it, as `savedToken` does in the sample, and answer the requests the app makes once it is signed in (the current user, a token refresh) with that same user. Fake the lowest place you found, the saved session rather than the screen's own hooks, so the app's provider, store and navigator run as they do for a real user. When the session lives in a real object the app makes at start, such as a store or an auth client, start that object holding the user with `startState(authStore, { user })` instead. `signedOutUser()` gives the opposite: no saved session, and the same requests refused. When the app makes a login by itself, such as a guest account, mock the function that reads or makes it, and let `signedOutUser()` return none from that same function. A mock catches imports, not calls inside one file: when both sit in one file, mock the file below it.
3. **Capture the signed-in screen.** Run `npx sherlo capture --scene <id>`. If it says the scene `never got ready` and the app stayed on a login screen (such as `AuthStack › SignIn`), the app did not find the session: the fake is not where the app reads it at launch. Follow the check from step 1 again, one step closer to the start of the app, and capture again. If `stillReal` in the capture's record in `.sherlo/captures` lists the file that holds the session, the fake missed it. When the capture ends with `captured`, the picture shows the screen as the logged-in user, never the login screen.

## 3b. Write the story
<!-- /scenes -->
<!-- stories -->

Each drawing state is a story you could write; for the first test pick the plain one, with data.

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

Write the states the code really has (find them under `states` in the facts). One story for the first test.
<!-- /stories scenes -->
<!-- web -->

## 1. Pick the page

Run `npx sherlo capture --list` first: it lists the tests the app already has. Then ask the person which page they want tested, or read the app's routes and pick a whole page without one; when every page has one, pick a look that is missing. For a first test take one with few requests and no sign-in if there is such a page.

## 2. Read what the page needs

From the code of that page, write down:

- its path, with the parameters it reads
- every request it makes: method, address and, for GraphQL, `operationName`
- the browser storage keys and cookies it reads, such as the signed-in session, and the dates and times it shows
- its looks: do the five passes of references/what-to-test.md for this page

## 3. Write the scene

Write it as "The scenes folder" says. `<Screen>` is the page's name as a person would say it: `Inbox` for a component named `InboxPage`.

- `open` is a path of the built site (a path with no file of its own gets the site's `index.html`, as a single-page app needs), or `{ html: () => ... }`, which returns one self-contained page. `web.site` in `sherlo.config.json` names the folder of the built site. Use `open` for every scene you will push: a scene with `startServer` in `given` starts something on your machine, which the cloud cannot do, and one such scene refuses the whole run.
- Mock every request the page makes beyond the site's own files. `url` is a path on the site, a full address, the start of one ending in `*`, or a RegExp; one that does not end in `*` must match the whole address, the query included. `mockRequest` takes first what to match (`method`, `url`, `operationName`), then the answer (`status`, `headers`, `body`, `delayMs`). An answer is data, never a function. The last mock that matches wins, so put the narrow one last; for GraphQL on one address write one mock for each `operationName`.
- `signedIn()` signs in with `browserStorage({ local, session, cookies })`, writing the key the page reads, not by playing the login form in every scene. A text is stored as it is, anything else as its JSON. Give the session an end date after the page's clock.
- The page's clock is already held at 2026-01-15 12:00 UTC; `mockClock` picks another moment. Give it when your data holds dates, so both stand in one place. Only an `html` function, which runs on your machine outside that clock, needs fixed dates passed in.
- `play` steps are `{ tap }`, `{ longPress }`, `{ type: { testID, text } }`, `{ swipe: { testID, direction } }`, `{ open: '/path' }` and `{ ready }`. A target is a `data-testid` (or `data-test-id`) string, or `{ testID }`, `{ text }` or `{ label }`, with `index` (from 0) when several things match. `text` is the whole text of an element. `label` is its `aria-label`, `alt` or form label. `type` and `swipe` find their target by testID only, so give the field a `data-testid`.
- `ready` is a testID string or `{ testID, text, label, gone, timeoutMs, requestsIdle }`. Name something that exists only after the last `play` step, when the data is drawn.
- `text` does not see words drawn inside an SVG: wait for words in the HTML, and tap by `label`, giving the element an `aria-label` when it has none.
- Read references/page-pictures.md when the page is taller than the window, scrolls inside, comes out with blank blocks, or needs a dark theme or another language.
- A scene has 45 seconds in all, and WebSockets are closed without an error: keep `play` short and give live data through a mocked request.

Decide what to write with references/what-to-test.md. One scene for the first test. After it, go on in the order of its "When time or budget is short".
<!-- /web -->

## What makes a test worth reviewing

- Pin every date and time the screen shows: a picture that moves with the clock changes on every run.
- Reach the state through the app's own code from made-up data: a hand-built look-alike stays green when the app breaks. So never mock the component under test, only what it reads.
- Keep made-up data in one place the tests share, and build a state from small named parts.
- Never put a real token, person or customer data in a test: the file is committed and the picture is uploaded.
- Name a test by the state it shows (`OutOfDate`), not by the steps: the reviewer sees the name and the picture.

## 4. Capture and fix what it prints
<!-- scenes -->

Run `npx sherlo capture --scene <id>`. A scene with gaps does not stop at the first: it lets the screen go on and fails with exit 1, listing EVERY gap at once. Fix them all, then capture again.

| What the capture prints                                           | What to do                                                                                                                                                                   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `had no mock` with methods and addresses                          | Mock each one where "The scenes folder" puts it, with the body the screen reads. The same capture with `--discover` prints `mockRequest(...)` lines to paste                 |
| `ran as real code` with a count                                   | Open the capture's record in `.sherlo/captures`: `stillReal` lists the modules. Mock the ones that call a server, a database or the phone                                    |
| `The ready view showed after step N of M` (only with `--discover`) | The `ready` view is there before the last step. Name a view the data draws                                                                                                   |
| `never got ready`                                                 | Look at the screen it says the app stayed on: a missing login (see "A screen behind a login"), a missing mock or a wrong `play` step                                         |
| `its play could not go on`                                        | The `tap` text or test id is wrong. Use one the capture printed                                                                                                              |
| `never booted`                                                    | Read the error. A provider or a native module is missing: add it to `appMocks`                                                                                               |
| `No picture saved`                                                | The scene was not captured. Fix the line above it first                                                                                                                      |

When the capture ends with a tick and `captured`, and lists nothing that `had no mock`, there are no gaps. Then run `npx sherlo capture --scene <id> --discover` once, which takes no picture: only it says that `ready` was true too early. A native call that draws nothing, such as vibration, needs no mock unless the capture reports an error from it. Then run `npx sherlo capture --story <id>` for the story. Fix what it prints the same way, in the story's `parameters.sherlo.mocks`, and capture again until it ends with `captured`.
<!-- /scenes -->
<!-- stories -->

Run `npx sherlo capture --story <id>`. It puts the story on screen the way a test run does and prints what went wrong: a request with no mock, a story that threw, a screen that never settled. Fix it in the story, then capture again, until it ends with `captured`.
<!-- /stories -->
<!-- web -->

When `open` is a path, build the site first with the project's own build command, and again after every change to the app: `capture` and `test` draw the built site, not the source. A change to a scene file or its data needs no build. Then run `npx sherlo capture --scene <id>`; `--all-scenes` in its place captures them all.

| What the capture prints                | What to do                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `no mock rule matches` with an address | Add that mock, then capture again until none is named                      |
| ... at `https://site.test`             | Your own site, so no mock: build it, then check `web.site` and the path    |
| `no visible view with`                 | Fix the target of the step. `--tree` lists the words on the screen         |
| `N views match`                        | The topmost was taken. Add `index` to the target                           |
| `was already ready before`             | `ready` is true before the last step. Name something only that step brings |
| `not ready after`                      | Look at what it waited for: a missing mock, sign-in or `play` step         |
| `page error:`                          | The page threw. This does not fail a scene: read these after every capture |

A `page error:` with a blank picture means the app itself is broken: read the error, tell the person what is broken, and do not change the scene to hide it. The scene's line ends with `captured` when it was drawn. The capture draws every web device listed in `devices` of `sherlo.config.json`, or desktop and mobile when none is listed, and keeps a picture of each.
<!-- /web -->

If a capture fails twice with the same gap, stop and tell the person what you tried and the exact lines the capture printed. A new gap each time is progress: go on while each capture gets further than the one before. Do not go around the tool.

## 5. Check the picture

The picture is kept in `.sherlo/captures`. Open it and say, in one sentence, what it shows. When there is one for each size, look at every one. It is right only when it shows the state you meant, with the data you gave. It is wrong when it shows a spinner, an empty list that should be full, an error screen, a login screen, or a half-drawn screen. If it is wrong, fix the test and capture again; never accept a wrong picture.

## 6. Show the pictures and ask

Run `npx sherlo open`. It opens a page with the pictures you captured. Tell the person what each picture shows and ask if it is the screen they wanted tested. Wait for the answer. If they say no, change the test and go back to step 4.
<!-- scenes -->

When the person runs `npx sherlo open` in their own terminal, the page also lists every scene, and a click runs one live. From your shell it shows only captures: to show a scene live, run `npx sherlo open --scene <id>`. While a scene is open the app's data is cleared; stopping the command puts it back.
<!-- /scenes -->

## 7. Push and hand over

Run `npx sherlo test`. It draws the tests in the cloud and prints a review link. The first run can take a while.

Keep the build number: it is the `b=` value in that link. Run `npx sherlo view <build number> --wait`. It waits for the pictures and names every test that ended with none: capture each one, fix what it prints, and push again.

Then hand the link to the person and tell them the new pictures wait for their approval there. Do not approve a picture yourself. If `sherlo test` asks for a login or a token, stop and tell the person; do not look for one.

## 8. Read the review and improve

When the person says they have looked at the review, or asks you to review for them, read references/review.md first: it says what each field means, how to answer each comment, and how to approve in their name. What they said comes from `npx sherlo view <build number> --json`. Change only what was rejected or commented on, because the other approvals stand, then push again and hand over the new link.

## Test every pull request and every night

The workflow `npx sherlo init` writes, `.github/workflows/sherlo.yml`, tests every pull request that is not a draft and every push to the main branch. When the person wants a nightly test too, to catch what changes with no commit, add `schedule:` with `- cron: '0 3 * * *'` under its `on:`. The time is UTC. GitHub runs it on the default branch, which the job's `if` lets through. If that `if` names another branch, add `github.event_name == 'schedule' ||` to it.

## Do not

- Do not skip the capture, and do not accept a picture you have not looked at.
- Approve a picture only when the person asked you to review. Push a branch or open a pull request only when asked.
- Do not invent states. Every test traces to a condition, a control or a view setting in the code.
<!-- stories scenes -->
- Do not edit the app code to make a test pass. If the screen cannot be tested without a change, say so and stop.
<!-- /stories scenes -->
<!-- stories -->
- Do not write story files outside the screen's folder, and do not touch other test files.
- Do not write more than one test in the first session. The person asked for a first test; more come after they see it, the trouble states first (failed, out of date, unreadable, text that looks like code). Fixes a review asks for (step 8) do not count.
- Do not delete or change an existing test, except to fix what a review asks (step 8).
<!-- /stories -->
<!-- scenes web -->
- Do not delete or change an existing test, except to fix what a review asks (step 8), or when the code change you work on changed or removed what it shows. Delete only when the person agrees.
<!-- /scenes web -->
<!-- scenes -->
- Write scene files, mock files and `coverage.md` only in `.sherlo/scenes`, and story files only in the screen's folder. Do not touch other test files.
- Do not write more than one scene and one story in the first session, unless the person asks for the whole app or names the screens. For a few named screens, write the plain scene of each, then its empty and failed ones, and a story only when asked. Otherwise the person asked for first tests; more come after they see them. Fixes a review asks for (step 8) do not count.
<!-- /scenes -->
<!-- web -->
- Do not edit the app code to make a test pass. The one edit allowed is adding a `data-testid` or an `aria-label` that a step or `ready` needs, and you tell the person what you added. If the page cannot be tested without another change, say so and stop.
- Write scene files, mock files and `coverage.md` only in `.sherlo/scenes`. Outside it change only the `web` part of `sherlo.config.json`, `include` in the app's tsconfig, a `.sherlo` line in `.gitignore`, and the workflow when asked. Do not touch other test files.
- Do not write more than one scene in the first session, unless the person asks for the whole app or names the pages. For a few named pages, write the plain scene of each, then its empty and failed ones. Otherwise the person asked for a first test; more come after they see it. Fixes a review asks for (step 8) do not count.
<!-- /web -->
