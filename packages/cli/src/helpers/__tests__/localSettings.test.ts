/**
 * What a command reads about the computer it runs on: the app's config, the port it was given,
 * whether the team has scenes, and which web app its links name.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import { type ProjectFiles } from '../../__tests__/outsideWorld/project';
import start from '../../start';
import { getAppDomain, readAppConfig, readPort, runExpoConfig } from '..';

let world: OutsideWorld;
let argv: string[];

beforeEach(async () => {
  world = await openOutsideWorld();
  argv = process.argv;
});

afterEach(async () => {
  process.argv = argv;
  await world.close();
});

describe('the local settings', () => {
  it('the app config is read from app.json or app.config', async () => {
    const printed = { name: 'From Code' };
    world.programs.on('npx', {
      argsInclude: 'expo config --json --type public',
      stdout: JSON.stringify(printed),
    });
    const code = 'module.exports = {};';
    const rows: [string, ProjectFiles, object | null, number][] = [
      ['app.json', { 'app.json': { expo: { jsEngine: 'jsc' } } }, { jsEngine: 'jsc' }, 0],
      ['a bare React Native app.json', { 'app.json': { name: 'App' } }, null, 0],
      ['an app.json that is not JSON', { 'app.json': '{ not json' }, null, 0],
      ['no config', {}, null, 0],
      ['app.config.js', { 'app.config.js': code }, printed, 1],
      ['app.config.ts', { 'app.config.ts': code }, printed, 1],
    ];
    let expoRuns = 0;
    for (const [name, files, config, runs] of rows) {
      const projectRoot = world.project(files);
      expoRuns += runs;

      expect(await readAppConfig(projectRoot, runExpoConfig), name).toEqual(config);
      expect(world.programs.calls('npx'), name).toHaveLength(expoRuns);
    }

    world.programs.on('npx', { code: 1, stderr: 'the config threw' });
    const broken = world.project({ 'app.config.js': code });
    expect((await world.run(() => readAppConfig(broken, runExpoConfig))).value).toBeNull();
  });

  it('the local server port has a default and a range', async () => {
    expect(readPort(undefined)).toBe(8081);
    for (const [passed, port] of [
      ['1', 1],
      ['8082', 8082],
      ['65535', 65535],
    ] as const) {
      expect(readPort(passed), passed).toBe(port);
    }

    for (const passed of ['0', '-1', '65536', '80.5', 'metro', '']) {
      const run = await world.run(() => readPort(passed));

      expect(run.error?.message, passed).toContain(
        `\`--port\` takes a port number, and \`${passed}\` is not one.`
      );
    }
  });

  it('scene options show only when scenes are on', async () => {
    // The team of the project in the config is the second one listed; the first says the opposite.
    const teams = (scenes: boolean) =>
      [
        { id: 'tm000000', name: 'Other', flag: !scenes },
        { id: 'tm000001', name: 'Team', flag: scenes },
      ].map(({ id, name, flag }) => ({
        id,
        name,
        role: 'owner',
        projectsCount: 1,
        featureFlags: { scenes: flag, agentSkills: false },
      }));
    world.project({ 'sherlo.config.json': { projectId: 'tm000001/7' } });
    const login = { [world.service.url]: { token: 'the-login', email: 'anna@example.com' } };
    const help = async (command: string) => {
      process.argv = ['node', 'sherlo', command, '--help'];
      const run = await world.run(() => start());
      return run.output;
    };

    world.savedLogins(login);
    world.service.answer('listTeams', teams(true));
    const openHelp = await help('open');
    expect(openHelp).toContain('--scene <id>');
    expect(openHelp).toContain('it also lists your scenes, and a click runs one live');
    const capture = await help('capture');
    for (const option of ['--scene <id>', '--all-scenes', '--discover', '--png']) {
      expect(capture).toContain(option);
    }
    expect(world.service.requests('listTeams')).toHaveLength(2);

    const off: [string, () => void][] = [
      ['the team has them off', () => world.service.answer('listTeams', teams(false))],
      [
        'the service cannot say',
        () => world.service.refuse('listTeams', { errorType: 'Internal', message: 'no' }),
      ],
      ['nobody is logged in', () => world.savedLogins({})],
    ];
    for (const [name, arrange] of off) {
      arrange();
      for (const command of ['open', 'capture']) {
        const output = await help(command);

        expect(output, name).toContain(`Usage: sherlo ${command}`);
        if (command === 'open') expect(output, name).not.toMatch(/scene/i);
        for (const option of ['--scene <id>', '--all-scenes', '--discover', '--png']) {
          expect(output, name).not.toContain(option);
        }
      }
    }
    // Without a login nothing is asked.
    expect(world.service.requests('listTeams')).toHaveLength(6);

    world.savedLogins(login);
    await help('test');
    expect(world.service.requests('listTeams')).toHaveLength(6);
  });

  it('links follow the API address unless SHERLO_APP_URL is set', () => {
    const live = 'https://app.sherlo.io';
    const dev = 'https://dev.app.sherlo.io';
    const devApi = 'https://dev-api.sherlo.io/graphql';
    const rows: [string | undefined, string | undefined, string][] = [
      [undefined, 'https://api.sherlo.io/graphql', live],
      [undefined, devApi, dev],
      [undefined, 'http://localhost:4000/graphql', live],
      [undefined, 'not an address', live],
      ['https://app.example.test/', devApi, 'https://app.example.test'],
    ];
    for (const [appUrl, apiUrl, address] of rows) {
      delete process.env.SHERLO_APP_URL;
      if (appUrl) process.env.SHERLO_APP_URL = appUrl;
      process.env.SHERLO_API_URL = apiUrl;

      expect(getAppDomain(), `${appUrl} ${apiUrl}`).toBe(address);
    }

    // With no API address chosen, the client that was built says which it talks to.
    delete process.env.SHERLO_APP_URL;
    delete process.env.SHERLO_API_URL;
    expect(getAppDomain(undefined, undefined, 'dev')).toBe(dev);
    expect(getAppDomain(undefined, undefined, 'prod')).toBe(live);
  });
});
