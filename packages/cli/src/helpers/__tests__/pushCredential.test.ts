import { PERSONAL_TOKEN_PREFIX } from '@sherlo/api-types';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld } from '../../__tests__/outsideWorld';
import { resolvePushCredential } from '../../commands/shared';
import { TEST_COMMAND, TEST_EAS_CLOUD_BUILD_COMMAND, VIEW_COMMAND } from '../../constants';
import { InvalidatedConfig } from '../../types';
import authTokenFor from '../authTokenFor';
import getTokenParts from '../getTokenParts';
import isSavedLoginCredential from '../isSavedLoginCredential';

const TEAM_ID = 'k3j9x2ab';
const PROJECT_INDEX = 4;
const CONFIG_PROJECT = `${TEAM_ID}/${PROJECT_INDEX}`;
const API_PART = 'b'.repeat(32);
const PROJECT_TOKEN = `${API_PART}${TEAM_ID}${PROJECT_INDEX}`;
const PERSONAL_TOKEN = `${PERSONAL_TOKEN_PREFIX}${'x'.repeat(32)}`;
const REPOSITORY = 'acme-mobile/shop-app';
const GITHUB_SESSION = 'sgh_sessiontradedfortheidtoken';

const CI_VARIABLES = [
  'SHERLO_TOKEN',
  'GITHUB_ACTIONS',
  'GITHUB_REPOSITORY',
  'ACTIONS_ID_TOKEN_REQUEST_URL',
  'ACTIONS_ID_TOKEN_REQUEST_TOKEN',
  'SHERLO_UNTIL_CONNECTED',
];

let world: Awaited<ReturnType<typeof openOutsideWorld>>;
let inherited: Record<string, string | undefined>;

beforeEach(async () => {
  // The machine running the suite may be a CI job with tokens of its own.
  inherited = Object.fromEntries(CI_VARIABLES.map((name) => [name, process.env[name]]));
  for (const name of CI_VARIABLES) delete process.env[name];
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
  for (const [name, value] of Object.entries(inherited)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function push(
  config: Record<string, unknown> = { projectId: CONFIG_PROJECT },
  command: string = TEST_COMMAND,
  options?: { token?: string }
) {
  return resolvePushCredential(command, config as InvalidatedConfig, options);
}

async function refusal(...args: Parameters<typeof push>): Promise<string> {
  const outcome = await push(...args).then(
    () => undefined,
    (error: Error) => error.message
  );
  if (outcome === undefined) throw new Error('a credential was answered instead of a refusal');
  return outcome;
}

function savedLogin(): string {
  const token = `${PERSONAL_TOKEN_PREFIX}savedlogin0000000000000000000000`;
  world.savedLogins({ [world.service.url]: { email: 'anna@example.com', token } });
  return token;
}

/** A GitHub Actions job granted `id-token: write`; the token service is the fake one. */
function inGitHubActions(): void {
  process.env.GITHUB_ACTIONS = 'true';
  process.env.GITHUB_REPOSITORY = REPOSITORY;
  process.env.ACTIONS_ID_TOKEN_REQUEST_URL = `${new URL(world.service.url).origin}/job?v=2`;
  process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN = 'job-request-token';
}

describe('the credential a push spends', () => {
  it('a push takes the right credential', async () => {
    const loginToken = savedLogin();

    const onTheLogin = await push();
    expect(onTheLogin).toEqual({
      kind: 'person',
      token: loginToken,
      teamId: TEAM_ID,
      projectIndex: PROJECT_INDEX,
    });
    expect(isSavedLoginCredential(onTheLogin)).toBe(true);
    expect(authTokenFor(onTheLogin.token)).toBe(loginToken);

    // GitHub turns a missing secret into an empty string.
    process.env.SHERLO_TOKEN = '  ';
    expect((await push()).token).toBe(loginToken);

    process.env.SHERLO_TOKEN = PROJECT_TOKEN;
    const onTheProjectToken = await push();
    expect(onTheProjectToken).toEqual({
      kind: 'projectToken',
      token: PROJECT_TOKEN,
      apiToken: API_PART,
      teamId: TEAM_ID,
      projectIndex: PROJECT_INDEX,
    });
    expect(isSavedLoginCredential(onTheProjectToken)).toBe(false);
    expect(authTokenFor(onTheProjectToken.token)).toBe(API_PART);
    expect((await push({}, TEST_EAS_CLOUD_BUILD_COMMAND)).kind).toBe('projectToken');
  });

  it('a refused credential is explained and never echoed', async () => {
    expect(await refusal()).toContain(
      'No token or login found to run the test with.\n' +
        '  On your own computer, run `npx sherlo login`.\n' +
        '  In CI, set the project token as SHERLO_TOKEN.'
    );

    const loginToken = savedLogin();
    const onEas = await refusal(undefined, TEST_EAS_CLOUD_BUILD_COMMAND);
    expect(onEas).toContain(
      '`npx sherlo test:eas-cloud-build` takes a project token only, and found your login.'
    );
    expect(onEas).toContain('Set the project token as SHERLO_TOKEN.');
    expect(onEas).not.toContain(loginToken);

    for (const command of [TEST_COMMAND, VIEW_COMMAND]) {
      const flag = await refusal(undefined, command, { token: PROJECT_TOKEN });
      expect(flag).toContain(`\`npx sherlo ${command}\` no longer takes a token in \`--token\``);
      expect(flag).toContain('SHERLO_TOKEN');
      expect(flag).toContain('`npx sherlo login`');
      expect(flag).not.toContain(PROJECT_TOKEN);
    }
    const flagWords = await refusal(undefined, TEST_COMMAND, { token: 'anything' });
    for (const token of [PROJECT_TOKEN, '', 0, null]) {
      expect(await refusal({ projectId: CONFIG_PROJECT, token })).toBe(flagWords);
    }

    process.env.SHERLO_TOKEN = PERSONAL_TOKEN;
    const personal = await refusal();
    expect(personal).toContain('SHERLO_TOKEN wants a project token, and this is a personal token.');
    expect(personal).toContain('To act as yourself, run `npx sherlo login` instead.');
    expect(personal).not.toContain('x'.repeat(32));
  });

  it('a wrong or missing projectId is refused', async () => {
    savedLogin();

    // The key is `projectId`; one called `project` is not read.
    for (const config of [{}, { project: CONFIG_PROJECT }]) {
      const missing = await refusal(config);
      expect(missing).toContain(
        'sherlo.config.json names no project, so your login has no project to test against.'
      );
      expect(missing).toContain('Run `npx sherlo init` to choose one.');
    }

    const malformed: unknown[] = [
      'k3j9x2ab',
      'k3j9x2ab/',
      'k3j9x2ab/0',
      'k3j9x2ab/-4',
      'k3j9x2ab/4.5',
      'k3j9/4',
      'k3j9x2abc/4',
      'k3j9x2ab/4/1',
      4,
    ];
    for (const projectId of malformed) {
      delete process.env.SHERLO_TOKEN;
      const onTheLogin = await refusal({ projectId });
      expect(onTheLogin, JSON.stringify(projectId)).toContain(
        'which is not a team id, a slash and a project number.'
      );
      expect(onTheLogin).toContain(
        'It looks like `k3j9x2ab/4`. Run `npx sherlo init` to write it.'
      );

      process.env.SHERLO_TOKEN = PROJECT_TOKEN;
      expect(await refusal({ projectId }), JSON.stringify(projectId)).toContain(
        'which is not a team id, a slash and a project number.'
      );
    }

    for (const projectId of [`${TEAM_ID}/5`, `zzzzzzzz/${PROJECT_INDEX}`]) {
      const mismatch = await refusal({ projectId });
      expect(mismatch).toContain(
        'SHERLO_TOKEN names a different project than `projectId` in sherlo.config.json.'
      );
      expect(mismatch).toContain('This push would land in a project the config does not name.');
      expect(mismatch).not.toContain(PROJECT_TOKEN);
    }
  });

  it('GitHub Actions trades its ID token once', async () => {
    const idTokenAsks: { url: string; authorization: unknown }[] = [];
    world.service.route('GET', '/job', ({ url, headers }) => {
      idTokenAsks.push({ url: url.search, authorization: headers.authorization });
      return { status: 200, body: { value: 'the-id-token' } };
    });
    world.service.answer('tradeGithubIdToken', { status: 'SIGNED_IN', token: GITHUB_SESSION });
    savedLogin();
    inGitHubActions();

    const credential = await push();

    expect(credential).toEqual({
      kind: 'github-session',
      token: GITHUB_SESSION,
      teamId: TEAM_ID,
      projectIndex: PROJECT_INDEX,
      repository: REPOSITORY,
    });
    expect(isSavedLoginCredential(credential)).toBe(false);
    expect(authTokenFor(credential.token)).toBe(GITHUB_SESSION);
    expect(idTokenAsks).toHaveLength(1);
    expect(idTokenAsks[0].url).toContain('v=2&audience=');
    expect(idTokenAsks[0].authorization).toBe('bearer job-request-token');
    expect(world.service.requests('tradeGithubIdToken')).toHaveLength(1);

    // A project token in the same job wins, and nothing more is traded.
    process.env.SHERLO_TOKEN = PROJECT_TOKEN;
    expect((await push()).kind).toBe('projectToken');
    expect(world.service.requests('tradeGithubIdToken')).toHaveLength(1);
    delete process.env.SHERLO_TOKEN;

    world.service.answer('tradeGithubIdToken', {
      status: 'NOT_CONNECTED',
      teamName: 'Acme Mobile',
    });
    const notConnected = await refusal();
    expect(notConnected).toContain(`${REPOSITORY} is not connected to the team Acme Mobile.`);
    expect(notConnected).toContain('Or set the project token as SHERLO_TOKEN.');

    world.service.route('GET', '/job', () => ({ status: 403, body: {} }));
    const deniedIdToken = await refusal();
    expect(deniedIdToken).toContain('id-token: write');
    expect(deniedIdToken).toContain('SHERLO_TOKEN');

    delete process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
    const noPermission = await refusal();
    expect(noPermission).toContain('add `permissions: id-token: write` to it');
    expect(noPermission).toContain('Or set the project token as SHERLO_TOKEN.');
  });

  it('a badly shaped project token is refused', async () => {
    const malformed = [
      API_PART,
      `${API_PART}${TEAM_ID}`,
      `${API_PART}${TEAM_ID}0`,
      `${API_PART}${TEAM_ID}-5`,
      `${API_PART}${TEAM_ID}1.5`,
      `${PROJECT_TOKEN}GARBAGE`,
    ];
    for (const token of malformed) {
      process.env.SHERLO_TOKEN = token;
      const words = await refusal({});
      expect(words, token).toContain('Invalid SHERLO_TOKEN value.');
      expect(words, token).not.toContain(API_PART);
    }

    // A personal token carries no team or project: taken apart, it would name a team that
    // does not exist.
    expect(() => getTokenParts(PERSONAL_TOKEN)).toThrow(/personal token/i);
    expect(() => getTokenParts(PERSONAL_TOKEN)).toThrow(/project token/i);
    expect(() => getTokenParts(PERSONAL_TOKEN)).not.toThrow(/x{32}/);
  });
});
