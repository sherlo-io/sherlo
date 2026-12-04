/**
 * SETUP'S PROJECT STEP AND WHAT THE CONFIG STEP WRITES.
 *
 * The project step runs on posed seams installed by hand - the service, the saved logins, the
 * browser, the clock and the settings - and on a workstation of this file's own, which answers
 * setup's questions the way a person would and records every question it was asked. A pose cannot
 * answer a question, so these cases are the only place a chosen team or project is seen.
 */
import fs from 'fs';
import path from 'path';
import { format } from 'util';
import { describe, expect, it, vi } from 'vitest';
import { installBrowser, posedBrowser } from '../../../seams/browser';
import {
  installProjectFiles,
  posedProjectFiles,
  type PosedFiles,
} from '../../../seams/projectFiles';
import { installSavedLogins, posedSavedLogins, type PosedLogins } from '../../../seams/savedLogins';
import {
  installServerCalls,
  posedServerCalls,
  type ScriptedCall,
  type ServerCalls,
} from '../../../seams/serverCalls';
import { installSurroundings, posedSurroundings } from '../../../seams/surroundings';
import { installWorkstation, posedWorkstation, type Workstation } from '../../../seams/workstation';
import config from '../config';
import project from '../project';

const SERVICE_ADDRESS = 'https://api.sherlo.io/graphql';

const TEAM_ID = 'k3j9x2ab';
const OTHER_TEAM_ID = 'zz99yy88';

/** A project token for project 4 of TEAM_ID: 32 characters of api token, the team id, the number. */
const PROJECT_TOKEN = `${'a'.repeat(32)}${TEAM_ID}4`;

const ENV_TOKEN = 'sht_envtoken00000000000000000000000';
const SAVED_TOKEN = 'sht_savedtoken000000000000000000000';
const LOGIN_TOKEN = 'sht_logintoken000000000000000000000';

const SAVED_LOGIN: PosedLogins = {
  [SERVICE_ADDRESS]: { email: 'saved@example.com', token: SAVED_TOKEN },
};

const LOGIN_ID = 'lg7Qm2Xa';
const LOGIN_EXPIRES_AT = '2026-10-01T12:10:00.000Z';
/** A moment inside the pending login's ten minutes. */
const BEFORE_LOGIN_EXPIRY = '2026-10-01T12:00:05.000Z';

const THE_BROWSER_LOGIN: ScriptedCall[] = [
  {
    call: 'startCliLogin',
    with: {},
    answer: {
      loginId: LOGIN_ID,
      authorizeUrl: `https://app.sherlo.io/cli-login/${LOGIN_ID}`,
      expiresAt: LOGIN_EXPIRES_AT,
    },
  },
  {
    call: 'pollCliLogin',
    with: { loginId: LOGIN_ID },
    answer: { status: 'approved', email: 'new@example.com', token: LOGIN_TOKEN },
  },
];

const LIST_TEAMS: ScriptedCall = {
  call: 'listTeams',
  with: {},
  answer: {
    teams: [
      { id: TEAM_ID, name: 'Acme', projectCount: 2, role: 'owner' },
      { id: OTHER_TEAM_ID, name: 'Side Gig', projectCount: 0, role: 'member' },
    ],
  },
};

const LIST_PROJECTS: ScriptedCall = {
  call: 'listProjects',
  with: { teamId: TEAM_ID },
  answer: {
    team: { id: TEAM_ID, name: 'Acme' },
    projects: [
      { index: 4, name: 'Design System', buildCount: 12, mainBranch: 'main' },
      { index: 7, name: 'Mobile App', buildCount: 0, mainBranch: null },
    ],
  },
};

/** The two calls that check a `--project` the person can reach. */
const CHECK_PROJECT: ScriptedCall[] = [LIST_TEAMS, LIST_PROJECTS];

describe('setup names the project', () => {
  it('setup spends the saved login, and runs the login only when there is none', async () => {
    const givenProject = { project: `${TEAM_ID}/4` };

    // A personal token in the environment is not a credential setup takes: the login is spent.
    const withLogin = await runProjectStep({
      options: givenProject,
      env: { SHERLO_PERSONAL_TOKEN: ENV_TOKEN },
      logins: SAVED_LOGIN,
      api: CHECK_PROJECT,
    });
    expect(withLogin.tokensSpent).toEqual([SAVED_TOKEN, SAVED_TOKEN]);

    // It started no login: its script holds no login call, and every scripted call was made.
    expect(withLogin.refusal).toBeUndefined();
    expect(withLogin.unansweredCalls).toEqual([]);
    expect(withLogin.unusedCalls).toEqual([]);
    expect(withLogin.printed).not.toContain('Opening your browser to log in to Sherlo...');

    // No saved login: the SHERLO_PERSONAL_TOKEN set here is ignored, as the browser login it runs
    // shows.
    const withNothing = await runProjectStep({
      options: givenProject,
      env: { SHERLO_PERSONAL_TOKEN: ENV_TOKEN },
      api: [...THE_BROWSER_LOGIN, ...CHECK_PROJECT],
    });
    expect(withNothing.refusal).toBeUndefined();
    expect(withNothing.unusedCalls).toEqual([]);
    expect(withNothing.printed).toContain('Opening your browser to log in to Sherlo...');
    expect(withNothing.printed).toContain('Logged in as new@example.com');
    // The login it ran is the one it spends.
    expect(withNothing.tokensSpent).toEqual([LOGIN_TOKEN, LOGIN_TOKEN]);
    expect(withNothing.project).toBe(`${TEAM_ID}/4`);
  });

  it('setup with --token writes the project read from the token and says the token belongs in CI as SHERLO_TOKEN', async () => {
    // No login and no call at all: the token names the project.
    const run = await runProjectStep({ options: { token: PROJECT_TOKEN }, api: [] });

    expect(run.refusal).toBeUndefined();
    expect(run.unansweredCalls).toEqual([]);
    expect(run.project).toBe(`${TEAM_ID}/4`);
    expect(plain(run.printed)).toContain(`Using the project from your token: ${TEAM_ID}/4`);
    expect(run.printed).toContain('  The token is not written to sherlo.config.json.');
    expect(run.printed).toContain('  Add it to your CI as the SHERLO_TOKEN secret.');
    expect(run.printed).not.toContain(PROJECT_TOKEN);

    const written = await runConfigStep({
      files: {},
      projectToWrite: run.project as string,
    });
    expect(written.config).toEqual(expect.objectContaining({ project: `${TEAM_ID}/4` }));
    expect(written.config).not.toHaveProperty('token');
  });

  it('setup refuses a --project the logged-in person cannot reach', async () => {
    const notTheirTeam = await runProjectStep({
      options: { project: 'nothers1/4' },
      logins: SAVED_LOGIN,
      api: [LIST_TEAMS],
    });
    expect(notTheirTeam.refusal).toBe(
      'You have no access to the project `nothers1/4`.\n' +
        '  Run `npx sherlo project list --team <id>` to see the projects you can reach.\n' +
        '  Or leave out `--project` and choose one.'
    );

    const notTheirProject = await runProjectStep({
      options: { project: `${TEAM_ID}/9` },
      logins: SAVED_LOGIN,
      api: CHECK_PROJECT,
    });
    expect(notTheirProject.refusal).toContain(
      `You have no access to the project \`${TEAM_ID}/9\`.`
    );

    for (const run of [notTheirTeam, notTheirProject]) {
      expect(run.unusedCalls).toEqual([]);
      expect(run.project).toBeUndefined();
    }
  });

  it('setup asks which team and project when no --project is given, and offers to make a project', async () => {
    const run = await runProjectStep({
      options: {},
      logins: SAVED_LOGIN,
      api: [LIST_TEAMS, LIST_PROJECTS],
      answers: [TEAM_ID, 7],
    });

    expect(run.refusal).toBeUndefined();
    expect(run.unusedCalls).toEqual([]);
    expect(run.project).toBe(`${TEAM_ID}/7`);

    const [teamQuestion, projectQuestion] = run.questions;
    expect(teamQuestion).toEqual({
      question: 'Which team is this app for?',
      choices: ['Acme', 'Side Gig'],
    });
    // The team's projects, then the choice to make a new one, last.
    expect(projectQuestion).toEqual({
      question: 'Which project is this app for?',
      choices: ['Design System', 'Mobile App', 'Make a new project'],
    });

    // A person in no team is offered to make one first, and asked its name.
    const inNoTeam = await runProjectStep({
      options: {},
      logins: SAVED_LOGIN,
      api: [
        { call: 'listTeams', with: {}, answer: { teams: [] } },
        { call: 'createTeam', with: { name: 'Acme' }, answer: { id: TEAM_ID, name: 'Acme' } },
        LIST_PROJECTS,
      ],
      answers: [true, 'Acme', 4],
    });
    expect(inNoTeam.refusal).toBeUndefined();
    expect(inNoTeam.unusedCalls).toEqual([]);
    expect(inNoTeam.questions.map(({ question }) => question)).toEqual([
      'You are not in a team yet. Make one now?',
      'What should the team be called?',
      'Which project is this app for?',
    ]);
    expect(inNoTeam.project).toBe(`${TEAM_ID}/4`);
  });

  it('setup settles a project it made and prints no project token', async () => {
    const newProjectToken = `${'b'.repeat(32)}${TEAM_ID}8`;

    const run = await runProjectStep({
      options: {},
      logins: SAVED_LOGIN,
      api: [
        LIST_TEAMS,
        LIST_PROJECTS,
        {
          call: 'createProject',
          with: { teamId: TEAM_ID, name: 'Storefront' },
          answer: { name: 'Storefront', index: 8, projectToken: newProjectToken },
        },
      ],
      answers: [TEAM_ID, 'make-a-new-project', 'Storefront'],
    });

    expect(run.refusal).toBeUndefined();
    expect(run.unusedCalls).toEqual([]);
    expect(run.questions[run.questions.length - 1].question).toBe(
      'What should the new project be called?'
    );
    expect(run.project).toBe(`${TEAM_ID}/8`);

    // The CI token is made on the project's page in the web app, never printed by setup.
    expect(plain(run.printed)).not.toContain(newProjectToken);
  });

  it('setup given a token never prints it back', async () => {
    const run = await runProjectStep({ options: { token: PROJECT_TOKEN }, api: [] });

    expect(run.refusal).toBeUndefined();
    expect(plain(run.printed)).not.toContain(PROJECT_TOKEN);
  });

  it('a hook that refuses stops the project step on every path before a team or a project is made', async () => {
    const runStopped = async (world: Parameters<typeof runProjectStep>[0]) => {
      const teamsAsked: Array<string | undefined> = [];
      const run = await runProjectStep({
        ...world,
        beforeAnythingIsMade: async (teamId) => {
          teamsAsked.push(teamId);
          throw new Error('stopped by the hook');
        },
      });
      expect(run.refusal).toBe('stopped by the hook');
      expect(run.project).toBeUndefined();
      // createTeam and createProject are in no script: a call to either would have been refused.
      expect(run.unansweredCalls).toEqual([]);
      return teamsAsked;
    };

    // --token: the team of the token, and no call at all.
    expect(await runStopped({ options: { token: PROJECT_TOKEN }, api: [] })).toEqual([TEAM_ID]);
    // --project: after the login, before the project is checked.
    expect(
      await runStopped({ options: { project: `${TEAM_ID}/4` }, logins: SAVED_LOGIN, api: [] })
    ).toEqual([TEAM_ID]);
    // A project the config names.
    expect(
      await runStopped({
        options: {},
        logins: SAVED_LOGIN,
        api: [],
        configFile: { project: `${TEAM_ID}/4` },
      })
    ).toEqual([TEAM_ID]);
    // A team the person picks: before the projects are listed and before a project is made.
    expect(
      await runStopped({ options: {}, logins: SAVED_LOGIN, api: [LIST_TEAMS], answers: [TEAM_ID] })
    ).toEqual([TEAM_ID]);
    // A person in no team: asked with no team, before createTeam.
    expect(
      await runStopped({
        options: {},
        logins: SAVED_LOGIN,
        api: [{ call: 'listTeams', with: {}, answer: { teams: [] } }],
        answers: [true, 'Acme'],
      })
    ).toEqual([undefined]);
  });

  it('setup writes the project into the config and never a token', async () => {
    const created = await runConfigStep({ files: {}, projectToWrite: `${TEAM_ID}/4` });
    expect(created.config).toEqual({
      project: `${TEAM_ID}/4`,
      devices: [{ id: 'pixel.7.pro', osVersion: '13' }],
    });
    expect(plain(created.printed)).toContain('Created config');
    expect(plain(created.printed)).toMatch(/Created config +sherlo\.config\.json$/m);

    // An older setup's token stays where it was, untouched; the project replaces the old one.
    const olderToken = `${'c'.repeat(32)}${TEAM_ID}2`;
    const updated = await runConfigStep({
      files: {
        'sherlo.config.json': {
          token: olderToken,
          project: `${TEAM_ID}/2`,
          devices: [{ id: 'pixel.7.pro', osVersion: '13' }],
        },
      },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(updated.config).toEqual({
      token: olderToken,
      project: `${TEAM_ID}/4`,
      devices: [{ id: 'pixel.7.pro', osVersion: '13' }],
    });
  });

  it('an app whose lowest Android is 14 gets an Android 14 phone in its config', async () => {
    const fromGradle = await runConfigStep({
      files: { 'android/build.gradle': 'buildscript {\n  ext {\n    minSdkVersion = 34\n  }\n}\n' },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(fromGradle.config.devices).toEqual([{ id: 'pixel.8', osVersion: '14' }]);

    const fromProperties = await runConfigStep({
      files: { 'android/gradle.properties': 'org.gradle.jvmargs=-Xmx2g\nminSdkVersion=34\n' },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(fromProperties.config.devices).toContainEqual({ id: 'pixel.8', osVersion: '14' });

    const expoApp = await runConfigStep({
      files: {
        'app.json': {
          expo: { plugins: [['expo-build-properties', { android: { minSdkVersion: 34 } }]] },
        },
      },
      projectToWrite: `${TEAM_ID}/4`,
    });
    expect(expoApp.config.devices).toContainEqual({ id: 'pixel.8', osVersion: '14' });
  });

  it('an Expo app whose app.config sets its lowest Android to 14 gets an Android 14 phone in its config', async () => {
    const resolved = JSON.stringify({
      plugins: ['expo-router', ['expo-build-properties', { android: { minSdkVersion: 34 } }]],
    });
    for (const configFile of ['app.config.ts', 'app.config.js']) {
      const run = await runConfigStep({
        files: { [configFile]: 'export default {};\n' },
        projectToWrite: `${TEAM_ID}/4`,
        expoConfig: resolved,
      });
      expect(run.config.devices).toEqual([{ id: 'pixel.8', osVersion: '14' }]);
    }

    // An Expo command that fails never stops setup: the devices are today's.
    const failed = await runConfigStep({
      files: { 'app.config.ts': 'export default {};\n' },
      projectToWrite: `${TEAM_ID}/4`,
      expoConfig: new Error('expo is not installed'),
    });
    expect(failed.config.devices).toContainEqual({ id: 'pixel.7.pro', osVersion: '13' });
  });

  it('an app whose lowest Android is 13 or below keeps the Pixel 7 Pro on Android 13', async () => {
    const keptDevices = [{ id: 'pixel.7.pro', osVersion: '13' }];

    const apps: PosedFiles[] = [
      { 'android/build.gradle': 'ext {\n  minSdkVersion = 33\n}\n' },
      { 'android/app/build.gradle': 'defaultConfig {\n  minSdk 24\n}\n' },
      { 'android/build.gradle': 'ext {\n  minSdkVersion = rootProject.ext.min\n}\n' },
      {},
    ];
    for (const files of apps) {
      const run = await runConfigStep({ files, projectToWrite: `${TEAM_ID}/4` });
      expect(run.config.devices).toEqual(keptDevices);
    }
  });
});

/* ========================================================================== */

/** One answer the test workstation gives, in the order setup asks. */
type Answer = string | number | boolean;

type AskedQuestion = { question: string; choices?: string[] };

/**
 * Run the project step on posed seams and a workstation that answers from `answers`, in order.
 * Answers what it printed, what it refused with, the project it settled, every login token it
 * spent on a call, and every question it asked.
 */
async function runProjectStep(world: {
  options: { token?: string; project?: string };
  env?: Record<string, string>;
  logins?: PosedLogins;
  api: ScriptedCall[];
  answers?: Answer[];
  configFile?: Record<string, unknown>;
  /** The hook the run passes the project step. */
  beforeAnythingIsMade?: (teamId: string | undefined) => Promise<void>;
}) {
  const posedCalls = posedServerCalls(world.api);
  const tokensSpent: string[] = [];
  const recordingCalls: ServerCalls = {
    ...posedCalls,
    listTeams: (request) => {
      tokensSpent.push(request.personalToken);
      return posedCalls.listTeams(request);
    },
    listProjects: (request) => {
      tokensSpent.push(request.personalToken);
      return posedCalls.listProjects(request);
    },
  };

  const questions: AskedQuestion[] = [];
  const answers = [...(world.answers ?? [])];
  const nextAnswer = <Value>(): Value => {
    if (answers.length === 0) throw new Error('the test gives no further answers');
    return answers.shift() as Value;
  };
  const person: Workstation = {
    sherloVersion: () => '3.0.1',
    addPackage: () => Promise.reject(new Error('the project step installs nothing')),
    installStorybook: () => Promise.reject(new Error('the project step installs nothing')),
    installPods: () => Promise.reject(new Error('the project step installs nothing')),
    readGit: () => Promise.reject(new Error('the project step reads no git')),
    readSshHostName: () => Promise.reject(new Error('the project step reads no SSH config')),
    readYarnAgeGateMinutes: () => Promise.reject(new Error('the project step reads no Yarn')),
    readPnpmVersion: () => Promise.reject(new Error('the project step reads no pnpm')),
    storybookLoader: () => {
      throw new Error('the project step reads no Storybook');
    },
    readExpoConfig: () => Promise.reject(new Error('the project step runs no Expo command')),
    podsAreCurrent: () => false,
    scenesFlag: () => undefined,
    askScenesFlag: async () => {},
    settleTeamFlags: async () => {},
    agentSkillsFlag: () => undefined,
    somebodyIsAtTheKeyboard: () => true,
    readEnterPress: async () => undefined,
    chooseOne: async ({ question, choices }) => {
      questions.push({ question, choices: choices.map(({ name }) => name) });
      return nextAnswer();
    },
    askForText: async ({ question }) => {
      questions.push({ question });
      return nextAnswer();
    },
    askYesOrNo: async ({ question }) => {
      questions.push({ question });
      return nextAnswer();
    },
  };

  const files = posedProjectFiles(
    world.configFile ? { 'sherlo.config.json': world.configFile } : {}
  );
  const surroundings = posedSurroundings({
    env: { SKIP_INTRO: 'true', SHERLO_API_URL: SERVICE_ADDRESS, ...world.env },
    git: 'none',
    clock: [BEFORE_LOGIN_EXPIRY],
  });

  const uninstall = [
    installServerCalls(recordingCalls),
    installSavedLogins(posedSavedLogins(world.logins)),
    installBrowser(posedBrowser({ opened: true })),
    installProjectFiles(files),
    installWorkstation(person),
    installSurroundings(surroundings),
    surroundings.installSettings(),
  ];

  try {
    const { printed, result, refusal } = await capturePrinted(() =>
      project(world.options, world.beforeAnythingIsMade)
    );

    return {
      printed,
      refusal,
      project: result,
      tokensSpent,
      questions,
      unansweredCalls: posedCalls.refusals(),
      unusedCalls: posedCalls.unusedCalls(),
    };
  } finally {
    for (const undo of uninstall.reverse()) undo();
    files.remove();
  }
}

/** Run the config step in a project folder laid out from `files`, and read back what it wrote. */
async function runConfigStep({
  files,
  projectToWrite,
  expoConfig = new Error('no Expo command in this test'),
}: {
  files: PosedFiles;
  projectToWrite: string;
  /** What the stand-in for Expo's config command answers: the JSON text, or the error it fails with. */
  expoConfig?: string | Error;
}) {
  const folder = posedProjectFiles(files);
  const api = posedServerCalls([
    { call: 'trackCliInit', with: { event: '5_config' }, answer: { sessionId: 'init-session-1' } },
  ]);
  const standIn: Workstation = {
    ...posedWorkstation(undefined),
    readExpoConfig: () =>
      typeof expoConfig === 'string' ? Promise.resolve(expoConfig) : Promise.reject(expoConfig),
  };
  const uninstall = [
    installProjectFiles(folder),
    installServerCalls(api),
    installWorkstation(standIn),
  ];

  try {
    const { printed, refusal } = await capturePrinted(() =>
      config({ sessionId: null, project: projectToWrite })
    );
    expect(refusal).toBeUndefined();

    const written = fs.readFileSync(path.join(folder.root(), 'sherlo.config.json'), 'utf8');

    return { printed, config: JSON.parse(written) as Record<string, unknown> };
  } finally {
    for (const undo of uninstall.reverse()) undo();
    folder.remove();
  }
}

/** Run `body`, and answer everything it printed through the console, and how it ended. */
async function capturePrinted<Result>(body: () => Promise<Result>) {
  let printed = '';
  const record = (...args: unknown[]) => {
    printed += `${format(...args)}\n`;
  };
  const logSpy = vi.spyOn(console, 'log').mockImplementation(record);
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(record);

  let result: Result | undefined;
  let refusal: string | undefined;
  try {
    result = await body();
  } catch (error) {
    refusal = plain((error as Error).message)
      .replace(/^(AUTH )?ERROR: /, '')
      .trimEnd();
  } finally {
    logSpy.mockRestore();
    warnSpy.mockRestore();
  }

  return { printed, result, refusal };
}

/** Text with its colour taken off, for a case about words rather than styling. */
function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}
