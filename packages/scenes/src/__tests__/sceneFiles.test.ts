import { expect, it } from 'vitest';
import { laterWins, partsOf, refuseServersInCloud } from '../given.js';
import { refuseSameIds, sceneIdOf, scenePathOf } from '../ids.js';
import { COMPUTED, refuseOldKeys, refuseWrongScene } from '../refusals.js';
import type { RefusalOptions } from '../refusals.js';

/** What a scene is refused with, less the words that name it; '' when it is taken. */
function refusalOf(scene: unknown, options?: RefusalOptions): string {
  try {
    refuseWrongScene({ file: 'app/SignIn.scenes.ts', name: 'MenuOpen', scene }, options);
    return '';
  } catch (thrown) {
    const { message } = thrown as Error;
    const [, reason] = message.split('Scene file app/SignIn.scenes.ts: scene MenuOpen ');
    return reason;
  }
}

it('a scene’s id is its file’s name and its own, and no two are the same', () => {
  // [file, name, id]
  const rows = [
    ['app/SignIn.scenes.ts', 'MenuOpen', 'signin--menu-open'],
    ['app\\sign-in.scenes.tsx', 'item2Full', 'sign-in--item-2-full'],
    ['Chat Row.scenes.ts', 'with_photo', 'chat-row--with-photo'],
    ['Chat Row.scenes.tsx', 'with_photo', 'chat-row--with-photo'],
    ['Chat Row.scenes.js', 'with_photo', 'chat-row--with-photo'],
    ['Chat Row.scenes.jsx', 'with_photo', 'chat-row--with-photo'],
  ];
  for (const [file, name, id] of rows) expect(sceneIdOf(file, name)).toBe(id);

  const one = { id: 'chat--empty', name: 'Empty', file: 'a/Chat.scenes.ts' };
  const other = { id: 'chat--empty', name: 'empty', file: 'b/Chat.scenes.ts' };
  expect(() => refuseSameIds([one, { ...one, id: 'chat--full' }])).not.toThrow();
  expect(() => refuseSameIds([one, other])).toThrow(
    'Two scenes have the id chat--empty: Empty in a/Chat.scenes.ts and empty in b/Chat.scenes.ts. Give one of them another name.'
  );
});

it('a scene file is shown under its folders, each name said once', () => {
  // [file, path]
  const rows = [
    ['app/admin/SignIn.scenes.ts', 'SignIn'],
    ['.sherlo/scenes/Home.scenes.ts', 'Home'],
    ['.sherlo/scenes/home/Home.scenes.ts', 'Home'],
    ['./.sherlo/scenes/sign-in/SignIn.scenes.tsx', 'SignIn'],
    ['/work/.sherlo/scenes/app/.sherlo/scenes/Home/Home.scenes.ts', 'Home'],
    ['.sherlo/scenes/Inbox/Chat.scenes.ts', 'Inbox/Chat'],
    ['.sherlo/scenes/Project/Build/Build.scenes.ts', 'Project/Build'],
    ['.sherlo\\scenes\\Project\\Build\\Build.scenes.ts', 'Project/Build'],
    ['.sherlo/scenes/Project/Build/Comments/Comments.scenes.ts', 'Project/Build/Comments'],
    ['.sherlo/scenes/Project/Build/Comments/BuildComments.scenes.ts', 'Project/Build/Comments'],
    ['.sherlo/scenes/Build/BuildComments/BuildComments.scenes.ts', 'Build/Comments'],
    ['.sherlo/scenes/Projects/ProjectsScreen/ProjectsScreen.scenes.ts', 'Projects/ProjectsScreen'],
    ['.sherlo/scenes/Build/Builder/Builder.scenes.ts', 'Build/Builder'],
  ];
  for (const [file, path] of rows) expect(scenePathOf(file).join('/'), file).toBe(path);
});

it('a scene keeps its id when its file moves to another folder', () => {
  const moved = ['Chat', 'Inbox/Chat'].map((folder) =>
    sceneIdOf(`.sherlo/scenes/${folder}/Chat.scenes.ts`, 'Empty')
  );
  expect(moved).toEqual(['chat--empty', 'chat--empty']);
});

it('a scene that could run is taken', () => {
  const taken = [
    {},
    { given: [], play: [], ready: 'Home' },
    { given: { member: 'signed-out' }, ready: { gone: ['Loader'], timeoutMs: 1 } },
    {
      play: [
        { tap: 'Row' },
        { tap: { text: 'Next', index: 1 } },
        { longPress: { label: 'Row' } },
        { type: { testID: 'Field', text: '' } },
        { swipe: { testID: 'Row', direction: 'up' } },
        { open: 'app://chat' },
        { ready: { requestsIdle: true } },
      ],
    },
    // What a reader cannot know is never refused.
    COMPUTED,
    { given: COMPUTED, play: COMPUTED, ready: COMPUTED },
    { play: [COMPUTED, { tap: COMPUTED }, { type: { testID: COMPUTED, text: COMPUTED } }] },
    { play: [{ swipe: { testID: 'Row', direction: COMPUTED } }] },
  ];
  for (const scene of taken) expect(refusalOf(scene)).toBe('');
});

it('a scene that could not run is refused with what is wrong', () => {
  const rows: [scene: unknown, reason: string][] = [
    [[], 'is a list, where an object of given, play and ready belongs.'],
    [null, 'is null, where an object of given, play and ready belongs.'],
    [{ steps: [] }, 'has an input "steps", which a scene does not take (given, play, ready).'],
    [{ given: 'x' }, 'has a "given" that is a string, where a list or an object belongs.'],
    [{ ready: ['x'] }, 'has a "ready" that is a list, where a string or an object belongs.'],
    [{ play: { tap: 'x' } }, 'has a "play" that is an object, where a list belongs.'],
    [{ play: ['x'] }, 'has a "play" step that is a string, where an object belongs.'],
    [
      { play: [{}] },
      'has a "play" step with no key, where one of tap, longPress, type, swipe, open, ready belongs.',
    ],
    [
      { play: [{ tap: 'x', open: 'a://b' }] },
      'has a "play" step with the keys tap, open, where one of tap, longPress, type, swipe, open, ready belongs.',
    ],
    [
      { play: [{ press: 'x' }] },
      'has a "play" step "press", which is no step (tap, longPress, type, swipe, open, ready).',
    ],
    [
      { play: [{ tap: 3 }] },
      'has the "tap" of a "play" step that is a number, where a string or an object belongs.',
    ],
    [
      { play: [{ tap: { testID: 3 } }] },
      'has the "testID" of a "tap" step that is a number, where a string belongs.',
    ],
    [{ play: [{ type: { testID: 'x' } }] }, 'has a "type" step with no "text".'],
    [{ play: [{ swipe: { direction: 'up' } }] }, 'has a "swipe" step with no "testID".'],
    [
      { play: [{ swipe: { testID: 'x', direction: 'north' } }] },
      'has a "swipe" step with the direction "north" (left, right, up, down).',
    ],
  ];
  for (const [scene, reason] of rows) expect(refusalOf(scene)).toBe(reason);
});

it('a platform may take inputs of its own and ask for a ready', () => {
  expect(refusalOf({ mocks: [] }, { moreInputs: ['mocks'] })).toBe('');
  const saysWhen = { needsReady: true };
  const silent = [
    {},
    { ready: {} },
    { ready: { gone: [] } },
    { ready: 'x', play: [{ ready: {} }] },
  ];
  for (const scene of silent) {
    expect(refusalOf(scene)).toBe('');
    expect(refusalOf(scene, saysWhen)).toBe(
      'does not say when it is ready: ready names a testID, text, label or gone, or sets requestsIdle: true.'
    );
  }
  for (const ready of ['x', { text: 'x' }, { requestsIdle: true }, { testID: COMPUTED }]) {
    expect(refusalOf({ ready }, saysWhen)).toBe('');
  }
});

it('a platform may take a step with several keys or none, and still refuses what they hold', () => {
  const anyStepKeys = { anyStepKeys: true };
  for (const step of [{}, { tap: 'a', type: { testID: 'b', text: 'c' } }]) {
    expect(refusalOf({ play: [step] })).toContain('has a "play" step with');
    expect(refusalOf({ play: [step] }, anyStepKeys)).toBe('');
  }
  expect(refusalOf({ play: [{ tap: 'a', swipe: { testID: 'x' } }] }, anyStepKeys)).toBe(
    'has a "swipe" step with no "direction".'
  );
});

it('a key scenes no longer take names what replaced it', () => {
  const asked = (where: 'the file' | 'scene Menu', value: unknown) => () =>
    refuseOldKeys('Chat.scenes.ts', where, value);
  expect(asked('the file', { scenes: {} })).not.toThrow();
  expect(asked('the file', { setup: {} })).toThrow(
    'Scene file Chat.scenes.ts: the file has a "setup" key'
  );
  expect(asked('scene Menu', { mocks: [] })).toThrow(
    'Scene file Chat.scenes.ts: scene Menu has a "mocks" key'
  );
});

it('a given is one list, its later parts win, and a server in the cloud is refused', () => {
  const part = (key: string | undefined, value: number) => ({ key, value });
  const parts = partsOf([part('a', 1), [part('b', 2), [part('a', 3)]], part(undefined, 4)]);
  expect(parts.map(({ value }) => value)).toEqual([1, 2, 3, 4]);
  expect(partsOf(undefined)).toEqual([]);
  expect(partsOf(part('a', 1))).toEqual([part('a', 1)]);
  expect(laterWins(parts, ({ key }) => key).map(({ value }) => value)).toEqual([2, 3, 4]);

  const serverTitle = ({ key }: { key?: string }) => (key === 'b' ? 'yarn api' : undefined);
  expect(() => refuseServersInCloud('chat--empty', [parts[0]], serverTitle)).not.toThrow();
  expect(() => refuseServersInCloud('chat--empty', parts, serverTitle)).toThrow(
    'Scene chat--empty starts a server (yarn api), which the cloud does not run. Mock its answers in "given" instead.'
  );
});
