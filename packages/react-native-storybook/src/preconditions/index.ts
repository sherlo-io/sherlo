import { partsOf as flatParts } from '../builtIn/scenes';
import type { Given as SharedGiven } from '../builtIn/scenes';
import type { MockDeclaration, StartState, StoryMocks } from '../mocking';
import type { SceneDevice, SceneMember } from '../sceneDeviceTypes';

/**
 * Where a precondition was written: in the scene file itself, or in a file the team shares between
 * scene files. A fake the scene file itself lists must be reached by the scene; a shared one is a
 * default the scene may leave alone.
 */
export type PreconditionOrigin = 'scene file' | 'shared';

/**
 * What a scene starts from, as a plain function result the team writes once and imports into the
 * scenes that need it: fakes of a library and of requests, real objects' start states, the phone's
 * settings, and the member.
 */
export type PreconditionParts = {
  /** Fakes of a library (`mock`, `mockClock`) and of requests (`mockRequest`). */
  mocks?: StoryMocks;
  /** Real objects that start already holding the state the scene needs. */
  startStates?: StartState[];
  /** The phone's permissions and location, set before the app starts. */
  device?: SceneDevice;
  /** Who the app starts for: signed out, or on a fresh install. */
  member?: SceneMember;
  /** Set by `given` and by the scene's reader, never written by hand. */
  origin?: PreconditionOrigin;
};

/** One entry of a `given` list: a precondition's parts, a fake, or a start state. */
export type Precondition = PreconditionParts | MockDeclaration | StartState;

/** A `given` list: preconditions, and lists of them nested as deep as the team's functions go. */
export type Given = Precondition | Given[];

function isFake(entry: Precondition): entry is MockDeclaration {
  return 'kind' in entry && entry.kind !== 'start-state';
}

function isStartState(entry: Precondition): entry is StartState {
  return 'kind' in entry && entry.kind === 'start-state';
}

/**
 * Which entries of a scene's `given` list a file other than the scene file built, worked out while
 * bundling (metro/givenReader.js): true for such an entry, a list for a nested list, false for an
 * entry the scene file wrote itself. Written by the bundler, never by hand.
 */
export type SharedMark = boolean | SharedMark[];

/**
 * Flattens nested lists in order, into the parts each entry stands for. Entries not yet marked take
 * `origin`, or 'shared' where `shared` marks them as built in another file.
 */
export function partsOf(
  list: Given,
  origin: PreconditionOrigin,
  shared: SharedMark = false
): PreconditionParts[] {
  return flatParts(withMarks(list, shared)).map(({ entry, isShared }) => {
    const where = isShared ? 'shared' : origin;
    if (isFake(entry)) return { mocks: [entry], origin: where };
    if (isStartState(entry)) return { startStates: [entry], origin: where };
    return { ...entry, origin: entry.origin ?? where };
  });
}

type MarkedEntry = { entry: Precondition; isShared: boolean };

/** The same list, each entry beside its own mark. */
function withMarks(list: Given, shared: SharedMark): SharedGiven<MarkedEntry> {
  if (!Array.isArray(list)) return { entry: list, isShared: shared === true };
  return list.map((entry, at) => withMarks(entry, Array.isArray(shared) ? shared[at] : shared));
}

/**
 * Puts several starting points together under one name, to share between scene files.
 *
 * ```ts
 * // signedIn and withInbox are functions of the app's own team.
 * export const signedInWithInbox = () => given(signedIn(), withInbox());
 * ```
 *
 * No options. The order is kept, and a later entry wins.
 */
export function given(...parts: Given[]): PreconditionParts[] {
  return partsOf(parts, 'shared');
}

/**
 * Starts the scene with nobody signed in.
 *
 * ```ts
 * // in a scene
 * given: [signedOut()];
 * ```
 *
 * No options.
 */
export function signedOut(): PreconditionParts {
  return { member: 'signed-out' };
}

/**
 * Starts the scene as the first run after install: no sign-in, no saved data, no answered permission dialog.
 *
 * ```ts
 * // in a scene
 * given: [freshInstall()];
 * ```
 *
 * No options.
 */
export function freshInstall(): PreconditionParts {
  return { member: 'fresh-install' };
}
