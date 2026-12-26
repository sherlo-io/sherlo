/**
 * WHAT SETUP READS OF AN APP'S STORYBOOK: the name its native code opens, the lines it changes in
 * the installer's index, which of Storybook's setups the app uses, where the Storybook folder, the
 * stories and the root component are, and whether Yarn installs with Plug'n'Play.
 *
 * The code runs for real on a project of the faked outside world (`src/__tests__/outsideWorld`).
 * The index Storybook's installer writes is read from a committed pose, so no copy of it is here.
 */
import fs from 'fs';
import path from 'path';
import { stripVTControlCharacters } from 'util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { renderNextSteps } from '../../../../render/initNextSteps';
import { renderOpenStorybookSteps } from '../../../../render/initOpenStorybookSteps';
import {
  checkProject,
  folderForStories,
  readStorybookRootName,
  refusePlugNPlay,
  rootComponentFile,
  storybookRootName,
  storybookSetup,
} from '..';

const INDEX = '.rnstorybook/index.ts';
const MAIN_ACTIVITY = 'android/app/src/main/java/com/acmeshop/MainActivity';
const APP_DELEGATE = 'ios/AcmeShop/AppDelegate';

/** The index create-storybook writes, as a committed pose records it. */
function installerIndexOf(pose: string): string {
  const file = path.join(__dirname, `../../../../../poses/init/${pose}.pose.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8')).workstation.storybook.wrote[INDEX];
}

const EXPO_INDEX = installerIndexOf('first-setup-bare-expo-modules');
const PLAIN_APP_INDEX = installerIndexOf('first-setup-bare-native-name');

const opensFromAndroid = (name: string) =>
  `override fun getMainComponentName(): String = "${name}"\n`;

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

const read = (file: string) => fs.readFileSync(file, 'utf8');

describe("the name Storybook is registered under is the one the app's native code opens", () => {
  /** The name the installer's Expo index registers after setup; `main` when setup keeps it. */
  function registeredName(files: Record<string, string>): string {
    world.project({ [INDEX]: EXPO_INDEX, ...files });
    storybookRootName();
    const index = read(INDEX);
    if (index === EXPO_INDEX) return 'main';
    return /registerComponent\('(.*)', \(\) => StorybookUIRoot\)/.exec(index)![1];
  }

  const appJson = { 'app.json': JSON.stringify({ name: 'AcmeShop' }) };
  const builtName = opensFromAndroid('Built');

  it.each<[string, Record<string, string>, string]>([
    ['there are no native folders, which Expo makes at build', appJson, 'main'],
    ['Kotlin opens "main"', { [`${MAIN_ACTIVITY}.kt`]: opensFromAndroid('main') }, 'main'],
    [
      "Kotlin opens app.json's name",
      { ...appJson, [`${MAIN_ACTIVITY}.kt`]: opensFromAndroid('AcmeShop') },
      'AcmeShop',
    ],
    [
      'Kotlin opens a name app.json does not hold',
      { ...appJson, [`${MAIN_ACTIVITY}.kt`]: opensFromAndroid('AcmeShopApp') },
      'AcmeShopApp',
    ],
    [
      'a Java activity returns the name',
      {
        [`${MAIN_ACTIVITY}.java`]:
          'protected String getMainComponentName() {\n    return "AcmeShopApp";\n  }\n',
      },
      'AcmeShopApp',
    ],
    [
      'only an iOS project names it, in Swift',
      {
        [`${APP_DELEGATE}.swift`]:
          'factory.startReactNative(withModuleName: "AcmeShop", in: window)\n',
      },
      'AcmeShop',
    ],
    [
      'only an iOS project names it, in Objective-C',
      { [`${APP_DELEGATE}.mm`]: 'self.moduleName = @"main";\n' },
      'main',
    ],
    [
      'the name sits in SceneDelegate.swift',
      {
        [`${APP_DELEGATE}.swift`]: 'class AppDelegate: UIResponder {}\n',
        'ios/AcmeShop/SceneDelegate.swift':
          'startReactNative(\n  withModuleName: "AcmeShop",\n  in: window\n)\n',
      },
      'AcmeShop',
    ],
    [
      'an activity of any file name gives it',
      {
        'android/app/src/main/java/com/acmeshop/ShopActivity.kt': opensFromAndroid('AcmeShopApp'),
      },
      'AcmeShopApp',
    ],
    [
      'only built and installed code names another, so app.json decides',
      {
        ...appJson,
        'android/app/build/Built.kt': builtName,
        'android/.gradle/Built.kt': builtName,
        'android/node_modules/pkg/Built.kt': builtName,
        'ios/Pods/Built.swift': 'withModuleName: "Built"',
        'android/app/notes.txt': builtName,
      },
      'AcmeShop',
    ],
  ])('when %s', (_case, files, name) => {
    expect(registeredName(files)).toBe(name);
  });
});

describe("only the registration lines of the installer's index change", () => {
  /** The installer's Expo index, registering `name` through AppRegistry. */
  const expoIndexRegistering = (name: string) =>
    EXPO_INDEX.replace(
      "import { registerRootComponent } from 'expo';",
      "import { AppRegistry } from 'react-native';"
    ).replace(
      'registerRootComponent(StorybookUIRoot);',
      `AppRegistry.registerComponent(${name}, () => StorybookUIRoot);\nexport default StorybookUIRoot;`
    );

  it("the installer's indexes are Expo's and a plain app's", () => {
    expect(EXPO_INDEX).toMatch(/^registerRootComponent\(StorybookUIRoot\);$/m);
    expect(PLAIN_APP_INDEX).toMatch(
      /^AppRegistry\.registerComponent\(appName, \(\) => StorybookUIRoot\);$/m
    );
  });

  it.each<[string, string, string, string]>([
    [
      'a bare app with Expo modules opens its own name',
      EXPO_INDEX,
      'AcmeShop',
      expoIndexRegistering("'AcmeShop'"),
    ],
    ['the app opens "main"', EXPO_INDEX, 'main', EXPO_INDEX],
    [
      'the app is renamed in its native code',
      PLAIN_APP_INDEX,
      'AcmeShopApp',
      PLAIN_APP_INDEX.replace("import { name as appName } from '../app.json';\n", '').replace(
        'registerComponent(appName,',
        "registerComponent('AcmeShopApp',"
      ),
    ],
    ["a plain app opens app.json's name", PLAIN_APP_INDEX, 'AcmeShop', PLAIN_APP_INDEX],
  ])('when %s', (_case, installed, nativeName, expected) => {
    world.project({
      [INDEX]: installed,
      'app.json': { name: 'AcmeShop' },
      [`${MAIN_ACTIVITY}.kt`]: opensFromAndroid(nativeName),
    });

    storybookRootName();

    expect(read(INDEX)).toBe(expected);
  });

  it('writes a name holding a quote as the next steps print it', () => {
    world.project({ [INDEX]: EXPO_INDEX, [`${MAIN_ACTIVITY}.kt`]: opensFromAndroid("Acme'Shop") });

    storybookRootName();

    const line = "AppRegistry.registerComponent('Acme\\'Shop', () => StorybookUIRoot);";
    const { notStartedStep } = renderOpenStorybookSteps({
      storybookFolder: '.rnstorybook',
      storybookIndexFile: INDEX,
      hasStartFile: true,
      storybookRootName: readStorybookRootName(INDEX),
      rootRegistration: { registers: 'named', name: "Acme'Shop", inAppJson: false },
      rootComponent: { file: 'App.tsx', found: true },
      scenesAppEntry: null,
    });

    expect(read(INDEX)).toContain(line);
    expect(notStartedStep.content).toContain(`     ${line}`);
  });

  it('leaves a Storybook folder with no index without one', () => {
    world.project({ '.rnstorybook/main.ts': 'export default {};\n' });

    storybookRootName();

    expect(fs.existsSync(INDEX)).toBe(false);
    expect(readStorybookRootName(INDEX)).toBeNull();
  });
});

const REGISTERS_ROOT =
  "import { registerRootComponent } from 'expo';\nregisterRootComponent(StorybookUIRoot);\n";
const PLAIN_INDEX = 'export default StorybookUIRoot;\n';
const APP_SHOWING_STORYBOOK =
  "import StorybookUIRoot from './.rnstorybook';\nexport default StorybookUIRoot;\n";

/** The next steps as printed, without colours, for the Storybook the project had. */
function nextStepsFor(storybook: Parameters<typeof renderNextSteps>[0]['storybook']): string {
  return stripVTControlCharacters(
    renderNextSteps({
      storybook,
      storyListUnreadable: null,
      leftOutStory: null,
      storybookFolder: '.rnstorybook',
      storybookIndexFile: INDEX,
      hasStartFile: true,
      storybookRootName: 'StorybookUIRoot',
      storybookMainFile: '.rnstorybook/main.ts',
      storiesFolder: 'src',
      rootRegistration: { registers: 'main' },
      rootComponent: { file: 'App.tsx', found: true },
      scenesAppEntry: null,
      reader: 'person',
    }).join('\n')
  );
}

describe('the Storybook next step follows how the app starts Storybook', () => {
  it.each<[string, Record<string, string>, ReturnType<typeof storybookSetup>]>([
    ["the index registers the app's root", { [INDEX]: REGISTERS_ROOT }, 'registers-root'],
    [
      'the registering call sits in a comment',
      { [INDEX]: `// registerRootComponent(StorybookUIRoot);\n${PLAIN_INDEX}` },
      'not-started',
    ],
    [
      'only a later index in extension order registers the root',
      { [INDEX]: PLAIN_INDEX, '.rnstorybook/index.js': REGISTERS_ROOT },
      'not-started',
    ],
    [
      'a folder is named like the first index file',
      { [`${INDEX}/notes.txt`]: '', '.rnstorybook/index.js': REGISTERS_ROOT },
      'registers-root',
    ],
    [
      'App.tsx renders Storybook',
      { [INDEX]: PLAIN_INDEX, 'App.tsx': APP_SHOWING_STORYBOOK },
      'renders-in-app',
    ],
    [
      'App.mjs renders Storybook',
      { [INDEX]: PLAIN_INDEX, 'App.mjs': APP_SHOWING_STORYBOOK },
      'renders-in-app',
    ],
    [
      "the app already asks Sherlo's isStorybookMode",
      {
        [INDEX]: PLAIN_INDEX,
        'App.tsx': "import { isStorybookMode } from '@sherlo/react-native-storybook';\n",
      },
      'sherlo-in-app',
    ],
  ])('when %s', (_case, files, setup) => {
    world.project(files);

    expect(storybookSetup()).toBe(setup);
  });

  it('after installing Storybook, recommends replacing its example stories first', () => {
    const printed = nextStepsFor('example-stories');

    expect(printed).toContain('1. Replace the example stories');
    expect(printed.indexOf('Replace the example stories')).toBeLessThan(
      printed.indexOf('Run your first visual test')
    );
  });

  it('shows no Storybook step for the default setup', () => {
    const printed = nextStepsFor('default-setup');

    expect(printed).not.toContain('Let Sherlo open Storybook');
    expect(printed).not.toContain('Replace the example stories');
    expect(printed).toContain('Run your first visual test');
  });

  it('offers both ways to open Storybook when it renders from the app', () => {
    const printed = nextStepsFor('old-setup');

    expect(printed).toContain(
      "Storybook starts from your app's code, so Sherlo can't open it alone."
    );
    expect(printed).toContain("a) Entry-point swapping (Storybook's default, recommended)");
    expect(printed).toContain('b) In-app integration');
  });
});

describe("Yarn Plug'n'Play is refused before setup installs anything", () => {
  const APP = 'apps/mobile';

  it.each<[string, Record<string, string>, string | null]>([
    [
      'a .yarnrc.yml says pnp',
      { [`${APP}/.yarnrc.yml`]: 'nodeLinker: pnp\n' },
      'Change this line in .yarnrc.yml',
    ],
    [
      'a .yarnrc.yml says node-modules',
      { [`${APP}/.yarnrc.yml`]: 'nodeLinker: node-modules\n' },
      null,
    ],
    [
      'a .yarnrc.yml above the app says node-modules',
      { '.yarnrc.yml': 'nodeLinker: node-modules\n' },
      null,
    ],
    [
      'a .yarnrc.yml above the app says pnp',
      { '.yarnrc.yml': 'nodeLinker: pnp\n' },
      'Change this line in ../../.yarnrc.yml',
    ],
    ['there is no .yarnrc.yml, so Yarn uses pnp', {}, 'Create ../../.yarnrc.yml with this line'],
  ])('when %s', async (_case, yarnrc, refusal) => {
    const root = world.project({
      'yarn.lock': '__metadata:\n  version: 8\n',
      [`${APP}/package.json`]: { name: 'mobile' },
      ...yarnrc,
    });
    process.chdir(path.join(root, APP));

    const run = await world.run(async () => refusePlugNPlay());

    if (refusal === null) expect(run.error).toBeUndefined();
    else expect(stripVTControlCharacters(run.error!.message)).toContain(refusal);
  });
});

/** A Metro config that gives Storybook's withStorybook these options. */
const metroConfig = (options: string, declarations = '') =>
  "const withStorybook = require('@storybook/react-native/metro/withStorybook');\n" +
  `${declarations}\nmodule.exports = withStorybook(config, ${options});\n`;

describe("the Storybook folder is the Metro config's configPath", () => {
  it.each<[string, Record<string, string>, string]>([
    ['is a string', { 'metro.config.js': metroConfig("{ configPath: './ui' }") }, 'ui'],
    [
      'is built from __dirname in a config under .config/',
      { '.config/metro.js': metroConfig("{ configPath: path.join(__dirname, '..', 'ui') }") },
      'ui',
    ],
    [
      'is built from variables',
      {
        'metro.config.js': metroConfig(
          '{ configPath: path.resolve(root, name) }',
          "const root = __dirname;\nconst name = 'ui';"
        ),
      },
      'ui',
    ],
    [
      'is not given, in an app upgraded from Storybook 8',
      { 'metro.config.js': metroConfig('{}') },
      '.storybook',
    ],
    ['has no Metro config to come from', {}, '.rnstorybook'],
  ])('when configPath %s', (_case, files, folder) => {
    // Another Storybook folder that must not be read, where the app's own is not a default one.
    const decoy: Record<string, string> = folder.startsWith('.') ? {} : { [INDEX]: PLAIN_INDEX };
    world.project({ ...files, ...decoy, [`${folder}/index.ts`]: REGISTERS_ROOT });

    expect(storybookSetup()).toBe('registers-root');
  });

  /** The project check, on an app with Storybook installed and this Metro config. */
  async function check(metro: string, files: Record<string, string> = {}) {
    world.project({
      'package.json': {
        name: 'app',
        dependencies: { 'react-native': '0.82.0', '@storybook/react-native': '9.0.0' },
      },
      'node_modules/react-native/package.json': { version: '0.82.0' },
      'node_modules/@storybook/react-native/package.json': { version: '9.0.0' },
      'package-lock.json': '{}',
      'metro.config.js': metro,
      ...files,
    });
    const run = await world.run(() => checkProject(undefined));
    return run.error ? stripVTControlCharacters(run.error.message) : null;
  }

  it('passes when the app has the folder configPath names', async () => {
    expect(await check(metroConfig("{ configPath: './ui' }"), { 'ui/main.ts': '' })).toBeNull();
  });

  it.each<[string, string, string, string]>([
    ['calls a function', '{ configPath: pickFolder() }', '', 'configPath: pickFolder()'],
    [
      'refers back to itself',
      '{ configPath: first }',
      'const first = second;\nconst second = first;',
      'configPath: first',
    ],
  ])(
    'refuses a configPath that %s, naming the code',
    async (_case, options, declarations, code) => {
      const refusal = await check(metroConfig(options, declarations), { [INDEX]: PLAIN_INDEX });

      expect(refusal).toContain(
        "Setup can't tell which folder configPath names in metro.config.js"
      );
      expect(refusal).toContain(code);
    }
  );

  it('refuses a missing folder, showing the own withStorybook call with a configPath', async () => {
    const refusal = await check(metroConfig("{ enabled: true, configPath: './ui' }"));

    expect(refusal).toContain('Storybook is installed, but its folder ui is missing');
    expect(refusal).toContain('Or point configPath in metro.config.js at your Storybook folder:');
    expect(refusal).toContain(
      "withStorybook(config, { enabled: true, configPath: './<your Storybook folder>' })"
    );
  });

  it('offers no line to paste when an option of the call runs over several lines', async () => {
    const refusal = await check(metroConfig("{ enabled: [\n  true,\n], configPath: './ui' }"));

    expect(refusal).toContain('Storybook is installed, but its folder ui is missing');
    expect(refusal).not.toContain('Or point configPath');
  });
});

/** An installed package the app depends on. */
const dependsOnExpoRouter = {
  'package.json': { name: 'app', dependencies: { 'expo-router': '4.0.0' } },
  'node_modules/expo-router/package.json': { version: '4.0.0' },
};
const routerRoot = (root: string) => ({
  'app.json': { expo: { plugins: [['expo-router', { root }]] } },
});

describe("the app's root component", () => {
  it.each<[string, boolean, Record<string, string | object>, string, boolean]>([
    [
      "the _layout of the router folder the app's config sets",
      true,
      { ...routerRoot('./src/routes/'), 'src/routes/_layout.tsx': '', 'app/_layout.tsx': '' },
      'src/routes/_layout.tsx',
      true,
    ],
    [
      "the _layout of Expo's default folder under src",
      true,
      { 'src/app/_layout.tsx': '', 'app/_layout.tsx': '' },
      'src/app/_layout.tsx',
      true,
    ],
    ['App under src without expo-router', false, { 'src/App.jsx': '' }, 'src/App.jsx', true],
    ['App.ts before App.js', false, { 'App.js': '', 'App.ts': '' }, 'App.ts', true],
    [
      'the App file after a folder named like one',
      false,
      { 'App.tsx/inner.txt': '', 'App.js': '' },
      'App.js',
      true,
    ],
    ['App.tsx, not found, when the app has none', false, {}, 'App.tsx', false],
  ])('is %s', async (_case, hasExpoRouter, files, file, found) => {
    world.project(files);

    expect(await rootComponentFile(hasExpoRouter)).toEqual({ file, found });
  });
});

describe('the folder the stories are loaded from', () => {
  const storyNoOneWrote = 'export default {};\n';

  it.each<[string, Record<string, string | object>, string]>([
    [
      "the folder of the app's own story",
      { 'src/components/Button.stories.tsx': storyNoOneWrote },
      'src/components',
    ],
    [
      'src, ignoring stories in installed, native, git and Storybook folders',
      {
        'node_modules/pkg/A.stories.tsx': storyNoOneWrote,
        '.git/A.stories.tsx': storyNoOneWrote,
        'ios/A.stories.tsx': storyNoOneWrote,
        'android/A.stories.tsx': storyNoOneWrote,
        '.rnstorybook/stories/A.stories.tsx': storyNoOneWrote,
        'src/index.ts': '',
      },
      'src',
    ],
    [
      "the folder above the router's, for an expo-router app without src",
      { ...dependsOnExpoRouter, ...routerRoot('lib/routes'), 'lib/routes/_layout.tsx': '' },
      'lib',
    ],
    ["the app's folder when src is a file and App is at the root", { src: '', 'App.js': '' }, '.'],
    ["the app's folder when there is nothing to go by", {}, '.'],
  ])('is %s', async (_case, files, folder) => {
    world.project(files);

    expect(await folderForStories()).toBe(folder);
  });
});
