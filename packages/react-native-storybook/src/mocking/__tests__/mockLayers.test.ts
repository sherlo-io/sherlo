/**
 * How the mocks written in several places add up: a project's preview file, a story file, a story,
 * and the preconditions of a scene.
 */
import { __resetPhone, __setPhone } from '../../__tests__/__mocks__/react-native';
import { storyRunsOf } from '../../__tests__/mocking/storyRuns';

type Exports = Record<string, any>;

/** The SDK as an app starting on a testing phone loads it. */
async function mockingApp() {
  __setPhone({ constants: { mode: 'testing' } });
  vi.resetModules();
  const sdk = await import('..');
  return {
    ...sdk,
    ...storyRunsOf(sdk),
    ...(await import('../../storyMocks')),
    ...(await import('../../preconditions')),
  };
}

const SCENE_FILE = './src/chat.scenes.tsx';

afterEach(() => {
  delete (globalThis as { __sherloDeclaredImports?: unknown }).__sherloDeclaredImports;
  __resetPhone();
  vi.restoreAllMocks();
});

it('which mock wins across project, file, story and scene', async () => {
  const { standIn, activate, activateSceneMocks, mergeStoryMocks, clearMocks } = await mockingApp();
  const shim = standIn('app/who', { name: () => 'real' });
  const from = (level: string) => ({ 'app/who': { name: () => level } });

  const storyRows = [
    { project: from('project'), file: {}, story: {}, winner: 'project' },
    { project: {}, file: from('file'), story: {}, winner: 'file' },
    { project: from('project'), file: from('file'), story: {}, winner: 'file' },
    { project: from('project'), file: {}, story: from('story'), winner: 'story' },
    { project: from('project'), file: from('file'), story: from('story'), winner: 'story' },
  ];
  for (const { project, file, story, winner } of storyRows) {
    activate(mergeStoryMocks(project, file, story));
    expect(shim.name(), Object.keys({ project, file, story }).join()).toBe(winner);
  }

  // A scene has no story levels: its preconditions apply in the order of its list.
  clearMocks();
  activateSceneMocks(
    'chat--order',
    [
      { mocks: from('shared precondition'), origin: 'shared' },
      { mocks: from('scene'), origin: 'scene file' },
    ],
    SCENE_FILE
  );
  expect(shim.name()).toBe('scene');
});

it('two mocks of one module merge part by part, and a factory replaces the whole', async () => {
  const { standIn, activate, mergeStoryMocks, mock } = await mockingApp();
  const real = {
    client: {
      users: { get: () => 'real get', list: () => 'real list', remove: () => 'real remove' },
      version: 1,
    },
    label: 'real',
  };
  const shim = standIn('app/api', real);
  const reads = () => [
    shim.client.users.get(),
    shim.client.users.list(),
    shim.client.users.remove(),
    shim.client.version,
    shim.label,
  ];
  const project = { client: { users: { get: () => 'project get', list: () => 'project list' } } };
  const story = { client: { users: { get: () => 'story get' } } };

  // The object form, and the list form, which names a module by its import.
  activate(mergeStoryMocks({ 'app/api': project }, {}, { 'app/api': story }));
  expect(reads()).toEqual(['story get', 'project list', 'real remove', 1, 'real']);

  await activate(
    mergeStoryMocks([mock(async () => shim, project)], [], [mock(async () => shim, story)])
  );
  expect(reads()).toEqual(['story get', 'project list', 'real remove', 1, 'real']);

  // A factory is the more specific mock whole: nothing of the outer one stays.
  const factory = vi.fn((original: typeof real) => ({
    label: `factory over ${original.label}`,
  }));
  const merged = mergeStoryMocks({ 'app/api': project }, {}, { 'app/api': factory as any });
  activate(merged);
  expect(reads()).toEqual(['real get', 'real list', 'real remove', 1, 'factory over real']);
  expect(Object.keys(shim)).toContain('label');
  expect(factory).toHaveBeenCalledTimes(1);

  // And it runs again for the next story.
  activate(merged);
  expect(shim.label).toBe('factory over real');
  expect(factory).toHaveBeenCalledTimes(2);
});

it("a later scene fake wins, and only the scene's own unused fake fails it", async () => {
  const { standIn, activateSceneMocks, markStorySettled, mockFailureOf, partsOf, given } =
    await mockingApp();
  (globalThis as { __sherloDeclaredImports?: unknown }).__sherloDeclaredImports = {
    storyFiles: { [SCENE_FILE]: [] },
    mockedModules: ['app/chat', 'app/shared', 'app/own'],
  };
  const chat = standIn('app/chat', {
    client: { get: () => 'real get', list: () => 'real list' },
    title: 'real',
  });
  standIn('app/shared', { label: 'real' });
  standIn('app/own', { label: 'real' });

  // A list as a scene file writes it: an entry a shared file built, wrapped in `given` or not,
  // and two of the scene's own.
  const parts = partsOf(
    [
      { mocks: { 'app/chat': { client: { list: () => 'shared list' }, title: 'shared' } } },
      given({ mocks: { 'app/shared': { label: 'never imported' } } }),
      { mocks: { 'app/chat': { client: { get: () => 'first get' } } } },
      {
        mocks: {
          'app/chat': { client: { get: () => 'later get' } },
          'app/own': { label: 'never imported' },
        },
      },
    ],
    'scene file',
    [true, [true], false, false]
  );
  activateSceneMocks('chat--conversation', parts, SCENE_FILE);

  expect([chat.client.get(), chat.client.list(), chat.title]).toEqual([
    'later get',
    'shared list',
    'shared',
  ]);
  markStorySettled();
  expect(mockFailureOf('chat--conversation')).toMatchObject({
    name: 'MockedModuleError',
    message: 'the mock of app/own did not apply: nothing in the story imported it',
  });
});

it('a partial fake with nothing real beneath names every missing field', async () => {
  const { standIn, activate, markStorySettled, clearMocks } = await mockingApp();
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  // A default export: its real one is in hand, so a part with nothing real beneath is known.
  const session = standIn<Exports>('app/session', {
    __esModule: true,
    default: { user: { name: 'real', age: 30 } },
  }).default;
  const partial = { default: { profile: { name: 'Ada' }, user: { name: 'Ada' } } };
  const line = (field: string) =>
    `A scene read "${field}" of a partial object, and the scene does not name it. Add it to the partial.`;

  activate({ 'app/session': partial });
  const { profile } = session;
  // A field is logged once a run; what a promise or a JSON writer probes for is not a read.
  expect([
    profile.name,
    profile.isAnonymous,
    profile.ageRange,
    profile.isAnonymous,
    profile.then,
    profile.toJSON,
  ]).toEqual(['Ada', undefined, undefined, undefined, undefined, undefined]);
  // A part with a real one beneath reads through, and reports nothing.
  expect(session.user.age).toBe(30);
  // The lines are logged when the screen settles, and what is read after it when the mocks go off.
  markStorySettled();
  expect(logged.mock.calls).toEqual([[line('isAnonymous')], [line('ageRange')]]);

  // The next story starts with none read.
  logged.mockClear();
  activate({ 'app/session': partial });
  expect(session.profile.isAnonymous).toBeUndefined();
  clearMocks();
  expect(logged.mock.calls).toEqual([[line('isAnonymous')]]);
});

it('a factory that throws passes its error on, and one that answers no object changes nothing', async () => {
  const { standIn, activate } = await mockingApp();
  const shim = standIn<Exports>('app/query', { value: 'real' });

  // What the factory throws reaches the read as it was thrown: it is never swapped for the real
  // module. The module is not named in it.
  const thrown = new Error('factory exploded');
  activate({
    'app/query': () => {
      throw thrown;
    },
  });
  expect(() => shim.value).toThrow(thrown);
  expect(thrown.message).toBe('factory exploded');

  // A factory that answers no object leaves the real exports, and listing them fails without
  // naming the module.
  activate({ 'app/query': (() => 'not an object') as any });
  expect(shim.value).toBe('real');
  expect(() => Object.keys(shim)).toThrow(TypeError);
});

it('a factory over a module whose real import throws names the module', async () => {
  const { createLazyMockable, activate } = await mockingApp();
  const broken = createLazyMockable<Exports>('app/native', () => {
    throw new Error('native module is missing');
  });
  activate({ 'app/native': (original: Exports) => ({ ...original }) });
  expect(() => broken.value).toThrow(
    'app/native could not be mocked: its real import threw "native module is missing"'
  );
});
