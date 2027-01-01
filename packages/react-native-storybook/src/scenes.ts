import type { PlayStep, Ready } from './builtIn/scenes';
import type { Given } from './preconditions';

/**
 * TapTarget is the view a tap names: by `testID` (with an `index` among the visible matches,
 * topmost first), by its visible `text`, or by its accessibility `label`.
 */
export type { PlayStep, TapTarget } from './builtIn/scenes';

/** A plain tap on a view. */
export type TapStep = Extract<PlayStep, { tap: unknown }>;

/** A finger held on a view long enough to open a menu; the target is named as a tap's is. */
export type LongPressStep = Extract<PlayStep, { longPress: unknown }>;

/**
 * Text put into the text field with that `testID`, as if typed: the field's change handlers get it
 * and the field shows it. The typed text is never recorded or logged.
 */
export type TypeStep = Extract<PlayStep, { type: unknown }>;

/**
 * A finger dragged from the middle of the view with that `testID` (the `index`-th visible match,
 * topmost first) toward its edge in `direction`, so a row's swipe actions open.
 */
export type SwipeStep = Extract<PlayStep, { swipe: unknown }>;

/** The app's own link, handed to the app as a link it received. */
export type OpenStep = Extract<PlayStep, { open: unknown }>;

/** A wait for a view between two steps. */
export type ReadyStep = Extract<PlayStep, { ready: unknown }>;

export type { SceneDevice, SceneMember, ScenePermission, ScenePhone } from './sceneDeviceTypes';
export { freshInstall, given, signedOut } from './preconditions';
export type { Given, Precondition, PreconditionParts } from './preconditions';

/** One variant of one screen. */
export type Scene = {
  /**
   * What the scene starts from, in layers, a later entry winning over an earlier one: the app, the
   * person, the screen, the one thing that is different in this scene, and then clock and phone
   * settings: `given: [appMocks, signedIn(), inboxMocks, messagesFailed()]`. Each entry is a
   * precondition the team writes once and imports; no scene file has setup of its own.
   */
  given?: Given;
  /** Taps and links that take the app from its first screen to this one. */
  play?: PlayStep[];
  /**
   * When the screen is there: a `testID` whose showing means so, or a rule (ReadyRule) that names
   * views by `text` or `label` as well, views that must be gone, a time limit and whether requests
   * must be done. Every scene in `.sherlo/scenes` must have one; the type leaves it out only for
   * scene files kept elsewhere, where a scene without it is drawn once its screen holds still.
   */
  ready?: Ready;
};

/** What a scene file hands to `scenes()`. */
export type SceneFile = {
  /** The file's scenes by name; a name gives the scene its id, `chat--conversation`. */
  scenes: Record<string, Scene>;
};

/**
 * Describes whole screens of the app: what each starts from, how to get there and when it is ready. The scenes of a screen are in `.sherlo/scenes/<Screen>/<Screen>.scenes.ts`.
 *
 * ```ts
 * // .sherlo/scenes/Inbox/Inbox.scenes.ts
 * import { scenes } from '@sherlo/react-native-storybook/scenes';
 * import { appMocks, signedIn } from '../app.mocks';
 * import { messagesFailed } from '../data/messages.mocks';
 * import { inboxMocks } from './Inbox.mocks';
 *
 * export default scenes({
 *   scenes: {
 *     Failed: {
 *       // The app, the person, the screen, the difference, then clock and phone settings.
 *       given: [
 *         appMocks,
 *         signedIn(),
 *         inboxMocks,
 *         messagesFailed(),
 *         { device: { permissions: { notifications: 'denied' } } },
 *       ],
 *       play: [{ tap: 'tab-inbox' }],
 *       ready: { text: 'Could not load messages' },
 *     },
 *   },
 * });
 * ```
 *
 * | Field | Default | What it is |
 * | --- | --- | --- |
 * | `given` | none | What the scene starts from: mocks, start states, permissions, location, the member. A later entry wins |
 * | `play` | none | Steps that lead to the screen: `tap`, `longPress`, `type`, `swipe`, `open`, `ready` |
 * | `ready` | required in `.sherlo/scenes` | What must be on the screen before the picture: `testID`, `text`, `label`, and `gone` for test ids that must have left. Each is a text or a list. A plain text means a test id |
 * | `ready.timeoutMs` | `30000` | How long to wait |
 * | `ready.requestsIdle` | waits | `false` stops waiting for requests in flight |
 *
 * `given` also takes `device.permissions` (`camera`, `microphone`, `photos`, `contacts`, `location`, `notifications`, `calendar`, each `granted` or `denied`) and `device.location` (`latitude`, `longitude`).
 *
 * A scene's id is the file name and the scene name, for example `inbox--failed`. The folders under `.sherlo/scenes` are only where it is shown, so moving a file keeps its approved pictures.
 *
 * What goes wrong, while bundling:
 *
 * - `Two scenes have the id <id>: <key> in <file> and <key> in <file>. Give one of them another name. When two files share a name, rename the newer one and put its screen in front, such as InboxFilters: approved pictures follow the file's name.`
 * - `Scene file <file>: <where> has a "<setup|device|mocks>" key, which scenes no longer take. List what the scene starts from in "given" instead, such as given: [signedOut(), mock(...)].`
 * - `Scene file <file>: scene <name> has an input "<input>", which a scene does not take (given, play, ready).`
 * - `Scene file <file>: ... has a "play" step "<kind>", which is no step (tap, longPress, type, swipe, open, ready).` A `swipe` in a direction that does not exist is refused the same way.
 * - `Scene file <file>: the <device|member> of scene <name> must be known when the bundle is made (plain values, or functions of the team that return them), because the phone is set before the app starts.`
 *
 * What goes wrong, on the phone:
 *
 * - `Scene <id> could not play step <n> of <total> (<step>): <reason>`, where the reason is for example `no visible view with <target> after 5 s`, `"<x>" is not a link (expected scheme://path)` or `needs a ready after it (a ready step, or the scene's ready)`
 * - `Story <id> was not ready after <seconds> s: <reasons>.`
 */
export function scenes(file: SceneFile): SceneFile {
  return file;
}
