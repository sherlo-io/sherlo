/**
 * Scene files as the bundler reads them: which files and scenes there are, the list the bundle
 * carries of them, and the phone settings each scene's preconditions ask for.
 */
import { EventEmitter } from 'events';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';

import { scenes } from '../../scenes';
import { createProject, removeCreatedProjects, wrapConfig } from '../launchTimeEntryFixtures';

const sceneFiles = require('../../../metro/sceneFiles');

afterEach(removeCreatedProjects);

const requireHere = createRequire(__filename);

const CHAT_SCENES = `import { scenes } from '@sherlo/react-native-storybook/scenes';
export default scenes({
  scenes: { Conversation: { play: [{ tap: 'chat-row' }], ready: 'chat' }, EmptyChat: { ready: 'chat' } },
});`;

/** A scene file declaring the scenes `names`, each with only what makes it ready. */
const declare = (names: string[]) =>
  `export default scenes({ scenes: { ${names.map((name) => `${name}: { ready: 'a' }`).join(', ')} } });`;

const cacheFolderOf = (root: string) => path.join(root, 'node_modules', '.cache', 'sherlo');

it("finds the scenes kept in .sherlo/scenes, and nothing in a run's own output", () => {
  const root = createProject({
    '.sherlo/scenes/home/Home.scenes.tsx': declare(['Full']),
    '.sherlo/captures/one/Kept.scenes.tsx': declare(['Kept']),
    '.sherlo/bundled/Built.scenes.js': declare(['Built']),
  });

  expect(sceneFiles.readSceneIds(root)).toEqual(['home--full']);
});

it('a scene in folders within folders is shown under them, in words, with no folder in its id', () => {
  const root = createProject({
    '.sherlo/scenes/ReviewBuild/BuildScreen/BuildScreen.scenes.tsx': declare(['Full']),
  });

  const { 'buildscreen--full': scene } = sceneFiles.scenesOfProject(root);
  expect(scene.title).toBe('Review Build/Build Screen');
});

it('scene files of any source extension get ids and names as Storybook gives them, in declared order', () => {
  const root = createProject({
    'src/signin/SignIn.scenes.tsx': declare(['Empty']),
    'src/inbox/Inbox.scenes.ts': declare(['Full', 'Empty', 'MenuOpen', 'Item2FullHD', 'SignInV2']),
    'src/home/Home.scenes.jsx': declare(['Default']),
    'src/chat/Chat.scenes.js': CHAT_SCENES,
    // None of these is a scene file of the app.
    'src/a.stories.tsx': declare(['Story']),
    'src/scenes.tsx': declare(['Bare']),
    'src/a.scenes.json': '{}',
    'node_modules/dep/Dep.scenes.js': CHAT_SCENES,
  });

  const list = requireHere(sceneFiles.writeBundledScenesModule(root, cacheFolderOf(root))).default;

  const { storyNameFromExport, toId } = require('storybook/internal/csf');
  const declared: [string, string, string, string][] = [
    ['chat', 'Chat', 'Conversation', 'Conversation'],
    ['chat', 'Chat', 'EmptyChat', 'Empty Chat'],
    ['home', 'Home', 'Default', 'Default'],
    ['inbox', 'Inbox', 'Full', 'Full'],
    ['inbox', 'Inbox', 'Empty', 'Empty'],
    ['inbox', 'Inbox', 'MenuOpen', 'Menu Open'],
    ['inbox', 'Inbox', 'Item2FullHD', storyNameFromExport('Item2FullHD')],
    ['inbox', 'Inbox', 'SignInV2', storyNameFromExport('SignInV2')],
    ['signin', 'Sign In', 'Empty', 'Empty'],
  ];
  const expected = declared.map(([file, title, key, name]) => [
    toId(file, storyNameFromExport(key)),
    title,
    name,
  ]);
  expect(Object.keys(list).map((id) => [id, list[id].title, list[id].name])).toEqual(expected);
  expect(sceneFiles.readSceneIds(root)).toEqual(expected.map(([id]) => id));
  expect(sceneFiles.scenesOfProject(root)['chat--empty-chat'].key).toBe('EmptyChat');

  // `scenes()` in the app hands back exactly what the bundler read.
  const sceneFile = { scenes: { Home: { ready: 'home' } } };
  expect(scenes(sceneFile)).toBe(sceneFile);
});

it('the scene list is rewritten on a scene or precondition change, under both Metro event shapes', () => {
  const sdk = 'node_modules/@sherlo/react-native-storybook';
  // metro-file-map 0.84: `changes` holds the files by their path relative to `rootDir`.
  const metro084 = (root: string, kind: 'added' | 'modified' | 'removed', file: string) => {
    const changed = (ofKind: string) => new Map(kind === ofKind ? [[file, []]] : []);
    return {
      changes: {
        addedDirectories: new Set(),
        removedDirectories: new Set(),
        addedFiles: changed('added'),
        modifiedFiles: changed('modified'),
        removedFiles: changed('removed'),
      },
      logger: null,
      rootDir: root,
    };
  };
  // metro-file-map 0.83: an `eventsQueue` of events, each with the absolute path.
  const metro083 = (root: string, kind: 'added' | 'modified' | 'removed', file: string) => ({
    logger: null,
    eventsQueue: [
      {
        filePath: path.join(root, file),
        type: { added: 'add', modified: 'change', removed: 'delete' }[kind],
        metadata: {},
      },
    ],
  });
  const phoneFile = (camera: string) =>
    `export const phone = () => ({ device: { permissions: { camera: '${camera}' } } });`;

  for (const [name, changeEvent] of [
    ['Metro 0.83', metro083],
    ['Metro 0.84', metro084],
  ] as const) {
    // No scene file yet when the bundler starts.
    const root = createProject({
      'index.js': 'module.exports = 1;',
      [`${sdk}/package.json`]: '{ "name": "@sherlo/react-native-storybook" }',
      [`${sdk}/dist/sceneBoot.js`]: '',
      [`${sdk}/dist/bundledScenes.js`]: '',
    });
    const write = (file: string, content: string) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    };
    // The bundler starts, and its file watcher is the one Metro's server holds.
    const config = wrapConfig(root) as any;
    const watcher = new EventEmitter();
    config.server.enhanceMiddleware(() => {}, {
      getBundler: () => ({ getBundler: () => ({ getWatcher: () => watcher }) }),
    });
    const change = (kind: 'added' | 'modified' | 'removed', file: string) =>
      watcher.emit('change', changeEvent(root, kind, file));
    const sceneList = () =>
      fs.readFileSync(path.join(cacheFolderOf(root), 'bundled-scenes.js'), 'utf8');

    write('src/Chat.scenes.tsx', CHAT_SCENES);
    change('added', 'src/Chat.scenes.tsx');
    expect(sceneList(), name).toContain('"chat--conversation"');
    expect(sceneList(), name).toContain('"./src/Chat.scenes.tsx"');

    write('src/phones.ts', phoneFile('granted'));
    write(
      'src/Inbox.scenes.tsx',
      "import { phone } from './phones';\nexport default scenes({ scenes: { MenuOpen: { given: [phone()], ready: 'menu' } } });"
    );
    change('added', 'src/Inbox.scenes.tsx');
    expect(sceneList(), name).toContain('"inbox--menu-open"');
    expect(sceneList(), name).toContain('"chat--conversation"');
    expect(sceneList(), name).toContain('"camera":"granted"');

    write('src/phones.ts', phoneFile('denied'));
    change('modified', 'src/phones.ts');
    expect(sceneList(), name).toContain('"camera":"denied"');

    fs.rmSync(path.join(root, 'src/Inbox.scenes.tsx'));
    change('removed', 'src/Inbox.scenes.tsx');
    expect(sceneList(), name).not.toContain('"inbox--menu-open"');
  }
});

it('wrong scene files are refused, naming the file and the scene', () => {
  const rows: [string, string, RegExp][] = [
    [
      'a spread in a given list',
      `import { rest } from './shared';
export default scenes({ scenes: { Spread: { given: [...rest()], ready: 'a' } } });`,
      /s\.scenes\.tsx.*spread/,
    ],
    ['a tap on a number', declareOne('Empty: { play: [{ tap: 5 }] }'), /Empty.*tap/],
    [
      'typing with no text',
      declareOne("Wrong: { play: [{ type: { testID: 'a' } }] }"),
      /Wrong.*text/,
    ],
    ['an unknown action', declareOne("Lost: { play: [{ drag: 'a' }] }"), /Lost.*drag/],
    ['ready as a number', declareOne('Late: { ready: 7 }'), /Late.*ready/],
    ['play as a string', declareOne("Odd: { play: 'a' }"), /Odd.*play/],
    ['a scene as a string', declareOne("Plain: 'a'"), /Plain/],
    [
      'a device key for the whole file',
      "export default scenes({ device: { permissions: { camera: 'granted' } }, scenes: { Scan: {} } });",
      /"device".*given/,
    ],
    [
      'a setup key for the whole file',
      'export default scenes({ setup: signedIn, scenes: { Scan: {} } });',
      /"setup".*given/,
    ],
    ['mocks as a key of a scene', declareOne('Scan: { mocks: [] }'), /scene Scan.*"mocks".*given/],
    ['mocks made by a call', declareOne('Scan: { mocks: all() }'), /scene Scan.*"mocks".*given/],
    [
      'a device field that is not a literal',
      declareOne(
        "Third: { given: [{ device: { permissions: { camera: grant() } } }], ready: 'a' }"
      ),
      /Third/,
    ],
  ];
  for (const [name, source, refusal] of rows) {
    const root = createProject({ 's.scenes.tsx': source });
    let message = '';
    try {
      sceneFiles.scenesOfProject(root);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message, name).toContain('s.scenes.tsx');
    expect(message, name).toMatch(refusal);
  }

  // Well-formed actions are not refused.
  const fine = declareOne("Fine: { play: [{ tap: 'a' }, { ready: 'b' }], ready: 'c' }");
  expect(sceneFiles.sceneIdsOfSource('s.scenes.tsx', fine)).toEqual(['s--fine']);
  // The phone always took a step with several keys, and files written so keep working.
  const both = declareOne(
    "Both: { play: [{ tap: 'a', type: { testID: 'b', text: 'c' } }], ready: 'd' }"
  );
  expect(sceneFiles.sceneIdsOfSource('s.scenes.tsx', both)).toEqual(['s--both']);

  const root = createProject({
    'src/Chat.scenes.tsx': CHAT_SCENES,
    'src/more/Chat.scenes.tsx': declare(['Conversation']),
  });
  expect(() => sceneFiles.scenesOfProject(root)).toThrow(/chat--conversation/);
  for (const file of ['src/Chat.scenes.tsx', 'src/more/Chat.scenes.tsx']) {
    expect(() => sceneFiles.scenesOfProject(root), file).toThrow(path.normalize(file));
  }
});

it('the strict rules hold in .sherlo/scenes, and a file elsewhere keeps working with a note', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  /** Name, source, its refusal in .sherlo/scenes, and the ids the same file has elsewhere. */
  const rows: [string, string, RegExp, string[]][] = [
    ['no ready', declareOne('Late: { play: [] }'), /Late does not say when/, ['s--late']],
    [
      'a name with a space',
      declareOne("'Empty Chat': { ready: 'a' }"),
      /Empty Chat.*PascalCase/,
      ['s--empty-chat'],
    ],
    ['a built scene', declareOne('Built: sceneOf(1)'), /Built is not written/, ['s--built']],
    [
      'a scene with a spread',
      declareOne("Base: { ...base, ready: 'a' }"),
      /Base is not written out/,
      ['s--base'],
    ],
    ['a spread of scenes', declareOne("...others, Own: { ready: 'a' }"), /not written/, ['s--own']],
    ['scenes listed elsewhere', 'export default scenes({ scenes: all });', /not written out/, []],
    ['a file object made elsewhere', 'export default scenes(all());', /not written out/, []],
  ];
  for (const [name, source, refusal, ids] of rows) {
    const strict = createProject({ '.sherlo/scenes/S/S.scenes.ts': source });
    expect(() => sceneFiles.scenesOfProject(strict), name).toThrow(refusal);

    const elsewhere = createProject({ 'src/S.scenes.ts': source });
    expect(sceneFiles.readSceneIds(elsewhere), name).toEqual(ids);
    warn.mockClear();
    sceneFiles.writeBundledScenesModule(elsewhere, cacheFolderOf(elsewhere));
    sceneFiles.writeBundledScenesModule(elsewhere, cacheFolderOf(elsewhere));
    const note = expect.stringMatching(
      /src\/S\.scenes\.ts works where it is.*\.sherlo\/scenes\/S\/S\.scenes\.ts/
    );
    // A file whose scenes cannot be read declares none, so nothing says it works.
    expect(warn.mock.calls, name).toEqual(ids.length > 0 ? [[note]] : []);
  }

  const quiet: [string, Record<string, string>][] = [
    ['a file in its place', { '.sherlo/scenes/S/S.scenes.ts': declare(['Full']) }],
    ['a file with only the name', { 'src/game/Level.scenes.ts': 'export const levels = [];' }],
  ];
  for (const [name, files] of quiet) {
    const project = createProject(files);
    warn.mockClear();
    sceneFiles.writeBundledScenesModule(project, cacheFolderOf(project));
    expect(warn, name).not.toHaveBeenCalled();
  }
  warn.mockRestore();
});

it('preconditions are evaluated, and what depends on the run is refused', () => {
  /** The phone the one scene of a file asks for, its `given` list after the code `before`. */
  const phoneOf = (before: string, givenList: string) => {
    const root = createProject({
      'a.scenes.tsx': `${before}\nexport default scenes({ scenes: { Only: { given: ${givenList}, ready: 'a' } } });`,
    });
    return sceneFiles.scenesOfProject(root)['a--only'].device;
  };

  const rows: [string, string, string, object][] = [
    [
      'a parameter and its default',
      'const near = (latitude = 1) => ({ device: { location: { latitude, longitude: 2 } } });',
      '[near(), near(7)]',
      { location: { latitude: 7, longitude: 2 } },
    ],
    [
      'nested lists and an object spread, the later one winning',
      `const base = { permissions: { camera: 'granted', photos: 'denied' } };
const both = [{ device: base }, [{ device: { ...base, permissions: { photos: 'granted' } } }]];`,
      '[both]',
      { permissions: { camera: 'granted', photos: 'granted' } },
    ],
    [
      'a conditional on a known value',
      "const pick = (on) => ({ device: on ? { permissions: { camera: 'granted' } } : {} });",
      '[pick(true)]',
      { permissions: { camera: 'granted' } },
    ],
    [
      'a fake the bundle does not need to know',
      '',
      "[mockRequest(() => 1), { device: { permissions: { camera: 'denied' } } }]",
      { permissions: { camera: 'denied' } },
    ],
  ];
  for (const [name, before, givenList, phone] of rows) {
    expect(phoneOf(before, givenList), name).toEqual(phone);
  }

  const onlyOnNewPhones = `function onlyOnNewPhones(model) {
  if (model === 'new') return { device: { permissions: { camera: 'granted' } } };
  return {};
}`;
  expect(() => phoneOf(onlyOnNewPhones, "[onlyOnNewPhones('new')]")).toThrow(
    /a\.scenes\.tsx.*function onlyOnNewPhones in a\.scenes\.tsx.*scene Only/
  );
  expect(() => phoneOf('', '[{ member: whoever() }]')).toThrow(
    /a\.scenes\.tsx.*member of scene Only/
  );
});

it("a scene's phone settings beat the file's, and shared ones are marked", () => {
  const root = createProject({
    // Shared preconditions are the team's own functions, in files a scene file imports.
    'shared.ts': `import { freshInstall, given } from '@sherlo/react-native-storybook';
export const inbox = () => ({ mocks: [] });
export const newcomer = () => given(freshInstall(), { device: { permissions: { notifications: 'denied' } } });
export const cameraAllowed = () => ({ device: { permissions: { camera: 'granted', photos: 'denied' } } });
export function nearBerlin(latitude = 52.5) {
  return { device: { location: { latitude, longitude: 13.4 } } };
}
export const evening = (mocks) => [mocks, nearBerlin(1)];`,
    'scan.scenes.tsx': `import { scenes, signedOut, mock } from '@sherlo/react-native-storybook';
import { inbox, newcomer, cameraAllowed, nearBerlin, evening } from './shared';
const file = { device: { permissions: { camera: 'denied' }, location: { latitude: 9, longitude: 9 } } };
const held = inbox();
const list = [inbox(), signedOut()];
const helper = () => inbox();
function block() { const own = signedOut(); return [own, helper()]; }
export default scenes({
  scenes: {
    Scan: { given: [file, cameraAllowed(), mock(() => import('x'), {}), { device: { permissions: { photos: 'granted' } } }, nearBerlin(-52.5)], ready: 'a' },
    Plain: { given: [file], ready: 'a' },
    Evening: { given: [cameraAllowed(), evening([])], ready: 'a' },
    Login: { given: [signedOut()], ready: 'a' },
    Welcome: { given: [signedOut(), newcomer()], ready: 'a' },
    Home: { ready: 'a' },
    Mixed: { given: [{ mocks: [] }, inbox(), [signedOut(), inbox()]], ready: 'a' },
    Held: { given: [held, signedOut()], ready: 'a' },
    Listed: { given: [list], ready: 'a' },
    Called: { given: [helper(), { mocks: [] }], ready: 'a' },
    Blocked: { given: [block()], ready: 'a' },
  },
});`,
  });

  const found = sceneFiles.scenesOfProject(root);
  const of = (key: 'device' | 'shared', names: string[]) =>
    Object.fromEntries(names.map((name) => [name, found[`scan--${name}`][key]]));

  expect(of('device', ['scan', 'plain', 'evening', 'login', 'welcome', 'home'])).toEqual({
    scan: {
      permissions: { camera: 'granted', photos: 'granted' },
      location: { latitude: -52.5, longitude: 13.4 },
    },
    plain: { permissions: { camera: 'denied' }, location: { latitude: 9, longitude: 9 } },
    evening: {
      permissions: { camera: 'granted', photos: 'denied' },
      location: { latitude: 1, longitude: 13.4 },
    },
    login: { member: 'signed-out' },
    welcome: { member: 'fresh-install', permissions: { notifications: 'denied' } },
    home: {},
  });
  expect(of('shared', ['home', 'mixed', 'held', 'listed', 'called', 'blocked'])).toEqual({
    home: false,
    mixed: [false, true, [false, true]],
    held: [true, false],
    listed: [[true, false]],
    called: [true, false],
    blocked: [[false, true]],
  });
});

it('an entry from a data file of .sherlo/scenes is marked with its name', () => {
  const scenesFile = (folder: string) => `import { scenes } from '@sherlo/react-native-storybook';
import { appMocks } from '${folder}/app.mocks';
import { messagesFailed } from '${folder}/data/messages.mocks';
export default scenes({
  scenes: { Failed: { given: [appMocks, messagesFailed(), [messagesFailed()]], ready: 'a' } },
});`;
  const root = createProject({
    '.sherlo/scenes/app.mocks.ts': 'export const appMocks = { mocks: [] };',
    '.sherlo/scenes/data/messages.mocks.ts': 'export const messagesFailed = () => ({ mocks: [] });',
    '.sherlo/scenes/Inbox/Inbox.scenes.ts': scenesFile('..'),
    'src/chat.scenes.ts': scenesFile('../.sherlo/scenes'),
  });
  const found = sceneFiles.scenesOfProject(root);
  expect(found['inbox--failed'].shared).toEqual([true, 'messagesFailed()', ['messagesFailed()']]);
  expect(found['chat--failed'].shared).toEqual([true, true, [true]]);
});

it('an entry imported by an alias of the scenes folder is marked with its name', () => {
  const root = createProject({
    '.sherlo/scenes/Inbox/Inbox.scenes.ts': `import { messagesFailed } from '@scenes/data/messages.mocks';
${declareOne("Failed: { given: [messagesFailed()], ready: 'a' }")}`,
  });
  expect(sceneFiles.scenesOfProject(root)['inbox--failed'].shared).toEqual(['messagesFailed()']);
});

it('phone settings are followed through a passed on export and a namespace', () => {
  const phoneOf = (imports: string, entry: string) => {
    const root = createProject({
      'phone.ts': `export const camera = () => ({ device: { permissions: { camera: 'denied' } } });
export const failed = () => ({ mocks: [] });`,
      'named.ts': "export { camera as noCamera } from './phone';",
      'all.ts': "export * from './phone';",
      'a.scenes.ts': `${imports}\n${declareOne(`Only: { given: [${entry}], ready: 'a' }`)}`,
    });
    return sceneFiles.scenesOfProject(root)['a--only'].device;
  };
  const sdk = "import * as sdk from '@sherlo/react-native-storybook';";

  expect(phoneOf("import { noCamera } from './named';", 'noCamera()')).toEqual({
    permissions: { camera: 'denied' },
  });
  expect(phoneOf(sdk, 'sdk.signedOut()')).toEqual({ member: 'signed-out' });
  const camera = { permissions: { camera: 'denied' } };
  expect(phoneOf("import * as phone from './phone';", 'phone.camera()')).toEqual(camera);
  expect(phoneOf("import { camera } from './all';", 'camera()')).toEqual(camera);
  // An entry with no phone settings in it goes through the same two ways.
  expect(phoneOf("import * as phone from './phone';", 'phone.failed()')).toEqual({});
  expect(phoneOf("import { failed } from './all';", 'failed()')).toEqual({});
});

/** A scene file declaring one scene, written as `scene`. */
function declareOne(scene: string): string {
  return `export default scenes({ scenes: { ${scene} } });`;
}
