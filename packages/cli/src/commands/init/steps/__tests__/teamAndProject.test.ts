import ansiEscapes from 'ansi-escapes';
import path from 'path';
import { stripVTControlCharacters } from 'util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld } from '../../../../__tests__/outsideWorld';
import getAppDomain from '../../../../helpers/getAppDomain';
import { renderLoginLink } from '../../../../render/login';
import { checkProject, logIn, teamAndProject } from '..';

const SAVED = { email: 'anna@example.com', token: 'sht_savedlogintoken0000000000000000' };
const BROWSER_TOKEN = 'sht_browserlogintoken00000000000000';
const ENVIRONMENT_TOKEN = 'sht_environmenttoken00000000000000';

const ACME = { id: 'tm000001', name: 'Acme', projectsCount: 2, role: 'owner' };
const SOLO = { id: 'tm000002', name: 'Solo Co', projectsCount: 0, role: 'member' };
const CHECKOUT = { index: 3, name: 'Checkout', buildsCount: 4, mainBranch: null };

const DEAD_LOGIN = { errorType: 'Unauthorized', message: 'who refused' };
const SERVICE_DOWN = { errorType: 'InternalError', message: 'service down' };

let world: Awaited<ReturnType<typeof openOutsideWorld>>;
let argv: string[];

beforeEach(async () => {
  world = await openOutsideWorld();
  argv = process.argv;
  world.savedLogins({ [world.service.url]: SAVED });
  world.service.answer('listTeams', [ACME]);
  world.service.answer('createProject', ({ name }: { name: string }) => ({ name, index: 5 }));
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
});

/** Log in as setup does, then settle the team and project. */
async function settle(flags: { teamFlag?: string; projectFlag?: string } = {}) {
  const run = await world.run(async () =>
    teamAndProject(await logIn(), {
      teamFlag: flags.teamFlag,
      projectFlag: flags.projectFlag,
    })
  );

  return {
    settled: run.value,
    printed: run.output,
    refusal: stripVTControlCharacters(run.error?.message ?? ''),
  };
}

/** The names and teams of the projects the service was asked to create. */
const created = () => world.service.requests('createProject').map((request) => request.variables);

/** The login the service was sent with each request of an operation. */
const tokensSent = (operation: string) =>
  world.service
    .requests(operation)
    .map((request) => JSON.parse(String(request.headers.authorization)).authToken);

/** Makes the browser login succeed. */
function approveBrowserLogin() {
  world.programs.on('browser', {});
  world.service.answer('startCliLogin', {
    loginId: 'lg7Qm2Xa',
    pollSecret: 'poll-secret',
    authorizeUrl: 'https://app.sherlo.io/cli-login/lg7Qm2Xa',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  world.service.answer('pollCliLogin', {
    status: 'approved',
    email: SAVED.email,
    token: BROWSER_TOKEN,
  });
}

describe('logging in', () => {
  it('spends the saved login, without the browser and never a token from the environment', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    process.env.SHERLO_TOKEN = ENVIRONMENT_TOKEN;
    process.env.SHERLO_PERSONAL_TOKEN = ENVIRONMENT_TOKEN;

    const run = await settle();

    expect(run.settled?.personalToken).toBe(SAVED.token);
    expect(run.printed).toContain(SAVED.email);
    expect(tokensSent('listTeams')).toEqual([SAVED.token]);
    expect(world.service.requests('startCliLogin')).toEqual([]);
  });

  it('runs the browser login when none is saved, and takes no token from the environment', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    world.savedLogins({});
    process.env.SHERLO_TOKEN = ENVIRONMENT_TOKEN;
    approveBrowserLogin();

    const run = await settle();

    expect(run.printed).toContain('Waiting for you to click Authorize');
    expect(tokensSent('createProject')).toEqual([BROWSER_TOKEN]);
  });

  it('logs in again through the browser when the service refuses the saved login, and goes on', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    approveBrowserLogin();
    world.service.refuse('listTeams', DEAD_LOGIN);
    world.service.answer('startCliLogin', () => {
      world.service.answer('listTeams', [ACME]);
      return {
        loginId: 'lg7Qm2Xa',
        pollSecret: 'poll-secret',
        authorizeUrl: 'https://app.sherlo.io/cli-login/lg7Qm2Xa',
        expiresAt: '2099-01-01T00:00:00.000Z',
      };
    });

    const run = await settle();

    expect(run.settled?.personalToken).toBe(BROWSER_TOKEN);
    expect(tokensSent('listTeams')).toEqual([SAVED.token, BROWSER_TOKEN]);
    expect(run.printed).toContain('saved login');
  });

  it('erases the login link once it is answered, in a terminal only', async () => {
    const eraseWholeBlock = ansiEscapes.eraseLines(1 + renderLoginLink('').length + 1);
    world.project({ 'package.json': { name: 'storefront' } });
    approveBrowserLogin();
    const written: string[] = [];
    const write = process.stdout.write;
    const logInAndRecord = async () => {
      written.length = 0;
      world.savedLogins({});
      await world.run(async () => {
        const inner = process.stdout.write;
        process.stdout.write = ((chunk: string, ...rest: any[]) => {
          written.push(String(chunk));
          return (inner as any).call(process.stdout, chunk, ...rest);
        }) as typeof write;
        try {
          await logIn();
        } finally {
          process.stdout.write = inner;
        }
      });
      return written.join('');
    };

    world.terminal({ isTTY: true });
    expect(await logInAndRecord()).toContain(eraseWholeBlock);

    world.terminal({ isTTY: false });
    expect(await logInAndRecord()).not.toContain(eraseWholeBlock);
  });
});

describe('which team setup uses', () => {
  beforeEach(() => {
    world.project({ 'package.json': { name: 'storefront' } });
  });

  it('uses the team --team names', async () => {
    world.service.answer('listTeams', [ACME, SOLO]);

    const run = await settle({ teamFlag: SOLO.id });

    expect(run.settled?.projectId).toBe(`${SOLO.id}/5`);
    expect(run.printed).toContain('Solo Co');
    expect(run.printed).not.toContain('Acme');
  });

  it("uses the person's only team", async () => {
    const run = await settle();

    expect(run.settled?.projectId).toBe(`${ACME.id}/5`);
    expect(run.printed).toContain('Acme');
  });

  it("makes the person's first team, named after them, when they are in none", async () => {
    world.service.answer('listTeams', []);
    world.service.answer('whoAmI', { name: 'Anna Nowak', email: SAVED.email });
    world.service.answer('createTeam', ({ name }: { name: string }) => ({ id: SOLO.id, name }));

    const run = await settle();

    expect(run.settled?.projectId).toBe(`${SOLO.id}/5`);
    expect(run.printed).toContain("Anna's team");
  });

  it('stops in several teams with no --team, listing each with its id, and creates nothing', async () => {
    world.service.answer('listTeams', [ACME, SOLO]);

    const run = await settle();

    expect(run.refusal).toContain("You're in 2 teams, so setup can't choose one for you");
    for (const words of ['Acme', ACME.id, 'Solo Co', SOLO.id, 'npx sherlo init --team <id>']) {
      expect(run.refusal).toContain(words);
    }
    expect(created()).toEqual([]);
  });

  it('refuses a --team the person is not in', async () => {
    const run = await settle({ teamFlag: 'tm999999' });

    expect(run.refusal).toContain('tm999999');
    expect(run.refusal).toContain(ACME.id);
    expect(created()).toEqual([]);
  });
});

describe('which project setup uses', () => {
  beforeEach(() => {
    world.service.answer('listProjects', [CHECKOUT]);
  });

  it('looks up the project the config names and creates none', async () => {
    world.project({ 'sherlo.config.json': { projectId: `${ACME.id}/3` } });

    const run = await settle();

    expect(run.settled?.projectId).toBe(`${ACME.id}/3`);
    expect(run.settled?.projectPageUrl).toBe(`${getAppDomain()}/project?t=${ACME.id}&p=3`);
    expect(run.printed).toContain('Checkout');
    expect(created()).toEqual([]);
  });

  it('creates a project in the --team team, even when the config names one', async () => {
    world.project({
      'package.json': { name: 'storefront' },
      'sherlo.config.json': { projectId: `${ACME.id}/3` },
    });
    world.service.answer('listTeams', [ACME, SOLO]);

    const run = await settle({ teamFlag: SOLO.id });

    expect(run.settled?.projectId).toBe(`${SOLO.id}/5`);
    expect(run.printed).not.toContain('Checkout');
  });

  it('uses the --project project over the one the config names', async () => {
    world.project({ 'sherlo.config.json': { projectId: `${ACME.id}/9` } });

    const run = await settle({ projectFlag: `${ACME.id}/3` });

    expect(run.settled?.projectId).toBe(`${ACME.id}/3`);
    expect(created()).toEqual([]);
  });

  it('refuses a --project that is no team id and number, before any login or request', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    world.savedLogins({});

    for (const value of ['not-a-project', `${ACME.id}/`]) {
      const run = await world.run(() => checkProject(value));

      expect(stripVTControlCharacters(run.error?.message ?? '')).toContain(`\`${value}\``);
      expect(run.output).toContain('Checking the app failed');
    }
    expect(world.service.requests()).toEqual([]);
  });

  it("names a new project after Expo's display name", async () => {
    world.project({ 'app.json': { expo: { name: 'Expo Name' } }, 'package.json': { name: 'pkg' } });

    await settle();

    expect(created()).toEqual([{ teamId: ACME.id, name: 'Expo Name' }]);
  });

  it('names a new project after the package when there is no Expo name', async () => {
    world.project({ 'package.json': { name: 'pkg' } });

    await settle();

    expect(created()).toEqual([{ teamId: ACME.id, name: 'pkg' }]);
  });

  it('names a new project after the folder when nothing else names the app', async () => {
    const root = world.project({ 'package.json': {} });

    await settle();

    expect(created()).toEqual([{ teamId: ACME.id, name: path.basename(root) }]);
  });
});

describe('an account with no email', () => {
  beforeEach(() => {
    world.service.answer('whoAmI', { name: 'Anna', email: null });
  });

  it('is named by its name, never null, for a project it cannot reach', async () => {
    world.project({ 'sherlo.config.json': { projectId: `${SOLO.id}/3` } });

    const run = await settle();

    expect(run.refusal).toContain(`Anna has no access to project ${SOLO.id}/3`);
    expect(run.refusal).toContain('Open it signed in as Anna.');
    expect(run.refusal).not.toMatch(/null|undefined/);
  });

  it('is named by its name, never null, for a project its role cannot create', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    world.service.refuse('createProject', DEAD_LOGIN);

    const run = await settle();

    expect(run.refusal).toContain("Anna can't create projects in Acme");
    expect(run.refusal).not.toMatch(/null|undefined/);
  });
});

describe('an account that cannot be read', () => {
  const lookUpAProject = () => {
    world.project({ 'sherlo.config.json': { projectId: `${SOLO.id}/3` } });
  };
  const makeATeam = () => {
    world.project({ 'package.json': { name: 'storefront' } });
    world.service.answer('listTeams', []);
  };

  it.each([
    ['looking up a project', lookUpAProject, 'Finding the project failed'],
    ['making a team', makeATeam, 'Creating a team failed'],
  ])("stops %s at its own step with the service's words", async (_, arrange, step) => {
    arrange();
    world.service.refuse('whoAmI', SERVICE_DOWN);

    const run = await settle();

    expect(run.printed).toContain(step);
    expect(run.refusal).toContain('service down');
  });

  it.each([
    ['looking up a project', lookUpAProject],
    ['making a team', makeATeam],
  ])('reads a refused account as a dead login when %s', async (_, arrange) => {
    arrange();
    world.service.refuse('whoAmI', DEAD_LOGIN);

    const run = await settle();

    expect(run.refusal).toContain('Sherlo refused this login');
    expect(run.refusal).not.toContain('who refused');
  });

  it('keeps the words of a refused account read after a project could not be created', async () => {
    world.project({ 'package.json': { name: 'storefront' } });
    world.service.refuse('createProject', DEAD_LOGIN);
    world.service.refuse('whoAmI', SERVICE_DOWN);

    const run = await settle();

    expect(run.printed).toContain('Creating the project failed');
    expect(run.refusal).toContain('service down');
  });
});

describe('a refused service call', () => {
  beforeEach(() => {
    world.project({ 'package.json': { name: 'storefront' } });
  });

  it('gives a refused new team the words of a rejected login', async () => {
    world.service.answer('listTeams', []);
    world.service.answer('whoAmI', { name: 'Anna', email: SAVED.email });
    world.service.route('POST', new URL(world.service.url).pathname, ({ body }) => {
      const { query } = JSON.parse(String(body));
      if (query.includes('createTeam')) return { status: 401 };
      const data = query.includes('whoAmI')
        ? { whoAmI: { name: 'Anna', email: SAVED.email } }
        : { listTeams: [] };
      return { body: { data } };
    });

    const run = await settle();

    expect(run.printed).toContain('Creating a team failed');
    expect(run.refusal).toContain('Sherlo refused this login');
  });

  it('says a disabled account is disabled, once, with the way to reach us', async () => {
    world.service.refuse('listTeams', { errorType: 'AccountDisabled', message: 'disabled' });

    const run = await settle();

    expect(run.refusal.trim()).toBe(
      'ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.'
    );
    expect(world.service.requests('startCliLogin')).toEqual([]);
  });

  it('names the network code and the command as typed when the service cannot be reached', async () => {
    process.argv = ['node', 'sherlo', 'init', '--team', 'my team'];
    process.env.SHERLO_API_URL = 'http://127.0.0.1:1/graphql';
    world.savedLogins({ [process.env.SHERLO_API_URL]: SAVED });

    const run = await settle();

    expect(run.refusal).toContain("Setup couldn't reach Sherlo");
    expect(run.refusal).toContain('ECONNREFUSED');
    expect(run.refusal).toContain("npx sherlo init --team 'my team'");
  });

  it.each([
    [503, true],
    [404, false],
  ])('after HTTP %i says to wait: %s', async (status, waits) => {
    world.service.route('POST', new URL(world.service.url).pathname, () => ({ status }));

    const run = await settle();

    expect(run.refusal).toContain(`HTTP ${status}`);
    expect(run.refusal.includes('Wait a few minutes.')).toBe(waits);
  });
});
