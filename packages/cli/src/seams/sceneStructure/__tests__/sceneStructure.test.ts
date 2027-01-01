import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSceneStructure, readSceneStructure } from '..';
import { sceneStructure } from '../sceneStructure';

type Files = Record<string, string | undefined>;

/** A project that follows the structure, by path under `.sherlo/scenes`. */
const GOOD: Files = {
  'data/api.ts': `
    import { mockRequest } from '@sherlo/web';
    export const ADDRESS = 'https://api.acme.dev/graphql';
    export const mockQuery = (operationName: string, data: unknown) =>
      mockRequest({ url: ADDRESS, operationName }, { data });`,
  'data/message.mocks.ts': `
    import { mockQuery } from './api';
    export const message = (changes: object = {}) => ({ id: 1, ...changes });
    export const withMessages = (list: unknown[]) => mockQuery('messages', list.map(message));
    export const messagesFailed = () => mockQuery('messages', null);`,
  'app.mocks.ts': `
    import { mockRequest } from '@sherlo/web';
    import { mockQuery } from './data/api';
    export const appMocks = [mockRequest('https://stats.acme.dev/*', {})];
    export const signedIn = () => [mockQuery('me', { id: 1 })];`,
  'Inbox/Inbox.mocks.ts': `
    import { withMessages } from '../data/message.mocks';
    export const inboxMocks = [withMessages([{}, {}])];`,
};

/** The scenes file of Inbox, holding `scenes` as they are written. */
const inbox = (scenes: string): Files => ({
  'Inbox/Inbox.scenes.ts': `
    import { scenes, mockClock, mockRequest, browserStorage } from '@sherlo/web';
    import { appMocks, signedIn } from '../app.mocks';
    import { messagesFailed, withMessages } from '../data/message.mocks';
    import { inboxMocks } from './Inbox.mocks';
    const ready = { text: 'Inbox' };
    const build = (given: unknown[]) => ({ open: '/inbox', given, ready });
    export default scenes({ scenes: { ${scenes} } });`,
});

const find = (changes: Files, more: { tsconfig?: string; outsideScenesFiles?: string[] } = {}) =>
  sceneStructure({
    files: Object.entries({ ...GOOD, ...inbox(FULL), ...changes }).flatMap(([file, text]) =>
      text === undefined ? [] : [{ path: `.sherlo/scenes/${file}`, text }]
    ),
    ...more,
  });

const FULL = `Full: { open: '/inbox', given: [appMocks, signedIn(), inboxMocks, messagesFailed(), mockClock('2026-01-01')], ready }`;

/** What is wrong, as one line for each problem. */
const problems = (changes: Files) =>
  find(changes).problems.map(({ what, fix }) => `${what} ${fix}`);

/** What is wrong with one scene of Inbox. */
const inScene = (scene: string) => problems(inbox(scene));

const given = (entries: string) => inScene(`Full: { open: '/inbox', given: [${entries}], ready }`);

it('finds nothing in a project that follows the structure', () => {
  expect(find({}).problems).toEqual([]);
  expect(find({}).notes).toEqual([]);
  expect(sceneStructure({ files: [] })).toEqual({ problems: [], notes: [] });
});

describe('the place of a file', () => {
  it.each([
    ['helpers.ts', 'no place of the structure'],
    ['Inbox/rows.ts', 'no place of the structure'],
    ['Inbox/Chat.mocks.ts', 'no place of the structure'],
    ['data/people.ts', 'Move it to data/people.mocks.ts.'],
    ['data/index.ts', 'An index file hides'],
  ])('refuses %s', (file, says) => {
    expect(problems({ [file]: 'export const one = 1; export const two = one;' })).toEqual([
      expect.stringContaining(says),
    ]);
  });

  it('refuses a scenes file whose folder has another name, or a name in lower case', () => {
    const text = `import { scenes } from '@sherlo/web';
      import { appMocks } from '../app.mocks';
      export default scenes({ scenes: { Full: { open: '/', given: [appMocks], ready: { text: 'A' } } } });`;
    for (const [file, place] of [
      ['Chat/Room.scenes.ts', 'Chat/Room/Room.scenes.ts'],
      ['Build/BuildFilters.scenes.ts', 'Build/Filters/BuildFilters.scenes.ts'],
      ['room/room.scenes.tsx', 'Room/Room.scenes.tsx'],
    ]) {
      expect(problems({ [file]: text })).toEqual([expect.stringContaining(`Move it to ${place}.`)]);
    }
  });

  /** A scenes file `up` levels under `.sherlo/scenes`, starting from the `screenMocks` of a file. */
  const nestedScenes = (up: string, mocksFile?: string) => `
    import { scenes } from '@sherlo/web';
    import { appMocks } from '${up}app.mocks';
    ${mocksFile ? `import { screenMocks } from '${mocksFile}';` : ''}
    export default scenes({ scenes: { Full: {
      open: '/', given: [appMocks${mocksFile ? ', screenMocks' : ''}], ready: { text: 'A' } } } });`;
  const nestedMocks = (up: string) => `
    import { withMessages } from '${up}data/message.mocks';
    export const screenMocks = [withMessages([{}])];`;

  it('may be in folders within folders, named for the last of them or for a few joined', () => {
    expect(
      problems({
        'Project/Build/Build.scenes.ts': nestedScenes('../../', './Build.mocks'),
        'Project/Build/Build.mocks.ts': nestedMocks('../../'),
        'Project/Build/Comments/BuildComments.scenes.ts': nestedScenes(
          '../../../',
          '../Build.mocks'
        ),
        'Project/Build/Filters/Filters.scenes.ts': nestedScenes('../../../', './Filters.mocks'),
        'Project/Build/Filters/Filters.mocks.ts': nestedMocks('../../../'),
      })
    ).toEqual([]);
  });

  it.each([
    ['Build/Comments/Build.scenes.ts', 'Build/Build.scenes.ts'],
    ['Build/Comments/Filters.scenes.ts', 'Build/Comments/Filters/Filters.scenes.ts'],
    ['Build/comments/BuildComments.scenes.ts', 'Build/Comments/BuildComments.scenes.ts'],
    ['data/Build/Build.scenes.ts', 'Build/Build.scenes.ts'],
  ])('sends the nested scenes file %s to %s', (file, place) => {
    expect(problems({ [file]: nestedScenes('../../') })).toEqual([
      expect.stringContaining(`Move it to ${place}.`),
    ]);
  });

  it('sends no two files to one path, and none to a file that is there', () => {
    const mocks = 'export const one = 1; export const two = one;';
    // The problems are listed by path, and the places are given in the order of the files.
    expect(
      problems({
        'room/room.scenes.ts': nestedScenes('../'),
        'data/Room.scenes.tsx': nestedScenes('../'),
      })
    ).toEqual([
      expect.stringContaining('Add what it holds to Room/Room.scenes.ts, which another file has'),
      expect.stringContaining('Move it to Room/Room.scenes.ts.'),
    ]);
    expect(problems({ 'data/message.ts': mocks })).toEqual([
      expect.stringContaining('Add what it holds to data/message.mocks.ts'),
    ]);
    expect(problems({ 'Inbox/Chat.mocks.ts': mocks })).toEqual([
      expect.stringContaining('Add what it holds to Inbox/Inbox.mocks.ts'),
    ]);
    expect(problems({ 'Build/Comments/Build.mocks.ts': mocks })).toEqual([
      expect.stringContaining('or to Build/Comments/Comments.mocks.ts when it fills one screen.'),
    ]);
  });

  it('asks for a new name when no PascalCase one can be made of the old', () => {
    const [scenesFile] = problems({ '2fa/2fa.scenes.ts': nestedScenes('../') });
    expect(scenesFile).toContain('starts with a letter, as TwoFactor/TwoFactor.scenes.ts.');
    expect(scenesFile).toContain('This changes its scene ids');
    expect(scenesFile).not.toContain('Move it to');
    expect(
      problems({ '2fa/2fa.mocks.ts': 'export const one = 1; export const two = one;' })
    ).toEqual([expect.stringContaining('as TwoFactor/TwoFactor.mocks.ts.')]);
  });

  it("refuses a part's folder that repeats the name of its screen", () => {
    expect(
      problems({
        'Build/BuildComments/BuildComments.scenes.ts': nestedScenes(
          '../../',
          './BuildComments.mocks'
        ),
        'Build/BuildComments/BuildComments.mocks.ts': nestedMocks('../../'),
      })
    ).toEqual([
      expect.stringContaining('Move it to Build/Comments/BuildComments.mocks.ts.'),
      expect.stringContaining('Move it to Build/Comments/BuildComments.scenes.ts.'),
    ]);
    // A file wrong in two ways is sent to its last place at once.
    expect(problems({ 'Build/BuildComments/Rows.mocks.ts': nestedMocks('../../') })).toEqual([
      expect.stringContaining('Build/Comments/Comments.mocks.ts when it fills one screen'),
    ]);
  });

  it.each([
    'Build/Comments/BuildComments.scenes.ts',
    'Build/Building/Building.scenes.ts',
    'Build/Build2/Build2.scenes.ts',
    'Projects/ProjectsScreen/ProjectsScreen.scenes.ts',
  ])('accepts %s, whose folder repeats no name', (file) => {
    expect(problems({ [file]: nestedScenes('../../') })).toEqual([]);
  });

  it('says when the new file name changes the scene ids', () => {
    const [renamed] = problems({ 'chat-room/chat-room.scenes.ts': nestedScenes('../') });
    expect(renamed).toContain(
      'Move it to ChatRoom/ChatRoom.scenes.ts. This changes its scene ids from chat-room-- to chatroom--'
    );
    const [respelled] = problems({ 'room/room.scenes.ts': nestedScenes('../') });
    expect(respelled).toContain('Move it to Room/Room.scenes.ts.');
    expect(respelled).not.toContain('scene ids');
  });

  it('keeps data in one folder', () => {
    expect(
      problems({ 'data/inbox/people.mocks.ts': 'export const one = 1; export const two = one;' })
    ).toEqual([expect.stringContaining('Move it to data/people.mocks.ts.')]);
  });

  it('keeps the mocks of one part of a screen from another', () => {
    expect(
      problems({
        'Build/Comments/Comments.scenes.ts': nestedScenes('../../', '../Filters/Filters.mocks'),
        'Build/Filters/Filters.mocks.ts': nestedMocks('../../'),
      })
    ).toEqual([expect.stringContaining('belongs to another screen')]);
  });

  it('allows tests anywhere and refuses code it cannot read', () => {
    expect(problems({ 'data/message.test.ts': 'Date.now();' })).toEqual([]);
    expect(problems({ 'Inbox/rows.spec.ts': 'Date.now();' })).toEqual([]);
    expect(problems({ 'app.steps.ts': 'export const = ;' })).toEqual([
      expect.stringContaining('cannot be read as code'),
    ]);
  });
});

describe('a scene', () => {
  it('has a PascalCase name', () => {
    expect(inScene(`'Empty inbox': { open: '/', given: [appMocks], ready }`)).toEqual([
      expect.stringContaining('Scene Empty inbox has a name that is not PascalCase'),
    ]);
  });

  it.each([
    ['a helper', 'Full: build([appMocks])', 'is built somewhere else'],
    ['a spread in it', `Full: { ...build([appMocks]), ready }`, 'is built with a spread'],
    ['a spread of scenes', '...build([])', 'something other than a named scene'],
  ])('is not built by %s', (_, scene, says) => {
    expect(inScene(scene)).toEqual([expect.stringContaining(says)]);
  });

  it.each([
    [`mockRequest('/messages', [])`, 'Move it to data/<thing>.mocks.ts as with<Thing>()'],
    [`browserStorage({ token: 'a' })`, 'Move it to signedIn() in app.mocks.ts'],
  ])('holds no mock call: %s', (call, says) => {
    expect(given(`appMocks, ${call}`)).toEqual([expect.stringContaining(says)]);
  });

  it('has its app-wide mocks in appMocks, and none in app.steps.ts', () => {
    const steps = (call: string) =>
      problems({
        'app.steps.ts': `import { mock, mockRequest, startServer } from '@sherlo/web';
          export const faked = ${call};`,
      });
    const inAppMocks = 'Put the call in the appMocks list in app.mocks.ts';
    expect(steps(`startServer('yarn api')`)).toEqual([expect.stringContaining(inAppMocks)]);
    expect(steps(`mock('./api', {})`)).toEqual([expect.stringContaining(inAppMocks)]);
    expect(steps(`mockRequest('/messages', [])`)).toEqual([
      expect.stringContaining('mockRequest() is called in app.steps.ts. Move it to data/'),
    ]);
    expect(steps(`[{ ready: { text: 'Menu' } }]`)).toEqual([]);
  });

  it('names what it waits for', () => {
    const waiting = (ready: string) =>
      inScene(`Full: { open: '/', given: [appMocks]${ready && `, ready: ${ready}`} }`);
    expect(waiting('')).toEqual([expect.stringContaining('has no ready')]);
    expect(waiting('{ requestsIdle: true }')).toEqual([expect.stringContaining('names nothing')]);
    expect(waiting(`{ text: 'A', requestsIdle: true }`)).toEqual([
      expect.stringContaining('Delete requestsIdle'),
    ]);
    expect(waiting(`{ text: 'Loading', requestsIdle: false }`)).toEqual([]);
  });

  it('may wait inside play', () => {
    expect(inScene(`Full: { open: '/', given: [appMocks], play: [{ ready }] }`)).toEqual([]);
  });
});

describe('given', () => {
  it.each([
    ['signedIn()', 'does not start its given with appMocks'],
    ['appMocks, inboxMocks, signedIn()', 'the person goes before the mocks of the screen'],
    ['appMocks, messagesFailed(), inboxMocks', 'goes before the data that differs'],
    [`appMocks, mockClock('2026-01-01'), withMessages([])`, 'goes before the clock'],
    ['appMocks, ...inboxMocks', 'holds a spread'],
    ['appMocks, build([])', 'comes from no mocks file'],
    ['', 'has no given'],
  ])('refuses [%s]', (entries, says) => {
    expect(given(entries)).toEqual([expect.stringContaining(says)]);
  });

  it('may leave layers out', () => {
    expect(given('appMocks, withMessages([])')).toEqual([]);
    expect(given(`appMocks, { theme: 'dark' }`)).toEqual([]);
  });

  it('has one person', () => {
    expect(given('appMocks, signedIn(), signedIn()')).toEqual([
      expect.stringContaining('a second person: signedIn()'),
    ]);
  });

  it.each([
    ['a screen with mocks of its own', 'appMocks, inboxMocks, withMessages([]), messagesFailed()'],
    ['a screen with none', 'appMocks, withMessages([]), messagesFailed()'],
  ])('has one difference, on %s', (_screen, entries) => {
    const problem = given(entries);

    expect(problem).toEqual([
      expect.stringContaining('more than one difference: withMessages([]) and messagesFailed()'),
    ]);
    expect(problem[0]).toContain('normally shows in <Screen>.mocks.ts');
  });

  it('does not count stored values as a second difference', () => {
    const scene = inbox(
      `Full: { open: '/', given: [appMocks, inboxMocks, seen(), messagesFailed()], ready }`
    )['Inbox/Inbox.scenes.ts'];
    expect(
      problems({
        'Inbox/Inbox.scenes.ts': `import { seen } from '../data/tour.mocks';${scene}`,
        'data/tour.mocks.ts': `import { browserStorage } from '@sherlo/web';
          export const seen = () => browserStorage({ tour: 'seen' });`,
      })
    ).toEqual([]);
  });

  it('knows data by an alias and as a member, as the run does', () => {
    const through = (source: string, alias: string) =>
      sceneStructure({
        files: Object.entries({
          ...GOOD,
          'Inbox/Inbox.scenes.ts': `
            import { scenes } from '@sherlo/web';
            import { appMocks } from '../app.mocks';
            import { inboxMocks } from './Inbox.mocks';
            import { messages } from '${source}';
            export default scenes({ scenes: { Full: {
              open: '/', given: [appMocks, inboxMocks, messages.failed()], ready: { text: 'A' } } } });`,
          'data/message.mocks.ts': `${GOOD['data/message.mocks.ts']}
            export const messages = { failed: messagesFailed };`,
        }).map(([file, text]) => ({ path: `.sherlo/scenes/${file}`, text: text ?? '' })),
        tsconfig: JSON.stringify({
          include: ['.sherlo'],
          compilerOptions: {
            baseUrl: '.',
            paths: { [alias]: ['.sherlo/scenes/data/message.mocks.ts'] },
          },
        }),
      }).problems.map(({ what }) => what);
    expect(through('../data/message.mocks', 'none')).toEqual([]);
    expect(through('@scenes/data/message.mocks', '@scenes/data/message.mocks')).toEqual([]);
    expect(through('@messages', '@messages')).toEqual([
      expect.stringContaining('an import the run does not know as data'),
    ]);
  });

  it('is never refused for an import the check cannot follow', () => {
    const aliased = {
      'Inbox/Inbox.scenes.ts': `
        import { scenes } from '@sherlo/web';
        import { appMocks, signedIn } from '@scenes/app.mocks';
        import { openMenu } from '@scenes/app.steps';
        import { inboxMocks } from './Inbox.mocks';
        import { messagesFailed } from '@scenes/data/message.mocks';
        export default scenes({ scenes: {
          Full: { open: '/', given: [appMocks, signedIn(), inboxMocks, messagesFailed()], ready: { text: 'A' } },
          Menu: { open: '/', given: [appMocks, inboxMocks], play: [openMenu()] } } });`,
    };
    // An alias of a config that tsconfig.json extends.
    expect(find(aliased, { tsconfig: '{ "extends": "./base.json" }' })).toEqual({
      problems: [],
      notes: [],
    });
  });

  it('is never refused for a step another file passes on from out of sight', () => {
    const menu = (steps: string, taken = '{ openMenu }') =>
      problems({
        'app.steps.ts': steps,
        'Inbox/Inbox.scenes.ts': `
          import { scenes } from '@sherlo/web';
          import { appMocks } from '../app.mocks';
          import ${taken} from '../app.steps';
          export default scenes({ scenes: {
            Menu: { open: '/', given: [appMocks], play: [openMenu()] } } });`,
      });
    expect(menu(`export { openMenu } from '@/testing/steps';`)).toEqual([]);
    expect(menu(`import { open } from '@/testing/steps'; export { open as openMenu };`)).toEqual(
      []
    );
    const fromAfar = `import { steps, makeStep } from '@/testing/steps';`;
    expect(menu(`${fromAfar} export const openMenu = steps.openMenu;`)).toEqual([]);
    expect(menu(`${fromAfar} export const openMenu = makeStep('Menu');`)).toEqual([]);
    expect(menu(`export { openMenu as default } from '@/testing/steps';`, 'openMenu')).toEqual([]);

    const noReady = [expect.stringContaining('has no ready')];
    expect(menu(`export const openMenu = () => ({ tap: 'Menu' });`)).toEqual(noReady);
    expect(
      menu(`
        const makeStep = (label: string) => () => ({ tap: label });
        export const openMenu = makeStep('Menu');`)
    ).toEqual(noReady);
  });

  it('is written out, and is there once the app has mocks', () => {
    expect(inScene(`Full: { open: '/', given: appMocks, ready }`)).toEqual([
      expect.stringContaining('does not write its given out'),
    ]);
    expect(inScene(`Full: { open: '/', ready }`)).toEqual([
      expect.stringContaining('has no given'),
    ]);
  });
});

describe('an import', () => {
  const after = (file: string, line: string) => problems({ [file]: `${line}\n${GOOD[file]}` });

  it('follows the order of the structure', () => {
    const against = [expect.stringContaining('imported against the order')];
    expect(after('data/message.mocks.ts', `import { signedIn } from '../app.mocks';`)).toEqual(
      against
    );
    expect(after('app.mocks.ts', `import { inboxMocks } from './Inbox/Inbox.mocks';`)).toEqual(
      against
    );
    expect(after('data/message.mocks.ts', `import { user } from './user.mocks';`)).toEqual([]);
  });

  it('never takes another screen, a scenes file or a whole file', () => {
    const chat = { 'Chat/Chat.mocks.ts': `import { inboxMocks } from '../Inbox/Inbox.mocks';` };
    expect(problems(chat)).toEqual([expect.stringContaining('belongs to another screen')]);
    expect(after('Inbox/Inbox.mocks.ts', `import all from './Inbox.scenes';`)).toEqual([
      expect.stringContaining('is a scenes file'),
    ]);
    expect(after('app.mocks.ts', `import * as data from './data/message.mocks';`)).toEqual([
      expect.stringContaining('Name what you import'),
    ]);
  });

  it('sees a scenes file behind a re-export and a dynamic import', () => {
    for (const line of [
      `export * from './Inbox.scenes';`,
      `export { all } from './Inbox.scenes';`,
      `export const all = () => import('./Inbox.scenes');`,
    ]) {
      expect(after('Inbox/Inbox.mocks.ts', line)).toEqual([
        expect.stringContaining('is a scenes file'),
      ]);
    }
  });

  it('may take a type from anywhere', () => {
    for (const line of [
      `import type { Props } from './Inbox/Inbox.scenes';`,
      `import { type Props } from './Inbox/Inbox.mocks';`,
      `import type * as all from './data/message.mocks';`,
    ]) {
      expect(after('app.mocks.ts', line)).toEqual([]);
    }
  });
});

describe('a file', () => {
  it('may export its scenes by name as the default', () => {
    const scenes = inbox(FULL)['Inbox/Inbox.scenes.ts'] ?? '';
    const named = scenes.replace('export default', 'const file =');
    expect(problems({ 'Inbox/Inbox.scenes.ts': `${named} export { file as default };` })).toEqual(
      []
    );
  });

  it('is read with JSX only when its name allows JSX', () => {
    const cast = 'export const one = <number>(<unknown>1); export const two = one;';
    expect(problems({ 'data/day.mocks.ts': cast })).toEqual([]);
    const jsx = 'export const one = <p>{1}</p>; export const two = one;';
    expect(problems({ 'data/day.mocks.tsx': jsx })).toEqual([]);
  });
});

describe('the code of a mocks file', () => {
  const withCode = (code: string) =>
    problems({ 'data/message.mocks.ts': `${GOOD['data/message.mocks.ts']}\n${code}` });

  it.each([
    'Date.now()',
    'new Date()',
    'Math.random()',
    'Date()',
    'performance.now()',
    'crypto.randomUUID()',
    'globalThis.crypto.randomUUID()',
    'random()',
    'pick()',
    'new Day()',
    'randomUUID()',
  ])('has no %s', (code) => {
    expect(
      withCode(`import { randomUUID } from 'node:crypto';
        const random = Math.random; const { random: pick } = Math; const Day = Date;
        export const now = ${code};`)
    ).toEqual([expect.stringContaining('changes from run to run')]);
  });

  it('may make a date of a value, and name its own things as it likes', () => {
    expect(withCode(`export const day = new Date('2026-01-01');`)).toEqual([]);
    expect(
      withCode('export const at = (performance: { now: () => number }) => performance.now();')
    ).toEqual([]);
  });

  it('reaches no real network and answers no address nobody has looked at', () => {
    const mocked = (call: string) =>
      withCode(`import { mockRequest } from '@sherlo/web'; const HOST = 'https://a.dev';
        export const all = ${call};`);
    expect(mocked(`mockRequest('/a', mockRequest.passthrough())`)).toEqual([
      expect.stringContaining('real network'),
    ]);
    expect(mocked('mockRequest({ url: `${HOST}/*` }, {})')).toEqual([
      expect.stringContaining('A "*" address'),
    ]);
  });

  it('has no branch and no loop in an exported function', () => {
    expect(
      withCode('export function rows(many: boolean) { if (many) return [1]; return []; }')
    ).toEqual([expect.stringContaining('rows() holds an if')]);
    expect(withCode('export const rows = () => { for (const a of [1]) message({ a }); };')).toEqual(
      [expect.stringContaining('rows() holds a loop')]
    );
    expect(
      withCode('export const save = () => ({ run: (a: number) => { if (a) return 1; } });')
    ).toEqual([]);
  });

  const mocking = (code: string) => withCode(`import { mockRequest } from '@sherlo/web'; ${code}`);

  it.each([
    ['a parameter', 'export const list = (isEmpty: boolean) => withMessages(isEmpty ? [] : [1]);'],
    [
      'a parameter with a default',
      'export const list = (failed = false) => withMessages([failed]);',
    ],
  ])('takes no true or false: %s', (_, code) => {
    expect(mocking(code)).toEqual([expect.stringContaining('list() takes a true or false')]);
  });

  it.each([
    ['a ternary', 'export const list = (n: number) => (n ? withMessages([n]) : messagesFailed());'],
    ['a logical choice', 'export const list = (n: number) => [n && messagesFailed()];'],
    [
      'a ternary of names',
      'const a = withMessages([]); const b = messagesFailed(); export const list = (n: number) => (n ? a : b);',
    ],
    [
      'a ternary in a helper',
      'const pick = (n: number) => (n ? withMessages([n]) : messagesFailed()); export const list = (n: number) => pick(n);',
    ],
  ])('chooses between no mocks: %s', (_, code) => {
    expect(mocking(code)).toEqual([expect.stringContaining('chooses between mocks')]);
  });

  it('has no branch in a helper that makes mocks', () => {
    expect(
      mocking(`function pick(n: number) { if (n) return withMessages([n]); return messagesFailed(); }
        export const list = (n: number) => pick(n);`)
    ).toEqual([expect.stringContaining('pick() holds an if')]);
  });

  it('may choose a value inside one answer, and take a true or false as a field of data', () => {
    expect(
      mocking(`
        const label = (n: number) => { if (n > 1) return 'many'; return n ? 'one' : 'none'; };
        export const list = ({ isRead, n }: { isRead: boolean; n: number }) =>
          mockRequest('https://a.dev/list', { status: isRead ? 'read' : 'new', label: label(n) });`)
    ).toEqual([]);
  });
});

describe('an address', () => {
  const MOCK = `import { mockRequest } from '@sherlo/web';`;
  const inData = (code: string) => problems({ 'data/all.mocks.ts': `${MOCK} ${code}` });
  const all = (call: string) => inData(`export const all = ${call}; export const again = all;`);
  const refused = [expect.stringContaining('A "*" address')];

  it.each([
    `mockRequest('*', {})`,
    `mockRequest('/*', {})`,
    `mockRequest('https://*', {})`,
    `mockRequest('https://*.acme.dev/users', {})`,
    `mockRequest('https://a.dev/*', {})`,
    'mockRequest(/.*/, {})',
    'mockRequest({ url: /^https?:/ }, {})',
    `mockRequest(new RegExp('.'), {})`,
    `mockRequest({ method: 'GET' }, {})`,
    `mockRequest.socket('wss://*', {})`,
  ])('is never every request: %s', (call) => {
    expect(all(call)).toEqual(refused);
  });

  it.each([
    `mockRequest('https://a.b/users/*', {})`,
    `mockRequest('/users/*', {})`,
    `mockRequest('/z*', {})`,
    String.raw`mockRequest(/^https:\/\/a\.b\/users/, {})`,
    `mockRequest({ ...unknown, method: 'GET' }, {})`,
  ])('may name the start of a path: %s', (call) => {
    expect(all(call)).toEqual([]);
  });

  it('is never every request through a helper of another file', () => {
    const api = `${GOOD['data/api.ts']}
      export const mockGet = (url: string) => mockRequest({ method: 'GET', url }, {});
      export const mockPath = (path: string) => mockGet(\`\${ADDRESS}\${path}\`);`;
    const through = (call: string) =>
      problems({
        'data/api.ts': api,
        'data/all.mocks.ts': `import { mockGet, mockPath } from './api';
          export const all = ${call}; export const again = all;`,
      });
    expect(through(`mockGet('*')`)).toEqual(refused);
    expect(through(`mockPath('/users/*')`)).toEqual([]);
    expect(through(`mockGet('https://a.dev/users')`)).toEqual([]);
  });

  it('is every request only first in appMocks', () => {
    const inApp = (list: string, more = '', helper = '') =>
      problems({
        'app.mocks.ts': `${MOCK} import { mockQuery } from './data/api';
          ${helper}
          export const appMocks = [${list}];
          export const signedIn = () => [mockQuery('me', {})${more}];`,
      });
    const late = [expect.stringContaining('Put it in appMocks, before')];
    const other = `mockRequest('https://a.dev/me', {})`;
    expect(inApp(`mockRequest('*', {}), ${other}`)).toEqual([]);
    expect(inApp(`mockRequest(/.*/, {}), ${other}`)).toEqual([]);
    const helper = `const everything = () => [mockRequest('*', {})];`;
    expect(inApp(`everything(), ${other}`, '', helper)).toEqual([]);
    expect(inApp(`${other}, everything()`, '', helper)).toEqual(late);
    expect(inApp(`${other}, mockRequest('*', {})`)).toEqual(late);
    expect(inApp(other, `, mockRequest('*', {})`)).toEqual(late);
    expect(inApp(`${other}, mockRequest.socket('*', {})`)).toEqual([]);
  });
});

describe('scenes with no app', () => {
  const COMMANDS: Files = {
    'team.scenes.ts': `
      import { scenes } from '@sherlo/web';
      import { poseScene } from './poseScene';
      export default scenes({ scenes: { Created: poseScene('team/create') } });`,
    'poseScene.ts': `
      export function poseScene(pose: string) {
        return { open: { terminal: ['pose', pose] }, ready: { requestsIdle: true } };
      }`,
  };

  it('keep their places and their helpers', () => {
    expect(problems(COMMANDS)).toEqual([]);
    expect(
      problems({
        ...COMMANDS,
        'poseScene.ts': `import { READY } from './waiting'; ${COMMANDS['poseScene.ts']}
          export const ready = READY;`,
        'waiting.ts': 'export const READY = { requestsIdle: true };',
      })
    ).toEqual([]);
  });

  it('keep them too behind an alias the check cannot follow', () => {
    const aliased = COMMANDS['team.scenes.ts']?.replace('./poseScene', '@poses');
    expect(problems({ ...COMMANDS, 'team.scenes.ts': aliased })).toEqual([]);
  });

  it.each([
    ['a default import', 'poseScene', 'poseScene', 'export default'],
    ['a namespace import', '* as poses', 'poses.poseScene', 'export'],
  ])('keep them behind %s through such an alias', (_, taken, helper, exporting) => {
    const files: Files = {
      'team.scenes.ts': `
        import { scenes } from '@sherlo/web';
        import ${taken} from '@poses/poseScene';
        export default scenes({ scenes: { Created: ${helper}('team/create') } });`,
      'poseScene.ts': COMMANDS['poseScene.ts']?.replace('export', exporting),
    };
    expect(problems(files)).toEqual([]);
    expect(problems({ ...files, 'otherScene.ts': 'export const one = 1;' })).toEqual([
      expect.stringContaining('no place of the structure'),
    ]);
  });

  it('still have PascalCase names and a ready', () => {
    const html = `
      import { scenes } from '@sherlo/web';
      export default scenes({ scenes: { full: { open: { html: '<p>A</p>' } } } });`;
    expect(problems({ 'bill.scenes.ts': html })).toEqual([
      expect.stringContaining('not PascalCase'),
      expect.stringContaining('has no ready'),
    ]);
  });
});

describe('notes', () => {
  const notes = (changes: Files) => find(changes).notes;

  it('names two scenes that show the same thing', () => {
    const scene = (name: string, text: string) =>
      `${name}: { open: '/', given: [appMocks, inboxMocks, signedIn, messagesFailed], ready: { text: '${text}' } }`;
    expect(notes(inbox(`${scene('One', 'a')}, ${scene('Two', 'b')}`))).toEqual([
      expect.stringContaining('scenes One and Two show the same thing'),
    ]);
  });

  it('names a request two data files mock, and an export nobody uses', () => {
    const other = `import { mockQuery } from './api';
      export const noMessages = () => mockQuery('messages', []);`;
    expect(notes({ 'data/empty.mocks.ts': other })).toEqual([
      expect.stringContaining('both mock messages'),
      expect.stringContaining('uses noMessages'),
    ]);
  });

  it('names no mock of a file taken whole through an alias the check cannot follow', () => {
    const taking = (taken: string, from: string) =>
      notes({
        'data/people.mocks.ts': `import { mockQuery } from './api';
          export const noPeople = () => mockQuery('people', []);
          const people = () => mockQuery('everyone', []);
          export default people;`,
        'app.steps.ts': `import ${taken} from '@scenes/data/${from}'; export const used = people;`,
      });
    const named = [expect.stringContaining('uses noPeople')];
    expect(taking('* as people', 'people.mocks')).toEqual([]);
    expect(taking('* as people', 'people.mocks.js')).toEqual([]);
    expect(taking('* as people', 'other-people.mocks')).toEqual(named);
    expect(taking('people, { noPeople }', 'people.mocks')).toEqual([]);
    // A default import takes the default export, and no other mock of the file.
    expect(taking('people', 'people.mocks')).toEqual(named);
  });

  it('names two mocks of one GraphQL operation, and not two operations of one address', () => {
    const mocking = (operationName: string) => `import { mockRequest } from '@sherlo/web';
      export const one = mockRequest({ url: '/graphql', operationName: '${operationName}' }, {});
      export const two = one;`;
    const both = (first: string, second: string) =>
      notes({
        'data/a.mocks.ts': mocking(first),
        'data/b.mocks.ts': mocking(second),
      }).filter((note) => note.includes('both mock'));
    expect(both('Me', 'Me')).toEqual([expect.stringContaining("'/graphql' 'Me'")]);
    expect(both('Me', 'Team')).toEqual([]);
  });

  it('names the scenes with no person', () => {
    const scene = (name: string, entries: string) =>
      `${name}: { open: '/${name}', given: [${entries}], ready }`;
    const text = `${scene('One', 'appMocks, inboxMocks, messagesFailed()')}, ${scene('Two', 'appMocks, signedIn()')}`;
    expect(notes(inbox(text))).toEqual([expect.stringContaining('no person in One.')]);
  });

  it('names a scene that does not wait for requests and gives no reason', () => {
    const waiting = (more: string, before = '') =>
      notes(
        inbox(`${FULL},
          ${before}
          Loading: {
            open: '/', given: [appMocks, signedIn()],
            ${more}
          }`)
      );
    const named = [expect.stringContaining('no reason in Loading.')];
    const IDLE = `ready: { text: 'A', requestsIdle: false },`;
    expect(waiting(IDLE)).toEqual(named);
    expect(waiting(`play: [{ ${IDLE} }], ready`)).toEqual(named);
    expect(waiting(`${IDLE} // The list never answers.`)).toEqual([]);
    expect(waiting(`// The list never answers.\n${IDLE}`)).toEqual([]);
    expect(waiting(IDLE, '/** The list never answers. */')).toEqual([]);
  });

  it('names scenes files outside the folder and a tsconfig that skips it', () => {
    const more = (tsconfig: string) => find({}, { tsconfig }).notes;
    expect(find({}, { outsideScenesFiles: ['src/Chat.scenes.ts'] }).notes).toEqual([
      expect.stringContaining('src/Chat.scenes.ts'),
    ]);
    expect(more('{ "include": ["src"], } // ours')).toEqual([
      expect.stringContaining('Add ".sherlo/**/*.ts" to its "include", and ".sherlo/**/*.tsx"'),
    ]);
    expect(more('{}')).toHaveLength(1);
    expect(more('{ "include": ["src", ".sherlo"] }')).toEqual([]);
    expect(more('{ "extends": "./base.json" }')).toEqual([]);
  });
});

describe('the project folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-structure-'));
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('may hold the coverage list', () => {
    fs.mkdirSync(path.join(root, '.sherlo/scenes/Home'), { recursive: true });
    fs.writeFileSync(path.join(root, '.sherlo/scenes/coverage.md'), '# Coverage\n');
    fs.writeFileSync(
      path.join(root, '.sherlo/scenes/Home/Home.mocks.ts'),
      'export const homeMocks = [];\n'
    );

    expect(readSceneStructure(root).problems).toEqual([]);
  });

  it('with no scenes in it gets no note about a file that only has the name', () => {
    fs.mkdirSync(path.join(root, 'src/game'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src/game/Level.scenes.tsx'), 'export const levels = [];\n');

    expect(readSceneStructure(root)).toEqual({ problems: [], notes: [] });
  });

  it('is read, and refused with every problem at once', () => {
    fs.mkdirSync(path.join(root, '.sherlo/scenes/data'), { recursive: true });
    fs.writeFileSync(path.join(root, '.sherlo/scenes/helpers.ts'), 'export {};');
    fs.writeFileSync(path.join(root, '.sherlo/scenes/types.d.ts'), 'declare const day: number;');
    fs.writeFileSync(
      path.join(root, '.sherlo/scenes/data/day.mocks.ts'),
      '\nexport const day = Date.now();\n'
    );
    fs.writeFileSync(path.join(root, 'Chat.scenes.ts'), '');

    expect(readSceneStructure(root).notes).toContainEqual(expect.stringContaining('Chat.scenes'));
    expect(() => checkSceneStructure(root, { printNotes: false })).toThrow(
      /2 problems to fix first[^]*data\/day\.mocks\.ts:2\n[^]*Fix: [^]*helpers\.ts:1\n/
    );
  });
});
