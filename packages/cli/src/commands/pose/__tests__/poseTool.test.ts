/**
 * WHAT A PERSON CAN RELY ON WHEN THEY RUN `sherlo pose`: a posed run answers only what its
 * document scripts, takes no real time, touches nothing on the machine and leaves the process as it
 * found it. The committed screens themselves are held by ./catalogue.test.ts.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Command } from 'commander';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import stripAnsi from '../../../helpers/stripAnsi';
import { EXIT_TIMEOUT } from '../../../helpers/exitCodes';
import type { CommandPose } from '../../../seams/commandPose';
import { liveSavedLogins } from '../../../seams/savedLogins';
import { liveWorkstation } from '../../../seams/workstation';
import { POSES_ROOT, castText, catalogue, pose, readPoseDocument, runPose } from '..';
import { poseNamed as initPoseNamed } from './support/initPoses';

/** Every program this process was asked to start. None really starts. */
const { started } = vi.hoisted(() => ({ started: [] as string[] }));

vi.mock('child_process', async (importOriginal) => {
  const real = await importOriginal<typeof import('child_process')>();
  const refuse = (program: string): never => {
    started.push(program);
    throw new Error('this test starts no program');
  };
  const exec = (command: string, ...rest: unknown[]) => {
    started.push(command);
    const done = rest.find((argument) => typeof argument === 'function') as (
      ...result: unknown[]
    ) => void;
    process.nextTick(done, null, '', '');
    return {};
  };
  const faked = {
    exec,
    execFile: refuse,
    execFileSync: refuse,
    execSync: refuse,
    spawn: refuse,
    spawnSync: refuse,
  };

  return { ...real, ...faked, default: { ...real, ...faked } };
});

/** Every `sherlo.config.json` written. The write still happens, into the posed folder. */
const { configFilesWritten } = vi.hoisted(() => ({ configFilesWritten: [] as string[] }));

vi.mock('fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('fs/promises')>();
  const writeFile: typeof real.writeFile = (file, ...rest) => {
    if (String(file).endsWith('sherlo.config.json')) configFilesWritten.push(String(file));
    return real.writeFile(file, ...rest);
  };

  return { ...real, default: { ...real, writeFile }, writeFile };
});

/** Whether anything put the real keyboard into raw mode, which is how reading it begins. */
let rawModeSet = false;
const rawModeBefore = Object.getOwnPropertyDescriptor(process.stdin, 'setRawMode');
Object.defineProperty(process.stdin, 'setRawMode', {
  value: () => {
    rawModeSet = true;
    return process.stdin;
  },
  configurable: true,
  writable: true,
});

const folders: string[] = [];
function freshFolder(): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pose-tool-'));
  folders.push(folder);
  return folder;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  started.length = 0;
  configFilesWritten.length = 0;
  rawModeSet = false;
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

afterAll(() => {
  if (rawModeBefore) Object.defineProperty(process.stdin, 'setRawMode', rawModeBefore);
  else delete (process.stdin as unknown as Record<string, unknown>).setRawMode;
});

const poseFile = (name: string): string => path.join(POSES_ROOT, `${name}.pose.json`);
const committedPose = (name: string): CommandPose =>
  readPoseDocument(fs.readFileSync(poseFile(name), 'utf8'));

/** A pose of a command line of its own, with nothing scripted beyond what `rest` says. */
const barePose = (argv: string[], rest: Partial<CommandPose> = {}): CommandPose => ({
  pose: 1,
  argv,
  files: { 'sherlo.config.json': { devices: [{ id: 'pixel.7', osVersion: '13' }] } },
  env: { SHERLO_TOKEN: 'posetokenposetokenposetokenpose1tm0000017' },
  git: 'none',
  bundles: {},
  api: [],
  masks: {},
  ...rest,
});

/** Adds a command named `probe`, so a pose can run code of the test's own as its command. */
const probe = (action: () => unknown) => (program: Command) => {
  program.command('probe').action(async () => {
    await action();
  });
};

/** A colour escape, and the escapes that move the cursor or clear a line. */
// eslint-disable-next-line no-control-regex
const COLOUR_CODE = /\x1b\[[0-9;]*m/;
// eslint-disable-next-line no-control-regex
const CURSOR_MOVE = /\x1b\[[0-9;?]*[A-HJKhl]/;

const STREAM_PROPERTIES = [
  'isTTY',
  'columns',
  'cursorTo',
  'clearLine',
  'moveCursor',
  'clearScreenDown',
] as const;

/** What one stream says of itself right now. */
const whatTheStreamSays = (stream: NodeJS.WriteStream): Record<string, unknown> =>
  Object.fromEntries(
    STREAM_PROPERTIES.map((name) => [name, (stream as unknown as Record<string, unknown>)[name]])
  );

describe('sherlo pose answers only what the pose scripts', () => {
  it('a call the pose does not script is refused', async () => {
    const unscripted = await runPose(barePose(['view', '7']));

    expect(unscripted.refusals).toHaveLength(1);
    expect(unscripted.refusals[0].call).toBe('getBuildStatus');
    expect(unscripted.refusals[0].problem).toContain('scripts no further calls');
    // The screen printed before the call is kept, and nothing that needed its answer follows.
    expect(unscripted.screen).toContain('Make sure your mobile app looks perfect on every device');
    expect(unscripted.screen).not.toContain('Test 7');
    expect(unscripted.exitCode).toBe(1);

    // The same call with other arguments than the command made it with.
    const otherArguments = await runPose({
      ...committedPose('view/finished-no-changes'),
      api: [{ call: 'getBuildStatus', with: { buildIndex: 8 }, answer: { runStatus: 'finished' } }],
    });

    expect(otherArguments.refusals).toHaveLength(1);
    expect(otherArguments.refusals[0].problem).toContain('`buildIndex` = 8');
  });

  it('a push with no posed push is refused before any binary is read', async () => {
    const { push: _unstated, ...withoutPush } = committedPose(
      'test/push-android-first-build-review-required'
    );
    const { refusals, screen } = await runPose(withoutPush);

    expect(refusals.map(({ call }) => call)).toEqual(['readBinary']);
    expect(refusals[0].problem).toContain('states no `push`');
    expect(screen).not.toContain('uploading build');
  });

  it('a wait ends when its script runs out', async () => {
    const { refusals, exitCode } = await runPose(
      barePose(['view', '7', '--wait'], {
        // One read is answered: the test is running. The next is not.
        api: [
          { call: 'getBuildStatus', with: { buildIndex: 7 }, answer: { runStatus: 'inProgress' } },
        ],
      })
    );

    expect(refusals[0].call).toBe('getBuildStatus');
    expect(exitCode).not.toBe(0);
  });

  it('a scene capture that stops while waiting stops at the phone', async () => {
    const { capture: _unstated, ...stillCapturing } = committedPose('capture/scene-captured');
    const { screen, exitCode, refusals } = await runPose({
      ...stillCapturing,
      stopsWhileWaiting: true,
    });

    expect(refusals).toEqual([]);
    expect(exitCode).toBeNull();
    expect(screen).not.toContain('captured');
  });

  it('a posed wait does not sleep real time', async () => {
    const startedAt = Date.now();

    const { screen, exitCode, refusals, unusedCalls } = await runPose(
      committedPose('test/wait-runs-out')
    );

    expect(screen).toContain('! Stopped waiting after <WAIT_MINUTES> minute.');
    expect(exitCode).toBe(EXIT_TIMEOUT);
    // The one scripted "still running" answer was read once, and no read past the deadline.
    expect(refusals).toEqual([]);
    expect(unusedCalls).toEqual([]);
    // A run that sat out one real 15 second poll would be far past this.
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });
});

describe('sherlo pose and the machine it runs on', () => {
  it('leaves this process exactly as it found it', async () => {
    const snapshot = () => ({
      env: { ...process.env },
      argv: [...process.argv],
      workingFolder: process.cwd(),
      console: globalThis.console,
      stdout: [process.stdout.write, whatTheStreamSays(process.stdout)],
      stderr: [process.stderr.write, whatTheStreamSays(process.stderr)],
    });
    const before = snapshot();

    for (const terminal of [true, false]) {
      await runPose(committedPose('test/refusal-token-malformed'), { terminal });

      expect(snapshot()).toEqual(before);
    }
  });

  it('--no-terminal prints as a pipe, coloured only when the pose forces it', async () => {
    const loggedIn = committedPose('login/logged-in');
    const seen: Array<Record<string, unknown>> = [];

    await runPose(loggedIn, {
      terminal: false,
      addMoreCommands: () => {
        seen.push(whatTheStreamSays(process.stdout), whatTheStreamSays(process.stderr));
      },
    });
    const onAPipe = await runPose(loggedIn, { terminal: false });
    const onATerminal = await runPose(loggedIn, { terminal: true });
    const forced = await runPose(
      { ...loggedIn, env: { ...loggedIn.env, FORCE_COLOR: '1' } },
      { terminal: false }
    );

    const pipe = Object.fromEntries(STREAM_PROPERTIES.map((name) => [name, undefined]));
    expect(seen).toEqual([
      { ...pipe, isTTY: false },
      { ...pipe, isTTY: false },
    ]);
    expect(onAPipe.screen).toContain('Logged in as <USER_EMAIL>');
    expect(onAPipe.screen).not.toMatch(COLOUR_CODE);
    expect(onAPipe.screen).not.toMatch(CURSOR_MOVE);
    expect(onATerminal.screen).toMatch(COLOUR_CODE);
    expect(forced.screen).toMatch(COLOUR_CODE);
  });

  it('a posed login touches nothing on this machine', async () => {
    const loginFilesTouched = watchSavedLoginFiles();
    const loginAndLogoutPoses = catalogue().filter(
      ({ name }) => name.startsWith('login/') || name.startsWith('logout/')
    );
    expect(loginAndLogoutPoses.map(({ name }) => name)).toEqual([
      'login/already-logged-in',
      'login/cancelled',
      'login/expired',
      'login/logged-in',
      'login/no-browser',
      'login/waiting',
      'logout/ended',
      'logout/not-logged-in',
      'logout/service-unreachable',
    ]);
    const setups = ['first-setup', 'second-setup'].map(initPoseNamed);

    for (const posed of [
      ...loginAndLogoutPoses.map(({ posePath }) =>
        readPoseDocument(fs.readFileSync(posePath, 'utf8'))
      ),
      ...setups,
    ]) {
      const { refusals } = await runPose(posed);
      expect(refusals).toEqual([]);
    }

    // No browser, keychain or package manager was started, no saved login was read or written,
    // and nothing asked the keyboard a question.
    expect(started).toEqual([]);
    expect(loginFilesTouched).toEqual([]);
    expect(rawModeSet).toBe(false);

    // An install the pose does not answer is a refusal, never a real package manager.
    const { workstation: _unanswered, ...noInstalls } = initPoseNamed('first-setup');
    const { refusals } = await runPose(noInstalls);

    expect(refusals.map(({ call }) => call)).toContain('addPackage');
    expect(started).toEqual([]);
  });

  it('CONTROL: the watch sees a real install and a real saved-login read', async () => {
    const loginFilesTouched = watchSavedLoginFiles();
    vi.stubEnv('XDG_CONFIG_HOME', path.join(freshFolder(), '.config'));
    vi.stubEnv('SHERLO_SAVED_LOGIN_STORE', 'file');

    await liveWorkstation.addPackage({
      packageSpec: '@sherlo/react-native-storybook',
      command: 'yarn add @sherlo/react-native-storybook',
      projectRoot: '/nowhere',
    });
    liveSavedLogins.read('https://service.example');

    expect(started).toEqual(['yarn add @sherlo/react-native-storybook']);
    expect(loginFilesTouched.length).toBeGreaterThan(0);
  });
});

describe('what a posed run shows', () => {
  it('names the two next steps after a first run', async () => {
    const secondStep = 'Run Sherlo on every pull request';
    const projectPage = 'https://<WEB_APP_HOST>/project?t=<TEAM_ID>&p=7';
    const suggests = committedPose('test/staged-suggests-pull-requests');

    const inATerminal = await runPose(suggests, { terminal: true });
    const inALog = await runPose(suggests, { terminal: false });
    // The service does not say whether this project has a CI token.
    const tokenUnknown = await runPose(committedPose('test/staged-reuses-no-wait'), {
      terminal: true,
    });

    expect(inATerminal.screen).toContain('Next steps');
    expect(inATerminal.screen).toContain(secondStep);
    expect(inATerminal.screen).toContain(projectPage);
    expect(inALog.screen).toContain('Next step');
    expect(inALog.screen).not.toContain(secondStep);
    expect(inALog.screen).not.toContain(projectPage);
    expect(tokenUnknown.screen).not.toContain(secondStep);
  });

  it('a played pose keeps its posed times', async () => {
    const spinnerLine = 'Waiting for you to click Authorize...';
    const played = await runPose(committedPose('login/logged-in'), {
      terminal: true,
      play: 'unused.cast',
    });
    const frames = played.chunks.filter(({ data }) => data.includes(spinnerLine));
    expect(frames.map(({ atMs }) => atMs)).toEqual([2000, 4000, 6000, 8000]);

    // A wait for a browser, a file or the bundler takes the time it really takes.
    let waitedMs = 0;
    await runPose(barePose(['probe']), {
      terminal: true,
      play: 'unused.cast',
      addMoreCommands: probe(async () => {
        const startedAt = Date.now();
        await new Promise((resolve) => setTimeout(resolve, 40));
        waitedMs = Date.now() - startedAt;
      }),
    });
    expect(waitedMs).toBeGreaterThanOrEqual(35);

    // A run that fails still writes its recording, into a folder it makes.
    const folder = freshFolder();
    const document = path.join(folder, 'failing.pose.json');
    fs.writeFileSync(document, JSON.stringify(barePose(['probe'])));
    const castFile = path.join(folder, 'missing', 'folder', 'failed.cast');
    const exits: number[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation(((_text: string, done?: () => void) => {
      done?.();
      return true;
    }) as typeof process.stdout.write);
    vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      exits.push(code ?? 0);
    }) as typeof process.exit);

    await pose(document, {
      terminal: true,
      play: castFile,
      addMoreCommands: probe(() => {
        console.log('about to fail');
        process.exit(3);
      }),
    });
    vi.restoreAllMocks();

    expect(exits[0]).toBe(3);
    expect(castText(fs.readFileSync(castFile, 'utf8'))).toBe('about to fail\n');
  });

  it('a recording never holds a masked value', async () => {
    const played = await runPose(barePose(['probe'], { masks: { '<KEY>': 'key-4f9a-77c1' } }), {
      terminal: true,
      play: 'unused.cast',
      // The value arrives split over two writes.
      addMoreCommands: probe(() => {
        process.stdout.write('the key is key-4f');
        process.stdout.write('9a-77c1 and nothing else\n');
      }),
    });

    const recorded = played.chunks.map(({ data }) => data).join('');
    expect(recorded).toBe('the key is <KEY> and nothing else\n');
    expect(played.screen).toBe(recorded);
  });

  it('setup on a stock project and again on a set up one', async () => {
    const first = await runPose(initPoseNamed('first-setup'));
    const firstScreen = stripAnsi(first.screen);

    expect(firstScreen).toContain('Created config');
    expect(firstScreen).toMatch(/Updated Metro config +metro\.config\.js\n/);
    expect(firstScreen).not.toContain('Press Enter');
    expect(firstScreen).toContain('npx sherlo test');
    expect(configFilesWritten).toEqual([expect.stringMatching(/[/\\]sherlo\.config\.json$/)]);
    expect(first.exitCode).toBe(0);

    configFilesWritten.length = 0;
    const second = await runPose(initPoseNamed('second-setup'));
    const secondScreen = stripAnsi(second.screen);

    expect(secondScreen).toMatch(/Installed Sherlo +<SHERLO_VERSION> \(already done\)/);
    expect(secondScreen).toMatch(/Created config +sherlo\.config\.json \(already done\)/);
    expect(secondScreen).toMatch(/Updated Metro config +metro\.config\.js \(already done\)/);
    expect(configFilesWritten).toEqual([]);
    expect(second.exitCode).toBe(0);
  });

  it('setup refuses when the React Native version cannot be read', async () => {
    // node_modules/react-native/package.json says "0.88": no patch number to compare.
    const { screen, exitCode } = await runPose(initPoseNamed('installed-version-unparseable'));

    expect(stripAnsi(screen)).not.toContain('UNEXPECTED ERROR');
    expect(stripAnsi(screen)).toContain(
      [
        "ERROR: Can't read react-native's version (0.88)",
        '',
        'A version needs three numbers (major.minor.patch).',
        '',
        'Delete the node_modules/react-native folder, then reinstall and run setup again:',
        '  yarn install',
        '  npx sherlo init',
      ].join('\n')
    );
    expect(exitCode).toBe(1);
  });

  it('the example stories step names no folder', async () => {
    // One app keeps its code in src/, one Expo Router app keeps its routes in app/.
    for (const name of ['first-setup', 'first-setup-expo-router-app-folder']) {
      const screen = stripAnsi((await runPose(initPoseNamed(name))).screen);

      expect(screen).toContain(
        'Set "stories" in .rnstorybook/main.ts to the folders your stories are in.'
      );
      expect(screen).not.toContain("['../src']");
      expect(screen).not.toContain("'../*.stories.?(ts|tsx|js|jsx)'");
    }
  });
});

/** The saved-login files read, written or removed from here on. */
function watchSavedLoginFiles(): string[] {
  const touched: string[] = [];
  const savedLoginFolder = /[\\/]\.config[\\/]sherlo[\\/]/;

  for (const act of ['readFileSync', 'writeFileSync', 'rmSync'] as const) {
    const real = fs[act] as (...args: unknown[]) => unknown;
    vi.spyOn(fs, act).mockImplementation(((...args: unknown[]) => {
      if (savedLoginFolder.test(String(args[0]))) touched.push(String(args[0]));
      return real(...args);
    }) as never);
  }

  return touched;
}
