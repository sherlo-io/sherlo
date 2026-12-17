/**
 * THE CLI'S PUBLIC COMMAND SURFACE - what `sherlo --help` lists and what an
 * unknown command is answered with.
 *
 * `test:standard` and `test:eas-update` were removed when `sherlo test` became
 * the one testing command (`sherlo test --android/--ios` is the former, and
 * every run now ships fresh JS, which was the latter's only job). These cases
 * pin that removal at the entry point: the program is built the way `start()`
 * builds it and parsed against real argv, so a command quietly re-registered
 * reds here. The words under each command come from ../commandDescriptions.ts.
 *
 * Commander answers an unknown command by printing
 * `error: unknown command '<name>'` on stderr and exiting 1; `--help` prints the
 * command list on stdout and exits 0. Both exits are intercepted, since a real
 * `process.exit` would end the test runner.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../helpers/reporting', () => ({
  default: {
    init: vi.fn(),
    setContext: vi.fn(),
    setTag: vi.fn(),
    addBreadcrumb: vi.fn(),
    captureException: vi.fn(),
    flush: vi.fn().mockResolvedValue(true),
  },
}));

// The record's exit handler would write into this folder when the worker ends, beside other files.
vi.mock('../helpers/lastCommandRecord', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/lastCommandRecord')>()),
  recordLastCommand: vi.fn(),
}));

// Counts the commands that took the 30-minute command timeout; the real wrapper still runs.
const timedCommands = vi.hoisted(() => ({ count: 0 }));
vi.mock('../helpers/withCommandTimeout', async (importOriginal) => {
  const original = await importOriginal<typeof import('../helpers/withCommandTimeout')>();
  return {
    ...original,
    default: ((commandFn: never) => {
      timedCommands.count += 1;
      return original.default(commandFn);
    }) as typeof original.default,
  };
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import { COMMAND_DESCRIPTION } from '../commandDescriptions';
import { forgetScenesFlag } from '../helpers/scenesFlag';
import { installProjectFiles } from '../seams/projectFiles';
import { installSavedLogins, liveSavedLogins } from '../seams/savedLogins';
import { installServerCalls, liveServerCalls } from '../seams/serverCalls';
import start from '../start';
class ExitSignal extends Error {
  constructor(public readonly code: number | undefined) {
    super(`process.exit(${code})`);
  }
}

let stdout: string;
let stderr: string;
let exitCodes: (number | undefined)[];
const originalArgv = process.argv;

beforeEach(() => {
  stdout = '';
  stderr = '';
  exitCodes = [];
  vi.spyOn(process.stdout, 'write').mockImplementation(((
    chunk: string | Uint8Array,
    done?: () => void
  ) => {
    stdout += String(chunk);
    done?.();
    return true;
  }) as never);
  vi.spyOn(process.stderr, 'write').mockImplementation(((
    chunk: string | Uint8Array,
    done?: () => void
  ) => {
    stderr += String(chunk);
    done?.();
    return true;
  }) as never);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
    exitCodes.push(code);
    throw new ExitSignal(code);
  }) as never);
});

afterEach(() => {
  process.argv = originalArgv;
  vi.restoreAllMocks();
});

/**
 * Runs the CLI over `args`. Commander ends both a help display and an unknown
 * command with `process.exit`, which the mock above turns into a thrown
 * ExitSignal; `start()` catches it and exits again, so the settled promise is
 * always a rejection carrying that signal. The FIRST recorded exit code is
 * commander's own verdict.
 */
async function runCli(...args: string[]): Promise<number | undefined> {
  process.argv = ['node', 'sherlo', ...args];
  await start().catch(() => undefined);
  return exitCodes[0];
}

describe('sherlo --help', () => {
  it('lists test, build and eas-build-on-complete, and no removed command', async () => {
    const exitCode = await runCli('--help');

    expect(exitCode).toBe(0);
    expect(stdout).toMatch(/^\s+test\b/m);
    expect(stdout).toMatch(/^\s+eas-build-on-complete\b/m);
    for (const removedCommand of [
      'test:standard',
      'test:eas-update',
      'test:eas-cloud-build',
      'show-error',
    ]) {
      expect(stdout, removedCommand).not.toContain(removedCommand);
    }

    // `build` is registered but kept out of the list (the next case), so it answers its own help.
    stdout = '';
    expect(await runCli('build', '--help')).toBe(0);
    expect(stdout).toContain('Usage: sherlo build');
  });

  it('the help lists suggest and preview, and no captureReport', async () => {
    await runCli('--help');

    expect(stdout).toMatch(/^\s+suggest\b/m);
    expect(stdout).toMatch(/^\s+preview\b/m);
    expect(stdout).not.toMatch(/capture-?report/i);
  });

  it('keeps build, bundle, --build-cache, fingerprint, project and team out of --help', async () => {
    await runCli('--help');
    for (const hiddenCommand of ['build', 'bundle', 'fingerprint', 'project', 'team']) {
      expect(stdout, hiddenCommand).not.toMatch(new RegExp(`^ {2}${hiddenCommand}\\b`, 'm'));
    }

    // Each still works: it answers its own help instead of "unknown command".
    for (const hiddenCommand of ['bundle', 'fingerprint', 'project', 'team']) {
      stdout = '';
      expect(await runCli(hiddenCommand, '--help'), hiddenCommand).toBe(0);
      expect(stdout, hiddenCommand).toContain(`Usage: sherlo ${hiddenCommand}`);
    }

    for (const command of ['test', 'build']) {
      stdout = '';
      await runCli(command, '--help');
      expect(stdout, command).not.toContain('--build-cache');
    }
  });

  it('the bundle help describes the command and offers its four flags', async () => {
    expect(await runCli('bundle', '--help')).toBe(0);

    expect(stdout).toContain(COMMAND_DESCRIPTION.bundle.split('\n')[0]);
    for (const flag of [
      '--platform <platform>',
      '--out <dir>',
      '--config <path>',
      '--projectRoot <path>',
    ]) {
      expect(stdout, flag).toContain(flag);
    }
    // The kept bundles work, and stay out of the help, as the local build cache does.
    expect(stdout).not.toContain('--keep-bundles');
  });

  it('offers no app build paths: `sherlo test` builds the app itself', async () => {
    await runCli('--help');

    expect(stdout).not.toContain('--android');
    expect(stdout).not.toContain('--ios');
  });

  it('offers no --token on sherlo test or sherlo view: a push takes SHERLO_TOKEN or the login', async () => {
    for (const command of ['test', 'view']) {
      stdout = '';
      await runCli(command, '--help');

      expect(stdout, command).not.toContain('--token');
    }
  });

  it("view help names its own wait deadline, not the test's picture rule", async () => {
    await runCli('view', '--help');
    expect(stdout).toContain('--wait-timeout <minutes>');
    expect(stdout).toContain('default: 45)');
    expect(stdout).not.toContain('more pictures');

    stdout = '';
    await runCli('test', '--help');
    expect(stdout).toContain('more pictures');
  });

  it('lists `view`, with its build as an OPTIONAL positional', async () => {
    // Optional at the parser so the command can refuse in its own words and say
    // why there is no default yet - see commands/view.
    const exitCode = await runCli('--help');

    expect(exitCode).toBe(0);
    // Commander renders a subcommand as `<name> [options] <args>`, so the
    // argument is asserted on the same line rather than immediately after.
    expect(stdout).toMatch(/^\s+view\b.*\[build\]/m);
  });
});

describe('sherlo view --help', () => {
  it('takes the wait flags and --json, and none of the test-only options', async () => {
    const exitCode = await runCli('view', '--help');

    expect(exitCode).toBe(0);
    expect(stdout).toContain('--wait');
    expect(stdout).toContain('--wait-timeout');
    expect(stdout).toContain('--json');

    // The record is `--json`, as on `gh`; the old name is gone, with no alias (it never shipped).
    expect(stdout).not.toContain('--metadata');

    // Sherlo 3 takes the credential from SHERLO_TOKEN or the login, never from a flag.
    expect(stdout).not.toContain('--token');

    // `view` opens nothing, so nothing about building or bundling belongs on it.
    expect(stdout).not.toContain('--android');
    expect(stdout).not.toContain('--dry-run');
    expect(stdout).not.toContain('--bundle-dir');
  });

  it('does NOT offer --branch, because no read behind it exists', async () => {
    // An option that always refuses is a worse surface than an absent one. The
    // gap is recorded in commands/view's header, not promised in --help.
    await runCli('view', '--help');

    expect(stdout).not.toContain('--branch');
  });
});

describe('sherlo test --help', () => {
  it('does not offer --metadata: npx sherlo view <n> --json is the one read-back', async () => {
    const exitCode = await runCli('test', '--help');

    expect(exitCode).toBe(0);
    expect(stdout).not.toContain('--metadata');
  });

  it('does not offer --dry-run: the preview is gone', async () => {
    await runCli('test', '--help');

    expect(stdout).not.toContain('--dry-run');
  });

  it('lists neither --android nor --ios', async () => {
    await runCli('test', '--help');

    expect(stdout).not.toContain('--android');
    expect(stdout).not.toContain('--ios');
  });

  it('does not offer --no-build: every CI job runs sherlo test and builds what it needs', async () => {
    await runCli('test', '--help');

    expect(stdout).not.toContain('--no-build');
  });
});

describe('--no-build', () => {
  it('sherlo test --no-build is an unknown option, with exit 1', async () => {
    // No Sherlo 2 CLI had the flag, so commander's own answer is enough.
    const exitCode = await runCli('test', '--no-build');

    expect(exitCode).toBe(1);
    expect(stderr).toContain("error: unknown option '--no-build'");
  });
});

describe('a Sherlo 2 app build path', () => {
  it.each([
    ['--android', 'app.apk'],
    ['--ios', 'app.tar.gz'],
  ])('`sherlo test %s <path>` is refused in words, with exit 1', async (flag, buildPath) => {
    const exitCode = await runCli('test', flag, buildPath);

    expect(exitCode).toBe(1);
    expect(stderr).not.toContain('unknown option');
    expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain(
      'no longer takes `--android` or `--ios`'
    );
  });
});

describe('the command timeout', () => {
  it('sherlo test runs without the command timeout', async () => {
    timedCommands.count = 0;
    await runCli('test', '--platform', 'windows');
    expect(timedCommands.count).toBe(0);

    // A command that keeps the timeout does take it, so the zero above means something.
    const emptyFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-timeout-'));
    await runCli('suggest', '--dir', emptyFolder, '--json');
    fs.rmSync(emptyFolder, { recursive: true, force: true });
    expect(timedCommands.count).toBe(1);
  });
});

describe('a Sherlo 2 token on the command line', () => {
  it('`sherlo test --token <token>` is refused in words, with exit 1, naming the two that remain', async () => {
    const exitCode = await runCli('test', '--token', 'abc');

    expect(exitCode).toBe(1);
    expect(stderr).not.toContain('unknown option');
    const printed = vi.mocked(console.error).mock.calls.flat().join('\n');
    expect(printed).toContain('no longer takes a token');
    expect(printed).toContain('SHERLO_TOKEN');
  });
});

describe('a `--platform` that is neither android nor ios', () => {
  it('`sherlo test --platform windows` is refused in words, with exit 1', async () => {
    const exitCode = await runCli('test', '--platform', 'windows');

    expect(exitCode).toBe(1);
    expect(vi.mocked(console.error).mock.calls.flat().join('\n')).toContain(
      '`--platform` takes `android` or `ios`, not `windows`'
    );
  });
});

describe('a removed command', () => {
  it.each(['test:standard', 'test:eas-update', 'test:eas-cloud-build', 'show-error'])(
    '`sherlo %s` is answered with commander`s unknown-command error and exit 1',
    async (removedCommand) => {
      const exitCode = await runCli(removedCommand, '--android', 'app.apk');

      expect(exitCode).toBe(1);
      expect(stderr).toContain(`error: unknown command '${removedCommand}'`);
    }
  );

  it('an unknown command exits non-zero and names the nearest known command', async () => {
    const exitCode = await runCli('captur');

    expect(exitCode).toBe(1);
    expect(stderr).toContain("error: unknown command 'captur'");
    expect(stderr).toContain('(Did you mean capture?)');
  });

  it('a removed command such as capture-report is unknown', async () => {
    const exitCode = await runCli('capture-report');

    expect(exitCode).toBe(1);
    expect(stderr).toContain("error: unknown command 'capture-report'");
  });

  it('every command the shipped guide names is listed in the help', async () => {
    const guide = fs.readFileSync(path.join(__dirname, '..', '..', 'skill', 'SKILL.md'), 'utf8');
    const named = [...new Set([...guide.matchAll(/\bsherlo ([a-z][a-z-]*)/g)].map((m) => m[1]))];
    await runCli('--help');

    expect(named.length).toBeGreaterThan(0);
    for (const command of named) {
      expect(stdout, command).toMatch(new RegExp('^\\s+' + command + '\\b', 'm'));
    }
  });

  it.each(['local-builds', 'expo-update', 'expo-cloud-builds'])(
    'the hidden alias `%s` of a removed command is gone with it',
    async (alias) => {
      const exitCode = await runCli(alias);

      expect(exitCode).toBe(1);
      expect(stderr).toContain(`error: unknown command '${alias}'`);
    }
  );
});

describe('scenes by the team flag', () => {
  let restores: (() => void)[];
  let folder: string;

  beforeEach(() => {
    forgetScenesFlag();
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'surface-'));
    fs.writeFileSync(path.join(folder, 'sherlo.config.json'), '{"projectId":"k3j9x2ab/1"}');
    restores = [
      installProjectFiles({ root: () => folder }),
      installSavedLogins({ ...liveSavedLogins, read: () => ({ token: 't', email: 'a@b.c' }) }),
    ];
  });
  afterEach(() => {
    restores.forEach((restore) => restore());
    forgetScenesFlag();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  const teamAnswers = (scenes: boolean) =>
    restores.push(
      installServerCalls({
        ...liveServerCalls,
        listTeams: async () => ({
          teams: [
            { id: 'k3j9x2ab', name: 'T', projectCount: 1, role: null, featureFlags: { scenes } },
          ],
        }),
      })
    );

  it('with scenes off, open and capture list no scene option', async () => {
    teamAnswers(false);
    for (const command of ['open', 'capture']) {
      stdout = '';
      await runCli(command, '--help');

      expect(stdout, command).toContain('--story');
      expect(stdout, command).not.toMatch(/scene|--png|--stop-on-repeat/i);
    }
  });

  it('with scenes on, open lists --scene and capture lists its scene options', async () => {
    teamAnswers(true);
    await runCli('open', '--help');
    expect(stdout).toContain('--scene');

    stdout = '';
    await runCli('capture', '--help');
    for (const option of ['--scene', '--all-scenes', '--stop-on-repeat', '--discover', '--png']) {
      expect(stdout, option).toContain(option);
    }
  });

  it('with scenes off, suggest proposes no scene rows', async () => {
    const screens = path.join(folder, 'src', 'screens');
    fs.mkdirSync(screens, { recursive: true });
    fs.writeFileSync(
      path.join(screens, 'Home.tsx'),
      "import React, { useState } from 'react';\n" +
        'export default function Home() {\n' +
        '  const [open, setOpen] = useState(false);\n' +
        '  return <div onClick={() => setOpen(!open)}>{open ? <p>Home</p> : null}</div>;\n' +
        '}\n'
    );

    teamAnswers(true);
    await runCli('suggest', '--dir', folder, '--json');
    expect(JSON.parse(stdout).items.map((item: { kind: string }) => item.kind)).toContain('scene');

    forgetScenesFlag();
    teamAnswers(false);
    stdout = '';
    await runCli('suggest', '--dir', folder, '--json');
    const kinds = JSON.parse(stdout).items.map((item: { kind: string }) => item.kind);
    expect(kinds).toEqual(['story']);
  });
});
