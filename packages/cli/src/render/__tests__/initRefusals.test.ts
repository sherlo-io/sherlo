/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS: each way out ends on the command to run next, so the
 * reader copies it rather than guessing it.
 */
import { expect, it } from 'vitest';
import stripAnsi from '../../helpers/stripAnsi';
import * as account from '../initAccountRefusals';
import * as app from '../initAppRefusals';
import * as install from '../initInstallRefusals';
import type { InitRefusal } from '../initRefusal';
import * as storybook from '../initStorybookRefusals';

const failed = {
  command: 'npm install',
  tool: 'npm',
  output: 'npm error boom',
  logFile: 'log.txt',
} as const;
const upgrade = { commands: ['npm install storybook@10'], folder: null };

/** The rerun most refusals end on. */
const AGAIN = ['Then run setup again. It picks up where it stopped:', 'npx sherlo init'];
const thenInstall = (command: string) => [
  'Install your dependencies, then run setup again:',
  command,
  'npx sherlo init',
];

/** The name of the stop, what it was given, and the lines it ends on. */
const ROWS: [keyof Renderers, InitRefusal, string[]][] = [
  [
    'renderNotInAnApp',
    app.renderNotInAnApp({ folder: '/x' }),
    ["Go to your app's folder and run setup again:", 'cd <your app folder>', 'npx sherlo init'],
  ],
  [
    'renderMonorepoRoot',
    app.renderMonorepoRoot({ appFolders: ['apps/shop'] }),
    ["Go to the app's folder and run setup again:", 'cd apps/shop', 'npx sherlo init'],
  ],
  [
    'renderMonorepoRoot',
    app.renderMonorepoRoot({ appFolders: ['a', 'b'] }),
    ['Go to the one to test and run setup again:', 'cd <your app folder>', 'npx sherlo init'],
  ],
  [
    'renderMonorepoRoot',
    app.renderMonorepoRoot({ appFolders: [] }),
    ["Run setup inside your React Native app's folder:", 'npx sherlo init'],
  ],
  [
    'renderWorkspacesWrongShape',
    app.renderWorkspacesWrongShape({
      file: 'package.json',
      value: 'apps/*',
      installCommand: 'npm install',
    }),
    thenInstall('npm install'),
  ],
  [
    'renderNoReactNative',
    app.renderNoReactNative(),
    [
      "Go to your React Native app's folder and run setup again:",
      'cd <your app folder>',
      'npx sherlo init',
    ],
  ],
  ['renderNoPackageManager', app.renderNoPackageManager(), AGAIN],
  [
    'renderTwoLockfiles',
    app.renderTwoLockfiles({ lockfiles: ['yarn.lock'], managers: ['yarn', 'npm'] }),
    AGAIN,
  ],
  [
    'renderPackagesNotInstalled',
    app.renderPackagesNotInstalled({ packageName: 'x', installCommand: 'yarn install' }),
    thenInstall('yarn install'),
  ],
  [
    'renderPlugNPlay',
    app.renderPlugNPlay({ yarnrc: '.yarnrc.yml', pnpLine: null, yarnrcExists: true }),
    thenInstall('yarn install'),
  ],
  [
    'renderReactNativeTooOld',
    app.renderReactNativeTooOld({
      current: '0.70.0',
      min: '0.82.0',
      isExpo: true,
      expoSdk: 50,
      minExpoSdk: 54,
      addReactNativeCommand: 'yarn add react-native@0.82.0',
    }),
    [
      'Upgrade Expo, then run setup again:',
      'npx expo install expo@^54.0.0',
      'npx expo install --fix',
      'npx sherlo init',
    ],
  ],
  [
    'renderReactNativeTooOld',
    app.renderReactNativeTooOld({
      current: '0.70.0',
      min: '0.82.0',
      isExpo: false,
      minExpoSdk: 54,
      addReactNativeCommand: 'yarn add react-native@0.82.0',
    }),
    [
      'Then upgrade the package and run setup again:',
      'yarn add react-native@0.82.0',
      'npx sherlo init',
    ],
  ],
  [
    'renderInvalidJson',
    app.renderInvalidJson({ path: 'a.json', reason: 'line 1' }),
    ['Fix the file, then run setup again:', 'npx sherlo init'],
  ],
  [
    'renderFileAccessFailed',
    app.renderFileAccessFailed({ access: 'read', file: 'a', cause: { reason: 'EACCES' } }),
    ['Fix the error, then run setup again. It picks up where it stopped:', 'npx sherlo init'],
  ],
  [
    'renderInstalledPackageUnreadable',
    app.renderInstalledPackageUnreadable({
      unreadable: 'a',
      packageFolder: 'node_modules/a',
      reason: 'bad',
      installCommand: 'npm install',
    }),
    [
      'Delete the node_modules/a folder, then reinstall and run setup again:',
      'npm install',
      'npx sherlo init',
    ],
  ],
  [
    'renderInstallFailed',
    install.renderInstallFailed(failed),
    ['Fix the error, or install Sherlo yourself:', 'npm install', ...AGAIN],
  ],
  [
    'renderSherloNotPublished',
    install.renderSherloNotPublished({ version: '1.0.0', failed }),
    ['Run setup again later:', 'npx sherlo init'],
  ],
  [
    'renderSherloHeldBackByYarn',
    install.renderSherloHeldBackByYarn({ version: '1.0.0', ageGateMinutes: null }),
    ['Run setup again then:', 'npx sherlo init'],
  ],
  [
    'renderStorybookInstallerFailed',
    install.renderStorybookInstallerFailed(failed),
    ['Fix the error shown above, then run setup again:', 'npx sherlo init'],
  ],
  [
    'renderStorybookDownloadFailed',
    install.renderStorybookDownloadFailed(failed),
    ['npm install', ...AGAIN],
  ],
  [
    'renderStorybookTooOld',
    storybook.renderStorybookTooOld({ current: '8.0.0', min: '10.0.0', upgrade }),
    ['npm install storybook@10', ...AGAIN],
  ],
  [
    'renderStorybookPinsExactVersions',
    storybook.renderStorybookPinsExactVersions({
      current: '9.0.0',
      pinnedPackages: ['a', 'b'],
      upgrade: {
        commands: ['yarn add storybook@10'],
        folder: { there: '../..', back: 'apps/shop' },
      },
    }),
    [
      'yarn add storybook@10',
      'Then run setup again. It picks up where it stopped:',
      'cd apps/shop',
      'npx sherlo init',
    ],
  ],
  [
    'renderMetroConfigUnreadable',
    storybook.renderMetroConfigUnreadable({
      path: 'metro.config.js',
      moduleStyle: 'require',
      hasStorybooksWithStorybook: false,
      exportedFunctionReturns: null,
    }),
    AGAIN,
  ],
  [
    'renderStorybookConfigPathUnread',
    storybook.renderStorybookConfigPathUnread({
      metroConfig: 'metro.config.js',
      configPath: 'dir',
    }),
    AGAIN,
  ],
  ...(
    [
      [{ held: 'in-last-commit' }, ['git checkout HEAD -- .rnstorybook', ...AGAIN]],
      [{ held: 'deleted', commit: 'abc1234' }, ['git checkout abc1234^ -- .rnstorybook', ...AGAIN]],
      [{ held: 'never' }, AGAIN],
    ] as const
  ).map(([history, ends]): [keyof Renderers, InitRefusal, string[]] => [
    'renderStorybookFolderMissing',
    storybook.renderStorybookFolderMissing({
      named: null,
      folder: '.rnstorybook',
      history,
      metroConfig: null,
      storiesFolder: 'src',
    }),
    [...ends],
  ]),
  [
    'renderNoAccessToProject',
    account.renderNoAccessToProject({ project: 'k3j9x2ab/4', account: 'ana@acme.dev' }),
    ['npx sherlo logout', ...AGAIN],
  ],
  [
    'renderNoAccessToCreateProject',
    account.renderNoAccessToCreateProject({
      team: 'Acme',
      teamId: 'k3j9x2ab',
      account: 'ana@acme.dev',
    }),
    ['npx sherlo logout', 'npx sherlo init'],
  ],
  [
    'renderNotInAnyTeam',
    account.renderNotInAnyTeam(),
    ['Run setup without a team, and it creates your first one:', 'npx sherlo init'],
  ],
  [
    'renderTeamNotChosen',
    account.renderTeamNotChosen({ teamFlag: 'zzz', teams: [{ id: 'k3j9x2ab', name: 'Acme' }] }),
    ['Run setup again with the team to use:', 'npx sherlo init --team <id>'],
  ],
  [
    'renderLoginNotFinished',
    account.renderLoginNotFinished({ sentence: 'It ended.' }),
    ['Run setup again:', 'npx sherlo init'],
  ],
  ['renderLoginRejected', account.renderLoginRejected(), ['npx sherlo login', ...AGAIN]],
  [
    'renderProjectNameTooLong',
    account.renderProjectNameTooLong({ name: 'x'.repeat(60), teamId: 'k3j9x2ab' }),
    [
      'Then run setup with the projectIndex it prints:',
      'npx sherlo init --project k3j9x2ab/<projectIndex>',
    ],
  ],
  [
    'renderServiceUnreachable',
    account.renderServiceUnreachable({ host: 'api.eu.sherlo.io', code: 'ECONNREFUSED' }),
    ['Check your internet connection, and that no VPN, proxy or firewall blocks it.', ...AGAIN],
  ],
  [
    'renderServiceFailed',
    account.renderServiceFailed({ reason: 'HTTP 503', passing: true }),
    ['Wait a few minutes.', ...AGAIN],
  ],
  // An answer that would come back the same promises nothing.
  ['renderServiceFailed', account.renderServiceFailed({ reason: 'HTTP 400', passing: false }), []],
];

type Renderers = typeof account & typeof app & typeof install & typeof storybook;

function lines(below: string): string[] {
  return stripAnsi(below)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

it('each init refusal says how to run again', () => {
  for (const [name, refusal, ends] of ROWS) {
    const printed = lines(refusal.below);
    expect.soft(ends.length ? printed.slice(-ends.length) : printed, name).toEqual(ends);
  }

  const every = Object.keys({ ...account, ...app, ...install, ...storybook }).filter((name) =>
    name.startsWith('render')
  );
  expect([...new Set(ROWS.map(([name]) => name))].sort()).toEqual(every.sort());

  // The unreachable service is named in one line, with the address and code of the real error.
  const unreachable = account.renderServiceUnreachable({
    host: 'api.eu.sherlo.io',
    code: 'ECONNREFUSED',
  });
  expect(stripAnsi(unreachable.message)).toBe(
    "Setup couldn't reach Sherlo at api.eu.sherlo.io (ECONNREFUSED)."
  );
  expect(stripAnsi(unreachable.below)).not.toContain('ECONNREFUSED');
  expect(stripAnsi(account.renderServiceUnreachable({ host: 'api.sherlo.io' }).message)).toBe(
    "Setup couldn't reach Sherlo at api.sherlo.io."
  );
});
