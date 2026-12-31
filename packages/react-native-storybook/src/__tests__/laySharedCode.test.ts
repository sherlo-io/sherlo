/**
 * scripts/laySharedCode.js, which copies the mocking engine and packages/scenes into the packages
 * that ship them: here from made-up sources into an empty package, all in a temporary folder.
 */
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { LAID_CODE, laySharedCode } from '../../../../scripts/laySharedCode.js';

const XCFRAMEWORK = 'SherloMocking.xcframework';
const IOS_FILES = [
  'Info.plist',
  ...['ios-arm64', 'ios-arm64_x86_64-simulator'].flatMap((slice) => [
    `${slice}/libSherloMockingAnswers.a`,
    `${slice}/Headers/SherloMocking/SherloRequestAnswers.h`,
  ]),
];

/** The made-up engine's files, and where each belongs in a package; a package lacks the rest. */
const MOCKING_FILES: Record<string, Record<string, string>> = {
  'react-native-storybook': {
    'dist/index.js': 'mocking-engine/index.js',
    'dist/index.d.ts': 'mocking-engine/index.d.ts',
    'dist/web.js': 'mocking-engine/web.js',
    'dist/web.d.ts': 'mocking-engine/web.d.ts',
    'dist/core.js': 'mocking-engine/core.js',
    'dist/core.d.ts': 'mocking-engine/core.d.ts',
    'dist/engine/clock.d.ts': 'mocking-engine/engine/clock.d.ts',
    ...Object.fromEntries(
      IOS_FILES.map((file) => [`native/${XCFRAMEWORK}/${file}`, `ios/${XCFRAMEWORK}/${file}`])
    ),
    'native/sherlo-mocking.jar': 'android/libs/sherlo-mocking.jar',
  },
  web: {
    'dist/web.js': 'mocking-engine/web.js',
    'dist/web.d.ts': 'mocking-engine/web.d.ts',
    'dist/core.js': 'mocking-engine/core.js',
    'dist/core.d.ts': 'mocking-engine/core.d.ts',
    'dist/engine/clock.d.ts': 'mocking-engine/engine/clock.d.ts',
  },
};

/** What else a package holds once laid. */
const OTHER_FILES: Record<string, string[]> = {
  'react-native-storybook': [
    'src/builtIn/scenes/ids.ts',
    'src/builtIn/scenes/index.ts',
    'metro/builtIn/scenes.js',
  ],
  web: ['mocking-engine/package.json', 'src/builtIn/scenes/ids.ts', 'src/builtIn/scenes/index.ts'],
};

const PACKAGES = Object.keys(LAID_CODE);

let folder: string;
let mockingRoot: string;
let scenesRoot: string;
let packageRoot: string;

function writeFile(root: string, file: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
}

const laid = (file: string) => path.join(packageRoot, file);
const lay = (packageName: string) =>
  laySharedCode(packageName, { packageRoot, scenesRoot, mockingRoot });

const filesInPackage = () =>
  fs
    .readdirSync(packageRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(packageRoot, path.join(entry.parentPath, entry.name)))
    .sort();

const expectedFiles = (packageName: string) =>
  [...Object.values(MOCKING_FILES[packageName]), ...OTHER_FILES[packageName]].sort();

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-lay-shared-'));
  mockingRoot = path.join(folder, 'mocking');
  scenesRoot = path.join(folder, 'scenes');
  packageRoot = path.join(folder, 'package');
  fs.mkdirSync(packageRoot);
  Object.keys(MOCKING_FILES['react-native-storybook']).forEach((file) =>
    writeFile(mockingRoot, file, `made-up ${file}`)
  );
  writeFile(mockingRoot, 'dist/bundler/index.js', 'the bundler half');
  writeFile(scenesRoot, 'index.ts', "export { idOf } from './ids.js';\n");
  writeFile(scenesRoot, 'ids.ts', 'export const idOf = (name: string): string => `id-${name}`;\n');
  writeFile(scenesRoot, 'cases.ts', 'export const CASES = [];\n');
  writeFile(scenesRoot, '__tests__/ids.test.ts', 'a test\n');
});

afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

it.each(PACKAGES)('%s gets each part it ships, and no other', (packageName) => {
  lay(packageName);

  expect(filesInPackage()).toEqual(expectedFiles(packageName));
  for (const [from, to] of Object.entries(MOCKING_FILES[packageName])) {
    expect(fs.readFileSync(laid(to), 'utf8'), to).toBe(`made-up ${from}`);
  }
  const copy = fs.readFileSync(laid('src/builtIn/scenes/ids.ts'), 'utf8');
  expect(copy).toContain('A copy of packages/scenes/src/ids.ts');
  expect(copy).toContain(fs.readFileSync(path.join(scenesRoot, 'ids.ts'), 'utf8'));
});

it('the bundler plugin gets the scene code as one file plain Node can require', () => {
  lay('react-native-storybook');

  const scenes = createRequire(import.meta.url)(laid('metro/builtIn/scenes.js'));
  expect(scenes.idOf('menu')).toBe('id-menu');
});

it.each(PACKAGES)('%s: only a file whose bytes changed is written again', (packageName) => {
  lay(packageName);
  const longAgo = new Date('2020-01-02T03:04:05.000Z');
  filesInPackage().forEach((file) => fs.utimesSync(laid(file), longAgo, longAgo));
  writeFile(mockingRoot, 'dist/web.js', 'a newer engine');

  lay(packageName);

  const written = filesInPackage().filter(
    (file) => fs.statSync(laid(file)).mtimeMs !== longAgo.getTime()
  );
  expect(written).toEqual(['mocking-engine/web.js']);
  expect(fs.readFileSync(laid('mocking-engine/web.js'), 'utf8')).toBe('a newer engine');
});

it.each(PACKAGES)(
  "%s: what the source no longer carries is removed, the package's own files stay",
  (packageName) => {
    lay(packageName);
    writeFile(packageRoot, 'src/own.ts', "the package's own");
    writeFile(packageRoot, 'mocking-engine/bundler/index.js', 'laid by an earlier version');
    writeFile(packageRoot, 'src/builtIn/scenes/gone.ts', 'laid by an earlier version');
    fs.rmSync(path.join(mockingRoot, 'dist/engine/clock.d.ts'));

    lay(packageName);

    const expected = expectedFiles(packageName).filter((file) => !file.endsWith('clock.d.ts'));
    expect(filesInPackage()).toEqual([...expected, 'src/own.ts'].sort());
  }
);

it('refuses an engine that lacks a part', () => {
  for (const part of ['dist', `native/${XCFRAMEWORK}`, 'native/sherlo-mocking.jar']) {
    const aside = path.join(folder, 'aside');
    fs.renameSync(path.join(mockingRoot, part), aside);
    expect(() => lay('react-native-storybook'), part).toThrow(
      `@sherlo-io/mocking carries no ${part}: ${mockingRoot}`
    );
    fs.renameSync(aside, path.join(mockingRoot, part));
  }
});

it.each(PACKAGES)('%s: refuses an engine that lacks a file the package needs', (packageName) => {
  const { mustHold } = LAID_CODE[packageName];
  const needed = Object.entries(MOCKING_FILES[packageName]).filter(
    // The jar is a whole part of its own, refused above.
    ([, to]) => mustHold.includes(to) && !to.endsWith('.jar')
  );
  expect(needed.length).toBeGreaterThan(0);

  for (const [from, to] of needed) {
    fs.rmSync(path.join(mockingRoot, from));
    expect(() => lay(packageName), from).toThrow(`packages/${packageName} was laid without ${to}`);
    writeFile(mockingRoot, from, `made-up ${from}`);
  }
});

it('refuses a package nothing is laid into', () => {
  expect(() => lay('cli')).toThrow('No shared code is laid into "cli", only into');
});
