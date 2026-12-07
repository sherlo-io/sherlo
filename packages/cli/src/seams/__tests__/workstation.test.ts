/**
 * The live workstation's `pod install`: CocoaPods stops with `Unicode Normalization not appropriate
 * for ASCII-8BIT` when the terminal names no language, as on a CI machine, so the live act hands it
 * a UTF-8 one when the environment names none.
 *
 * The shell runner is mocked at its leaf, so the environment the child process would have been
 * started with is what is read, and no `pod install` runs.
 *
 * The posed workstation's refusals: a `pods` answer the run never used is refused only when the run
 * reached the dependencies step. Its install lays the package into node_modules at the version the
 * pose answers.
 */
import { EventEmitter } from 'node:events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { defaultAgents } from 'agent-cli-detector';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ansiEscapes from 'ansi-escapes';
import { version as cliVersion } from '../../../package.json';
import { sherloSdkVersionRange } from '../../commands/init/dependencies/installCommands';
import waitForEnterPress from '../../commands/init/helpers/waitForEnterPress';
import { forgetScenesFlag } from '../../helpers/scenesFlag';
import { installSavedLogins, liveSavedLogins } from '../savedLogins';
import { installServerCalls, liveServerCalls } from '../serverCalls';
import { liveWorkstation } from '../liveWorkstation';
import { posedWorkstation } from '../posedWorkstation';
import { installWorkstation } from '../workstation';

const { shellRuns } = vi.hoisted(() => ({
  shellRuns: [] as { command: string; env?: NodeJS.ProcessEnv }[],
}));

vi.mock('../../helpers/runShellCommand/executeCommand', () => ({
  default: (run: { command: string; env?: NodeJS.ProcessEnv }) => {
    shellRuns.push(run);
    return Promise.resolve('');
  },
}));

const ambientLocale = { LANG: process.env.LANG, LC_ALL: process.env.LC_ALL };

beforeEach(() => {
  shellRuns.length = 0;
});

afterEach(() => {
  restoreVariable('LANG', ambientLocale.LANG);
  restoreVariable('LC_ALL', ambientLocale.LC_ALL);
});

describe('the live pod install', () => {
  it('the live pod install runs with a UTF-8 locale when the environment names none', async () => {
    delete process.env.LANG;
    delete process.env.LC_ALL;

    await liveWorkstation.installPods({
      command: 'cd ios && pod install',
      projectRoot: '/nowhere',
    });

    expect(shellRuns).toHaveLength(1);
    expect(shellRuns[0].env).toMatchObject({ LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8' });
  });

  it('the live pod install keeps a locale the environment already names', async () => {
    process.env.LANG = 'de_DE.UTF-8';
    process.env.LC_ALL = 'pl_PL.UTF-8';

    await liveWorkstation.installPods({
      command: 'cd ios && pod install',
      projectRoot: '/nowhere',
    });

    expect(shellRuns).toHaveLength(1);
    expect(shellRuns[0].env).toMatchObject({ LANG: 'de_DE.UTF-8', LC_ALL: 'pl_PL.UTF-8' });
  });

  it('the live pod install keeps the locale LANG names when LC_ALL is unset', async () => {
    process.env.LANG = 'pl_PL.UTF-8';
    delete process.env.LC_ALL;

    await liveWorkstation.installPods({
      command: 'cd ios && pod install',
      projectRoot: '/nowhere',
    });

    expect(shellRuns).toHaveLength(1);
    expect(shellRuns[0].env?.LANG).toBe('pl_PL.UTF-8');
    expect(shellRuns[0].env).not.toHaveProperty('LC_ALL');
  });
});

describe('the scenes flag at the workstation', () => {
  it('the live workstation answers the scenes flag the CLI read for this run', async () => {
    const restores = [
      installServerCalls({
        ...liveServerCalls,
        listTeams: async () => ({
          teams: [
            {
              id: 'k3j9x2ab',
              name: 'T',
              projectCount: 1,
              role: null,
              featureFlags: { scenes: true },
            },
          ],
        }),
      }),
      installSavedLogins({ ...liveSavedLogins, read: () => ({ token: 't', email: 'a@b.c' }) }),
    ];
    forgetScenesFlag();
    expect(liveWorkstation.scenesFlag()).toBeUndefined();

    await liveWorkstation.askScenesFlag('k3j9x2ab/1');
    expect(liveWorkstation.scenesFlag()).toBe('on');

    await liveWorkstation.askScenesFlag('zz9999zz/1');
    expect(liveWorkstation.scenesFlag()).toBe('off');

    // A posed open or capture asks nothing and answers what its pose states.
    const posed = posedWorkstation({
      install: { package: '@sherlo/react-native-storybook@2.0.2' },
      enter: 'pressed',
      scenes: 'on',
    });
    await posed.askScenesFlag('zz9999zz/1');
    expect(posed.scenesFlag()).toBe('on');

    restores.forEach((restore) => restore());
    forgetScenesFlag();
  });
});

describe("setup's team flags at a posed workstation", () => {
  const install = { package: '@sherlo/react-native-storybook@2.0.2' };
  let restores: (() => void)[] = [];

  afterEach(() => {
    restores.forEach((restore) => restore());
    restores = [];
  });

  const serverListing = (featureFlags: { scenes?: boolean; agentSkills?: boolean }) => {
    const listTeams = vi.fn(async () => ({
      teams: [{ id: 'k3j9x2ab', name: 'T', projectCount: 1, role: null, featureFlags }],
    }));
    restores.push(installServerCalls({ ...liveServerCalls, listTeams }));
    return listTeams;
  };

  it('keeps the flags setup listed, and asks nothing', async () => {
    const listTeams = serverListing({});
    const posed = posedWorkstation({ install });

    await posed.settleTeamFlags('k3j9x2ab/1', { agentSkills: true }, 't');

    expect(listTeams).not.toHaveBeenCalled();
    expect(posed.scenesFlag()).toBe('off');
    expect(posed.agentSkillsFlag()).toBe('on');
  });

  it("asks the team list for the config project's team with the login setup found it with", async () => {
    const listTeams = serverListing({ scenes: true, agentSkills: true });
    const posed = posedWorkstation({ install });

    await posed.settleTeamFlags('k3j9x2ab/1', undefined, 'fresh');

    expect(listTeams).toHaveBeenCalledWith({ personalToken: 'fresh' });
    expect(posed.scenesFlag()).toBe('on');
    expect(posed.agentSkillsFlag()).toBe('on');
    expect(posed.refusals()).toEqual([]);
  });

  it('reads both flags off for a team the list does not hold', async () => {
    serverListing({ scenes: true, agentSkills: true });
    const posed = posedWorkstation({ install });

    await posed.settleTeamFlags('zz9999zz/1', undefined, 't');

    expect(posed.scenesFlag()).toBe('off');
    expect(posed.agentSkillsFlag()).toBe('off');
  });

  it('a team list that fails is no answer: the read rejects rather than read the flags off', async () => {
    const failure = new Error('request to https://api.sherlo.io failed');
    restores.push(
      installServerCalls({
        ...liveServerCalls,
        listTeams: async () => {
          throw failure;
        },
      })
    );
    const posed = posedWorkstation({ install });

    await expect(posed.settleTeamFlags('k3j9x2ab/1', undefined, 't')).rejects.toBe(failure);
  });

  it('refuses a pose that states scenes in its workstation', async () => {
    serverListing({});
    const posed = posedWorkstation({ install, scenes: 'on' });

    await posed.settleTeamFlags('k3j9x2ab/1', {}, 't');

    expect(posed.refusals()).toEqual([expect.objectContaining({ call: 'settleTeamFlags' })]);
  });
});

describe('the posed workstation', () => {
  it('a pose that answers pod install is not refused when the run stopped before it', () => {
    const posed = posedWorkstation({
      install: { package: '@sherlo/react-native-storybook@2.0.2' },
      pods: 'installed',
      enter: 'pressed',
    });

    // Nothing is asked: the run ended before the dependencies step, as when requirements refused.

    expect(posed.refusals()).toEqual([]);
  });

  it('a pose that answers pod install is refused when the dependencies step ran and never asked for it', async () => {
    const posed = posedWorkstation({
      install: { package: '@sherlo/react-native-storybook@3.0.0' },
      pods: 'installed',
      enter: 'pressed',
    });

    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'posed-install-'));
    await posed.addPackage({
      packageSpec: '@sherlo/react-native-storybook@^3',
      command: 'yarn add @sherlo/react-native-storybook@^3',
      projectRoot,
    });
    fs.rmSync(projectRoot, { recursive: true, force: true });

    expect(posed.refusals()).toEqual([expect.objectContaining({ call: 'installPods' })]);
  });

  it.each([
    ['the version the pose names', '3.0.1', '@sherlo/react-native-storybook@3.0.0', '3.0.0'],
    [
      "the CLI's own version for the bare name",
      undefined,
      '@sherlo/react-native-storybook',
      cliVersion,
    ],
    [
      "the pose's CLI version for the bare name",
      '3.0.1',
      '@sherlo/react-native-storybook',
      '3.0.1',
    ],
  ])(
    'a posed install lays the package into node_modules at %s',
    async (_, cli, answer, version) => {
      const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'posed-install-'));
      const posed = posedWorkstation({ cli, install: { package: answer } });
      const packageSpec = `@sherlo/react-native-storybook@${sherloSdkVersionRange(cli ?? cliVersion)}`;

      await posed.addPackage({ packageSpec, command: `yarn add ${packageSpec}`, projectRoot });
      const installed = JSON.parse(
        fs.readFileSync(
          path.join(projectRoot, 'node_modules/@sherlo/react-native-storybook/package.json'),
          'utf-8'
        )
      );
      fs.rmSync(projectRoot, { recursive: true, force: true });

      expect(installed).toEqual({ name: '@sherlo/react-native-storybook', version });
    }
  );

  it.each([
    ['an older main version', '2.0.2'],
    ['a prerelease of the same main version', '3.1.0-alpha.0'],
  ])('a posed install is refused when it answers ^3 with %s', async (_, answeredVersion) => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'posed-install-'));
    const posed = posedWorkstation({
      install: { package: `@sherlo/react-native-storybook@${answeredVersion}` },
    });

    await posed.addPackage({
      packageSpec: '@sherlo/react-native-storybook@^3',
      command: 'yarn add @sherlo/react-native-storybook@^3',
      projectRoot,
    });
    const installed = fs.existsSync(
      path.join(projectRoot, 'node_modules/@sherlo/react-native-storybook/package.json')
    );
    fs.rmSync(projectRoot, { recursive: true, force: true });

    expect(posed.refusals()).toEqual([expect.objectContaining({ call: 'addPackage' })]);
    expect(installed).toBe(false);
  });

  it('a posed run is the CLI version its pose names, and this CLI when it names none', () => {
    expect(posedWorkstation({ cli: '3.0.1', install: { package: 'x' } }).sherloVersion()).toBe(
      '3.0.1'
    );
    expect(posedWorkstation({ install: { package: 'x' } }).sherloVersion()).toBe(cliVersion);
  });
});

describe('the live keyboard', () => {
  // A terminal, with no CI set and no agent's marker: the machine running this test may itself be
  // inside an agent or a CI job, so both start from a bare environment.
  const inAPersonsTerminal = () => {
    for (const agent of defaultAgents) {
      for (const signal of agent.env ?? []) vi.stubEnv(signal.name, undefined);
      for (const sessionVariable of agent.sessionEnv ?? []) vi.stubEnv(sessionVariable, undefined);
    }
    vi.stubEnv('CI', undefined);
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  };

  const ambientIsTTY = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');

  afterEach(() => {
    vi.unstubAllEnvs();
    if (ambientIsTTY) Object.defineProperty(process.stdin, 'isTTY', ambientIsTTY);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  });

  it('a terminal driven by a coding agent counts as nobody at the keyboard', () => {
    inAPersonsTerminal();
    vi.stubEnv('CLAUDECODE', '1');

    expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(false);
  });

  it("a person's terminal with no agent marker still counts as somebody at the keyboard", () => {
    inAPersonsTerminal();

    expect(liveWorkstation.somebodyIsAtTheKeyboard()).toBe(true);
  });
});

describe('the live Enter prompt', () => {
  const afterMilliseconds = (count: number) =>
    new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), count));

  // Behaves like a real stream: a key put back is handed to the 'data' listeners once input resumes.
  const withFakeInput = async (waiting: Buffer | null, press?: Buffer) => {
    const delivered: number[] = [];
    let putBack: Buffer | null = null;
    const input = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      pause: vi.fn(),
      read: vi.fn(() => waiting),
      unshift: vi.fn((key: Buffer) => {
        putBack = key;
      }),
      resume: vi.fn(() => {
        const key = putBack;
        putBack = null;
        if (key) setImmediate(() => deliver(key));
      }),
    });
    const deliver = (key: Buffer) => {
      delivered.push(key[0]);
      input.emit('data', key);
    };
    const real = Object.getOwnPropertyDescriptor(process, 'stdin')!;
    Object.defineProperty(process, 'stdin', { value: input, configurable: true });
    const written: string[] = [];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    const restore = installWorkstation({ ...liveWorkstation, somebodyIsAtTheKeyboard: () => true });
    try {
      const pressed = waitForEnterPress().then(() => 'moved on' as const);
      if (press) deliver(press);
      const outcome = await Promise.race([pressed, afterMilliseconds(200)]);
      return { outcome, delivered, written };
    } finally {
      restore();
      write.mockRestore();
      Object.defineProperty(process, 'stdin', real);
    }
  };

  it('the Enter prompt prints the same bytes when the key came before raw mode as when it came after', async () => {
    const late = await withFakeInput(null, Buffer.from([13]));
    const early = await withFakeInput(Buffer.from([13]));

    const signedClear = ansiEscapes.eraseLines(2) + ansiEscapes.cursorLeft;
    expect(late.written.at(-1)).toBe(signedClear);
    expect(early.written).toEqual(late.written);
    expect(early.delivered).toEqual(late.delivered);
  });

  it('an Enter that reaches the prompt as a line feed moves on', async () => {
    expect((await withFakeInput(null, Buffer.from([10]))).outcome).toBe('moved on');
  });

  it('an Enter typed before the prompt turned raw mode on moves on', async () => {
    expect((await withFakeInput(Buffer.from([13]))).outcome).toBe('moved on');
  });
});

/* ========================================================================== */

function restoreVariable(name: 'LANG' | 'LC_ALL', value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
