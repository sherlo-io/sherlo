/**
 * THE COMMAND LINE A PERSON TYPES: what `sherlo --help` lists, what a wrong or removed command is
 * answered with, and how a command ends. Every case runs the tool's own program over real
 * arguments, with the outside world faked; only the Sentry library is replaced.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { addDevtoolsCommands } from '../devtoolsCommands';
import { INTRO_TAGLINE, WEB_INTRO_TAGLINE } from '../render';
import { forgetScenesFlag } from '../seams';
import start from '../start';
import { openOutsideWorld, type OutsideWorld } from './outsideWorld';

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  setContext: vi.fn(),
  setTag: vi.fn(),
  addBreadcrumb: vi.fn(),
  setExtra: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(async () => true),
}));
vi.mock('@sentry/node', () => sentry);

const argvBefore = process.argv;
let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  // An empty project to stand in, so no command reads this repository.
  world.project();
});

afterEach(async () => {
  process.argv = argvBefore;
  sentry.init.mockReset();
  forgetScenesFlag();
  await world.close();
});

/** Types `sherlo <args>`. */
function sherlo(...args: string[]) {
  process.argv = ['node', 'sherlo', ...args];
  return world.run(async () => {
    const running = start(addDevtoolsCommands);
    // Whatever a command reads from the keyboard ends here.
    process.stdin.end();
    await running;
  });
}

async function helpOf(...command: string[]): Promise<string> {
  const run = await sherlo(...command, '--help');
  expect(run.exitCode, command.join(' ')).toBe(0);
  return run.output;
}

/** The row `--help` lists a command in. */
const row = (command: string) => new RegExp(`^ {2}${command}\\b`, 'm');

describe('the command line', () => {
  it('lists test, build and eas-build-on-complete, and no removed command', async () => {
    const help = await helpOf();

    for (const command of ['test', 'eas-build-on-complete', 'suggest', 'open', 'review']) {
      expect(help, command).toMatch(row(command));
    }
    expect(help).not.toMatch(row('preview'));
    // Its build is optional at the parser, so the command can refuse in its own words.
    expect(help).toMatch(/^\s+view\b.*\[build\]/m);
    for (const removed of [
      'test:standard',
      'test:eas-update',
      'test:eas-cloud-build',
      'show-error',
      '--android',
      '--ios',
    ]) {
      expect(help, removed).not.toContain(removed);
    }
    expect(help).not.toMatch(/capture-?report/i);

    // Kept out of the list, and each still answers its own help.
    for (const hidden of ['build', 'fingerprint', 'project', 'team', 'answer']) {
      expect(help, hidden).not.toMatch(row(hidden));
      expect(await helpOf(hidden), hidden).toContain(`Usage: sherlo ${hidden}`);
    }
    for (const command of ['test', 'build']) {
      expect(await helpOf(command), command).not.toContain('--build-cache');
    }
  });

  it('the devtools commands exist only with SHERLO_DEVTOOLS=1', async () => {
    const help = await helpOf();
    expect(help).not.toMatch(row('pose'));
    expect(help).not.toMatch(row('mask'));
    for (const command of ['pose', 'mask']) {
      const run = await sherlo(command);
      expect(run.exitCode, command).toBe(1);
      expect(run.output, command).toContain(`error: unknown command '${command}'`);
    }

    process.env.SHERLO_DEVTOOLS = '1';
    const openHelp = await helpOf();
    expect(openHelp).toMatch(row('pose'));
    expect(openHelp).toMatch(row('mask'));

    // A posed run has them too, so its own help can list them.
    const posed = path.join(world.root, 'help.pose.json');
    fs.writeFileSync(
      posed,
      JSON.stringify({
        pose: 1,
        argv: ['--help'],
        files: {},
        env: { SHERLO_DEVTOOLS: '1' },
        git: 'none',
        bundles: {},
        api: [],
        masks: {},
      })
    );
    const posedRun = await sherlo('pose', posed);
    expect(posedRun.output).toMatch(row('pose'));
    expect(posedRun.output).toMatch(row('mask'));
  });

  it('view takes a build or a branch, and the wait options only', async () => {
    const view = await helpOf('view');

    expect(view).toContain('--branch <name>');
    expect(view).toContain('--wait');
    expect(view).toContain('--wait-timeout <minutes>');
    expect(view).toContain('default: 45)');
    expect(view).toContain('--json');
    for (const absent of [
      'more pictures',
      '--metadata',
      '--token',
      '--android',
      '--dry-run',
      '--bundle-dir',
    ]) {
      expect(view, absent).not.toContain(absent);
    }

    const test = await helpOf('test');
    expect(test).toContain('more pictures');
    const gone = ['--metadata', '--dry-run', '--android', '--ios', '--no-build', '--token'];
    for (const absent of gone) {
      expect(test, absent).not.toContain(absent);
    }
  });

  it('a removed or wrong command or flag is refused', async () => {
    const refusals: [command: string, ...words: string[]][] = [
      ['test:standard --android app.apk', "error: unknown command 'test:standard'"],
      ['test:eas-update', "error: unknown command 'test:eas-update'"],
      ['test:eas-cloud-build', "error: unknown command 'test:eas-cloud-build'"],
      ['show-error', "error: unknown command 'show-error'"],
      ['capture-report', "error: unknown command 'capture-report'"],
      ['local-builds', "error: unknown command 'local-builds'"],
      ['expo-update', "error: unknown command 'expo-update'"],
      ['expo-cloud-builds', "error: unknown command 'expo-cloud-builds'"],
      ['test --android app.apk', 'no longer takes `--android` or `--ios`'],
      ['test --ios app.tar.gz', 'no longer takes `--android` or `--ios`'],
      ['test --token abc', 'no longer takes a token', 'SHERLO_TOKEN'],
      ['review 7 --approve-all --token abc', 'takes no token', 'npx sherlo login'],
      ['answer 7 --token abc', 'takes no token', 'then answer without'],
      ['test --platform windows', '`--platform` takes `android` or `ios`, not `windows`'],
      ['captur', '(Did you mean capture?)'],
    ];

    for (const [command, ...words] of refusals) {
      const run = await sherlo(...command.split(' '));

      expect(run.exitCode, command).toBe(1);
      for (const word of words) expect(run.output, command).toContain(word);
      expect(run.output, command).not.toContain('unknown option');
    }
  });

  it('sherlo test --no-build is an unknown option, with exit 1', async () => {
    const run = await sherlo('test', '--no-build');

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain("error: unknown option '--no-build'");
  });

  it('every command in the shipped guide is in help', async () => {
    const folder = path.join(__dirname, '../../skill');
    const references = fs.readdirSync(path.join(folder, 'references'));
    const guide = ['SKILL.md', ...references.map((name) => `references/${name}`)]
      .map((file) => fs.readFileSync(path.join(folder, file), 'utf8'))
      .join('\n');
    const named = [...new Set([...guide.matchAll(/\bsherlo ([a-z][a-z-]*)/g)].map((m) => m[1]))];
    const help = await helpOf();

    expect(named.length).toBeGreaterThan(0);
    for (const command of named) {
      expect(help, command).toMatch(new RegExp(`^\\s+${command}\\b`, 'm'));
    }
  });

  it('management commands take a name flag, never a positional', async () => {
    for (const noun of ['project', 'team']) {
      for (const verb of ['create', 'list']) {
        const help = await helpOf(noun, verb);

        // A positional would be named on this line.
        expect(help).toMatch(new RegExp(`^Usage: sherlo ${noun} ${verb} \\[options\\]$`, 'm'));
        if (verb === 'create') expect(help).toContain('--name <');
      }
    }
  });

  it('the exit code and the failure record follow the command', async () => {
    // Starting the error reporter is the first thing a command does: here it fails.
    async function exitCodeOfFailure(failure: Error) {
      sentry.init.mockImplementation(() => {
        throw failure;
      });
      const run = await sherlo('logout');
      sentry.init.mockReset();
      return run.exitCode;
    }
    const fileError = Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' });
    expect(await exitCodeOfFailure(fileError)).toBe(1);
    expect(await exitCodeOfFailure(Object.assign(new Error('timed out'), { code: 3 }))).toBe(3);
    expect(await exitCodeOfFailure(new Error('plain'))).toBe(1);

    process.env.SHERLO_DEVTOOLS = '1';

    /** Runs a command, ends its process, and gives the command the project's record names. */
    async function recordedAfter(...args: string[]): Promise<string | undefined> {
      fs.rmSync('.sherlo', { recursive: true, force: true });
      const endings: ((exitCode: number) => void)[] = [];
      const realOnce = process.once.bind(process);
      const catchExit = (event: string, handler: never) => {
        if (event !== 'exit') return realOnce(event, handler);
        endings.push(handler);
        return process;
      };
      const once = vi.spyOn(process, 'once').mockImplementation(catchExit as never);
      await sherlo(...args);
      once.mockRestore();
      for (const end of endings) end(0);
      if (!fs.existsSync('.sherlo/last-command.json')) return undefined;
      return JSON.parse(fs.readFileSync('.sherlo/last-command.json', 'utf8')).command;
    }
    expect(await recordedAfter('logout')).toBe('logout');
    // Feedback never replaces the record it reports.
    expect(await recordedAfter('feedback', '--dry-run')).toBeUndefined();
    expect(await recordedAfter('pose', 'missing.pose.json')).toBeUndefined();
    expect(await recordedAfter('mask')).toBeUndefined();
  });

  it('only `test` has no time limit', async () => {
    // `test` waits for a run as long as it takes; the other commands give up after 30 minutes.
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const commandTimeouts = () => timers.mock.calls.filter(([, ms]) => ms === 30 * 60 * 1000);
    await sherlo('test', '--platform', 'windows');
    expect(commandTimeouts()).toHaveLength(0);
    await sherlo('suggest', '--json');
    expect(commandTimeouts()).toHaveLength(1);
  });

  it('sherlo build needs no token and calls no server', async () => {
    world.project(
      {
        'sherlo.config.json': JSON.stringify({ devices: [{ id: 'pixel.7' }, { id: 'iphone.15' }] }),
        'android/gradle.properties': '',
        'ios/Podfile': '',
      },
      { gradlew: true }
    );
    process.env.SHERLO_TOKEN = '';
    // Only a Mac builds an iOS app, and this test runs on Linux too.
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' });
    onTestFinished(() => {
      Object.defineProperty(process, 'platform', platform);
    });
    const apkFolder = 'app/build/outputs/apk/release';
    const javaHome = path.join(world.root, 'jdk');
    process.env.JAVA_HOME = javaHome;
    world.programs.placeIn(path.join(javaHome, 'bin'), 'java');
    world.programs.on('java', { stderr: 'openjdk version "17.0.1"' });
    world.programs.on('gradlew', {
      writes: [
        {
          path: `${apkFolder}/output-metadata.json`,
          content: JSON.stringify({ elements: [{ outputFile: 'app-release.apk' }] }),
        },
        { path: `${apkFolder}/app-release.apk`, content: 'apk' },
      ],
    });
    world.programs.on('pod');
    world.programs.on('xcodebuild');
    world.programs.on('xcodebuild', {
      argsInclude: ['-list'],
      stdout: JSON.stringify({ workspace: { schemes: ['MyApp'] } }),
    });

    const run = await sherlo('build', '--build-cache', path.join(world.root, 'cache'));

    expect(run.output).not.toContain('SHERLO_TOKEN');
    expect(world.programs.calls('gradlew').length).toBeGreaterThan(0);
    expect(world.programs.calls('xcodebuild').length).toBeGreaterThan(0);
    expect(world.service.requests()).toEqual([]);
  });

  it('offers no library entry: it is run, never imported', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')
    );
    expect(manifest.main).toBeUndefined();
    expect(manifest.types).toBeUndefined();
    expect(manifest.exports).toEqual({ './package.json': './package.json' });
  });

  it('greets a web app elsewhere by what its --projectRoot holds', async () => {
    vi.stubEnv('SKIP_INTRO', '');
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    world.terminal({ isTTY: true });
    world.project({ 'web/package.json': { dependencies: { '@sherlo/web': '1.0.0' } } });

    const run = await sherlo('view', '7', '--projectRoot', 'web');
    expect(run.output).toContain(WEB_INTRO_TAGLINE);
    expect(run.output).not.toContain(INTRO_TAGLINE);
  });

  describe('scenes by the team flag', () => {
    beforeEach(() => {
      world.project({
        'sherlo.config.json': '{"projectId":"k3j9x2ab/1"}',
        'src/screens/Home.tsx':
          "import React, { useState } from 'react';\n" +
          'export default function Home() {\n' +
          '  const [open, setOpen] = useState(false);\n' +
          '  return <div onClick={() => setOpen(!open)}>{open ? <p>Home</p> : null}</div>;\n' +
          '}\n',
      });
      world.savedLogins({ [world.service.url]: { token: 't', email: 'a@b.c' } });
    });

    const teamAnswers = (scenes: boolean) =>
      world.service.answer('listTeams', [
        { id: 'k3j9x2ab', name: 'T', role: 'owner', projectsCount: 1, featureFlags: { scenes } },
      ]);

    it('with scenes off, open and capture list no scene option', async () => {
      teamAnswers(false);
      for (const command of ['open', 'capture']) {
        const help = await helpOf(command);

        expect(help, command).toContain('--story');
        expect(help, command).not.toMatch(/scene|--png/i);
      }
    });

    it('the top-level help says nothing of scenes or web apps, and asks nobody', async () => {
      const help = await helpOf();

      expect(help).toContain('`--story` puts the app you are running on that story');
      expect(help).not.toMatch(/scene|web app/i);
      expect(world.service.requests()).toEqual([]);
    });

    it('with scenes on, open lists --scene and capture lists its scene options', async () => {
      teamAnswers(true);
      const open = await helpOf('open');
      expect(open).toContain('`--scene` starts the app fresh on that scene');
      expect(open).toMatch(/^ +--scene /m);

      const capture = await helpOf('capture');
      for (const option of ['--scene', '--all-scenes', '--discover', '--png']) {
        expect(capture, option).toContain(option);
      }
    });

    it('with scenes off, suggest proposes no scene rows', async () => {
      async function proposedKinds(): Promise<string[]> {
        const { output } = await sherlo('suggest', '--json');
        return JSON.parse(output).items.map((item: { kind: string }) => item.kind);
      }

      teamAnswers(true);
      expect(await proposedKinds()).toContain('scene');

      forgetScenesFlag();
      teamAnswers(false);
      expect(await proposedKinds()).toEqual(['story']);
    });
  });
});
