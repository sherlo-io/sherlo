/**
 * Setup of a web app that is no React Native app: which apps count as such, how a first setup logs
 * in and gets its project, what a team with web apps off is told, and what setup writes and prints.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { forgetScenesFlag, isWebOnlyProject } from '../../../../seams';
import init from '../..';
import { skill } from '../../skill';
import { webOnlyGuide } from '..';

const ACME = { id: 'tm000001', name: 'Acme', projectsCount: 1, role: 'owner' };
const SOLO = { id: 'tm000002', name: 'Solo Co', projectsCount: 0, role: 'member' };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  forgetScenesFlag();
  world.service.answer('trackCliInit', { sessionId: 'session-1' });
  world.service.answer('createProject', ({ name }: { name: string }) => ({ name, index: 5 }));
  world.service.answer('listProjects', [
    { index: 1, name: 'Acme Web', buildsCount: 0, mainBranch: null },
  ]);
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

/** Gives the web app in `root` a `build` script. */
function addBuildScript(root: string): void {
  fs.writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ dependencies: { '@sherlo/web': '*' }, scripts: { build: 'vite build' } })
  );
}

/** A web app already set up, logged in, of a team with web apps and agent skills on or off. */
function app(webApps = true, agentSkills = true): string {
  const root = world.project({
    'package.json': { dependencies: { '@sherlo/web': '*' } },
    'package-lock.json': '{}',
    'sherlo.config.json': { projectId: `${ACME.id}/1` },
  });
  world.savedLogins({ [world.service.url]: { token: 'a-token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ ...ACME, featureFlags: { webApps, agentSkills } }]);
  return root;
}

/** A web app never set up: no config, and nobody logged in until the browser login is approved. */
function newApp(webApps = true): string {
  const root = world.project({
    'package.json': { name: 'acme-web', dependencies: { '@sherlo/web': '*' } },
    'package-lock.json': '{}',
  });
  world.savedLogins({});
  world.programs.on('browser', {});
  world.service.answer('startCliLogin', {
    loginId: 'lg7Qm2Xa',
    pollSecret: 'poll-secret',
    authorizeUrl: 'https://app.sherlo.io/cli-login/lg7Qm2Xa',
    expiresAt: '2099-01-01T00:00:00.000Z',
  });
  world.service.answer('pollCliLogin', {
    status: 'approved',
    email: 'team@sherlo.io',
    token: 'a-browser-token',
  });
  world.service.answer('listTeams', [{ ...ACME, featureFlags: { webApps, agentSkills: true } }]);
  return root;
}

const setUp = (flags: { teamFlag?: string; projectFlag?: string } = {}) =>
  world.run(() =>
    webOnlyGuide({ sessionId: null, teamFlag: flags.teamFlag, projectFlag: flags.projectFlag })
  );

const writtenConfig = (root: string) =>
  JSON.parse(fs.readFileSync(path.join(root, 'sherlo.config.json'), 'utf8'));

const isSetUp = (root: string) => fs.existsSync(path.join(root, '.github/workflows/sherlo.yml'));

it.each([
  ['a web app', { '@sherlo/web': '*' }, true],
  ['a React Native app with @sherlo/web', { '@sherlo/web': '*', 'react-native': '*' }, false],
  ['an app without @sherlo/web', {}, false],
])('%s counts as web only: $2', (_case, dependencies, webOnly) => {
  const root = world.project({ 'package.json': { dependencies } });

  expect(isWebOnlyProject(root)).toBe(webOnly);
});

describe('the first setup of a web app', () => {
  it('logs in, creates the project and writes a config with no devices', async () => {
    const root = newApp();

    const { error, output } = await world.run(() => init({} as Parameters<typeof init>[0]));

    expect(error).toBeUndefined();
    expect(output).toContain('Waiting for you to click Authorize');
    expect(world.service.requests('createProject').map(({ variables }) => variables)).toEqual([
      { teamId: ACME.id, name: 'acme-web' },
    ]);
    expect(writtenConfig(root)).toEqual({ projectId: `${ACME.id}/5` });
    expect(isSetUp(root)).toBe(true);
    expect(output).toContain('Write your first scenes');
  });

  it('creates the project in the --team team and asks that team for web apps', async () => {
    const root = newApp();
    world.service.answer('listTeams', [
      { ...ACME, featureFlags: { webApps: false } },
      { ...SOLO, featureFlags: { webApps: true } },
    ]);

    const { error } = await setUp({ teamFlag: SOLO.id });

    expect(error).toBeUndefined();
    expect(writtenConfig(root).projectId).toBe(`${SOLO.id}/5`);
  });

  it('uses the --project project and creates none', async () => {
    const root = newApp();

    const { error } = await setUp({ projectFlag: `${ACME.id}/1` });

    expect(error).toBeUndefined();
    expect(writtenConfig(root).projectId).toBe(`${ACME.id}/1`);
    expect(world.service.requests('createProject')).toEqual([]);
  });

  it('refuses a --project that is no project before any login', async () => {
    newApp();

    const { error } = await setUp({ projectFlag: 'not-a-project' });

    expect(error?.message).toContain('not-a-project');
    expect(world.service.requests()).toEqual([]);
  });

  it('says web apps are off for the team, and nothing about React Native', async () => {
    const root = newApp(false);

    const { error, output } = await world.run(() => init({} as Parameters<typeof init>[0]));

    expect(error?.message).toContain("Web apps are not on for this project's team.");
    expect(`${output}${error?.message}`).not.toContain('React Native');
    expect(isSetUp(root)).toBe(false);
    expect(world.service.requests('createProject')).toEqual([]);
    expect(fs.existsSync(path.join(root, 'sherlo.config.json'))).toBe(false);
  });
});

describe('setting up a web app', () => {
  it('stops when the team features cannot be read, and never calls them off', async () => {
    const root = app();
    world.service.refuse('listTeams', { errorType: 'InternalError', message: 'service down' });

    const { error } = await setUp();

    expect(error).toBeDefined();
    expect(error?.message).not.toContain('Web apps are not on');
    expect(isSetUp(root)).toBe(false);
  });

  it('writes the web guide for the coding agent', async () => {
    const root = app();

    await setUp();

    const guide = fs.readFileSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'), 'utf8');
    expect(guide).toContain('@sherlo/web/scenes');
    expect(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8')).toContain('sherlo-tests');
  });

  it('gives a web app the workflow, the agent skill and the next steps', async () => {
    const root = app();

    const { output } = await world.run(() => init({} as Parameters<typeof init>[0]));

    expect(isSetUp(root)).toBe(true);
    expect(fs.existsSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'))).toBe(true);
    expect(output).toContain('Write your first scenes');
    expect(output).toContain('npx sherlo test');
  });

  it('writes the workflow for a team with agent skills off', async () => {
    const root = app(true, false);

    await setUp();

    expect(isSetUp(root)).toBe(true);
    expect(fs.existsSync(path.join(root, '.agents'))).toBe(false);
  });

  it('builds the site before the test, in the workflow and in the next steps', async () => {
    const root = app();
    addBuildScript(root);
    fs.writeFileSync(
      path.join(root, 'sherlo.config.json'),
      JSON.stringify({ projectId: `${ACME.id}/1`, web: { site: 'dist' } })
    );
    fs.writeFileSync(path.join(root, 'Home.scenes.ts'), '');

    const { output } = await setUp();

    const workflow = fs.readFileSync(path.join(root, '.github/workflows/sherlo.yml'), 'utf8');
    expect(workflow).toMatch(/run: npm run build\n\n\s+- name: 🔍 Run Sherlo/);
    expect(output).toContain('npm run build');
    expect(output).not.toContain('Write your first scenes');
    expect(output).not.toContain("Name your built site's folder");
  });

  it('builds the site of a first setup, whose config names no site folder yet', async () => {
    const root = app();
    addBuildScript(root);

    const { output } = await setUp();

    const workflow = fs.readFileSync(path.join(root, '.github/workflows/sherlo.yml'), 'utf8');
    expect(workflow).toMatch(/run: npm run build\n\n\s+- name: 🔍 Run Sherlo/);
    expect(output).toContain('npm run build');
  });

  it('asks for the site folder while the config names none, also with scenes written', async () => {
    const root = app();
    fs.writeFileSync(path.join(root, 'Home.scenes.tsx'), '');

    const { output } = await setUp();

    expect(output).not.toContain('Write your first scenes');
    expect(output).toContain("Name your built site's folder");
    expect(output).toContain('"web": { "site": "dist" }');
  });

  it('writes nothing when the package manager cannot be told, with the code not on GitHub', async () => {
    const root = app();
    addBuildScript(root);
    fs.rmSync(path.join(root, 'package-lock.json'));
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    execFileSync('git', ['remote', 'add', 'origin', 'https://gitlab.com/acme/app.git'], {
      cwd: root,
    });

    const { error } = await setUp();

    expect(error).toBeDefined();
    expect(fs.existsSync(path.join(root, '.agents'))).toBe(false);
  });

  it('writes nothing of the web into a setup of web apps off', async () => {
    const root = app(false);

    await skill(root);

    const guide = fs.readFileSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'), 'utf8');
    expect(guide).not.toContain('@sherlo/web');
  });
});
