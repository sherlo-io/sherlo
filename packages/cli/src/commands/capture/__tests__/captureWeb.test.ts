/**
 * `sherlo capture` on a web project, with a pretend `@sherlo/web` in the project: the flag that
 * opens the road, a scene kept, a scene that stops, and the review page's report of both.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { forgetScenesFlag, takesBrowserRoad } from '../../../seams';
import open from '../../open';
import { decideScenesBeforeCommands } from '../../shared';
import capture from '..';

const PRETEND_PACKAGE = `
import fs from 'fs';

const browser = { browser: 'chromium', browserVersion: '1', scale: 1 };
const devices = {
  mobile: { ...browser, screenWidth: 300, screenHeight: 600 },
  desktop: { ...browser, screenWidth: 800, screenHeight: 600 },
  person: { ...browser, screenWidth: 800, screenHeight: 600 },
  agent: { ...browser, screenWidth: 800, screenHeight: 600 },
};

export const WEB_DEVICES = devices;

export const listScenes = async () =>
  SCENE_IDS.map((id) => ({ id, ...(id.startsWith('cli--') && { terminal: true }) }));
export const captureScene = async ({ sceneId, pngPath, target, theme, locale, textTree }) => {
  if (!SCENE_IDS.includes(sceneId)) return { kind: 'no-such-scene', message: 'No scene has the id' };
  const look = { ...(theme && { theme }), ...(locale && { locale }) };
  const device = { ...devices[target], ...look };
  fs.writeFileSync(pngPath, [sceneId, target, ...Object.values(look)].join(' '));
  if (sceneId === 'cart--narrow' && target === 'mobile') {
    return { kind: 'never-reached', message: 'text "Pay" never showed', device };
  }
  if (sceneId === 'cart--moving') {
    const movingArea = { x: 40, y: 30, width: 20, height: 10 };
    const long = { isScrollable: true, scrollViewportCount: 3, isTruncated: false };
    return { kind: 'scene', device, words: ['Pay'], hasMovingElement: true, movingArea, ...long };
  }
  if (sceneId === 'cart--full') {
    fs.writeFileSync(pngPath.replace(/png$/, 'inspector.json'), '{"density":1}');
  }
  return sceneId === 'cart--full' || sceneId === 'cart--narrow'
    ? { kind: 'scene', device, words: ['Pay'], warnings: ['2 views match text "Pay"'], fileText: 'the scene file',
        ...(textTree && (textTree.area === 'gone'
          ? { textTreeProblem: 'No element on the screen has the test id "gone".' }
          : { textTree: '- button "Pay"\\n- text: ' + (textTree.area ?? 'whole page') })) }
    : { kind: 'play-failed', message: 'tap "Buy" found nothing', device };
};
export const closeBrowser = async () => {};
`;

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  forgetScenesFlag();
  world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

function webProject(
  sceneIds = ['cart--full', 'cart--broken'],
  devices?: object[],
  pretendPackage = PRETEND_PACKAGE
): string {
  return world.project({
    'package.json': { dependencies: { '@sherlo/web': '*' } },
    'sherlo.config.json': { projectId: 'k3j9x2ab/4', devices },
    'node_modules/@sherlo/web/package.json': JSON.stringify({
      type: 'module',
      exports: { '.': { default: './index.js' } },
    }),
    'node_modules/@sherlo/web/index.js': `const SCENE_IDS = ${JSON.stringify(sceneIds)};${pretendPackage}`,
  });
}

const flag = (webApps: boolean) =>
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps } }]);

describe('the web apps flag', () => {
  it('opens the browser road only when it is on', async () => {
    const root = webProject();
    flag(true);
    expect(await takesBrowserRoad(root)).toBe(true);

    forgetScenesFlag();
    flag(false);
    expect(await takesBrowserRoad(root)).toBe(false);
  });

  it('says nothing when the team has it off', async () => {
    const root = webProject();
    flag(false);

    const run = await world.run(async () => void (await takesBrowserRoad(root)));

    expect(run.output).toBe('');
  });

  it('reads off and says why when the service refuses the question', async () => {
    const root = webProject();
    world.service.refuse('listTeams', { errorType: 'ValidationError', message: 'no webApps' });

    const run = await world.run(async () => void (await takesBrowserRoad(root)));

    expect(run.output).toContain('Web scenes are off for this run: ');
    expect(await takesBrowserRoad(root)).toBe(false);
  });

  it('reads off and names the login when nobody is logged in', async () => {
    const root = webProject();
    world.savedLogins({});
    flag(true);

    const run = await world.run(async () => void (await takesBrowserRoad(root)));

    expect(run.output).toContain('Run `npx sherlo login`');
    expect(await takesBrowserRoad(root)).toBe(false);
  });

  it.each([
    ['a project token', 'SHERLO_TOKEN', 'a-project-token'],
    ['GitHub Actions', 'GITHUB_ACTIONS', 'true'],
  ])('is left to the service on %s with no saved login', async (_case, variable, value) => {
    const root = webProject();
    world.savedLogins({});
    process.env[variable] = value;

    const run = await world.run(async () => void (await takesBrowserRoad(root)));

    expect(run.output).toBe('');
    expect(await takesBrowserRoad(root)).toBe(true);
    expect(world.service.requests('listTeams')).toEqual([]);
  });

  it('is still asked with a saved login beside a project token', async () => {
    const root = webProject();
    process.env.SHERLO_TOKEN = 'a-project-token';
    flag(false);

    expect(await takesBrowserRoad(root)).toBe(false);
  });

  it('is not asked for a React Native project', async () => {
    world.project({
      'package.json': { dependencies: { 'react-native': '*' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    });
    flag(true);

    await world.run(() => decideScenesBeforeCommands(['capture']));

    // The one request is the scenes flag's, as before.
    expect(world.service.requests('listTeams')).toHaveLength(1);
  });
});

describe('sherlo capture on a web project', () => {
  it('says web scenes are off, not a native error, with web apps off', async () => {
    webProject();
    flag(false);

    const run = await world.run(() => capture({ scene: 'cart--full' }));

    expect(run.error?.message).toContain('this project has no React Native app to test');
  });

  it.each([{}, { story: 'cart--full' }])('asks for a scene when given %o', async (options) => {
    webProject();
    flag(true);

    const run = await world.run(() => capture(options));

    expect(run.error?.message).toContain('needs the scene to capture: `--scene <id>`');
    expect(run.error?.message).toContain('npx sherlo capture --list');
  });

  it.each([
    ['--logs', { logs: true }],
    ['--port', { port: '8082' }],
  ])('refuses %s, which is about an app', async (option, passed) => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', ...passed }));

    expect(run.error?.message).toContain(`\`${option}\` does not apply to a run in a browser.`);
  });

  it('still asks a React Native project for a story', async () => {
    world.project({ 'package.json': { dependencies: { 'react-native': '*' } } });

    const run = await world.run(() => capture({}));

    expect(run.error?.message).toContain('needs the story to capture: `--story <id>`');
    expect(world.service.requests()).toEqual([]);
  });

  it('lists the scenes', async () => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ list: true, json: true }));

    expect(JSON.parse(run.output)).toEqual(['cart--full', 'cart--broken']);
  });

  it('keeps a scene and saves its picture', async () => {
    const root = webProject();
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', png: 'out.png' }));

    expect(run.error).toBeUndefined();
    expect(run.exitCode).toBe(0);
    expect(fs.readFileSync(path.join(root, 'out.png'), 'utf8')).toBe('cart--full desktop');
    expect(fs.readFileSync(path.join(root, 'out.mobile.png'), 'utf8')).toBe('cart--full mobile');
    const captures = path.join(root, '.sherlo/captures');
    const folders = fs.readdirSync(captures);
    expect(folders).toHaveLength(2);
    for (const folder of folders) {
      expect(fs.readdirSync(path.join(captures, folder))).toEqual([
        'device.json',
        'record.json',
        'screen.inspector.json',
        'screen.png',
      ]);
    }
    const report = await world.run(() => open({ json: true }));
    const listed = JSON.parse(report.output).captures;
    expect(listed).toHaveLength(2);
    expect(listed).toEqual(
      expect.arrayContaining(
        [300, 800].map((screenWidth) =>
          expect.objectContaining({
            id: 'cart--full',
            device: expect.objectContaining({ browser: 'chromium', screenWidth }),
            record: expect.objectContaining({ ending: { kind: 'captured' } }),
          })
        )
      )
    );
  });

  it('draws a scene in each look of the config, each picture and capture its own', async () => {
    const root = webProject(
      ['cart--full'],
      [
        { id: 'web.desktop' },
        { id: 'web.desktop', theme: 'dark' },
        { id: 'web.mobile', theme: 'dark', locale: 'pl_PL' },
        { id: 'iphone.15.pro', osVersion: '17' },
      ]
    );
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', png: 'out.png' }));

    expect(run.exitCode).toBe(0);
    expect(run.output.split('in a browser: iphone.15.pro')).toHaveLength(2);
    expect(run.output).toContain('cart--full (desktop) captured');
    expect(run.output).toContain('cart--full (desktop, dark) captured');
    expect(run.output).toContain('cart--full (mobile, dark, pl_PL) captured');
    const saved = (name: string) => fs.readFileSync(path.join(root, name), 'utf8');
    expect(saved('out.png')).toBe('cart--full desktop');
    expect(saved('out.dark.png')).toBe('cart--full desktop dark');
    expect(saved('out.mobile.dark.pl_PL.png')).toBe('cart--full mobile dark pl_PL');
    const folders = fs.readdirSync(path.join(root, '.sherlo/captures'));
    expect(folders.map((name) => name.split('_cart--full_')[1]).sort()).toEqual([
      'desktop',
      'desktop_dark',
      'mobile_dark_pl_PL',
    ]);
  });

  it('makes no bare picture name when no desktop is in the default look', async () => {
    const root = webProject(['cart--full'], [{ id: 'web.desktop', theme: 'dark' }]);
    flag(true);

    await world.run(() => capture({ scene: 'cart--full', png: 'out.png' }));

    expect(fs.existsSync(path.join(root, 'out.dark.png'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'out.png'))).toBe(false);
  });

  it('prints JSON alone, and the report compares a look only with itself', async () => {
    const root = webProject(
      ['cart--full'],
      [{ id: 'web.desktop' }, { id: 'web.desktop', theme: 'dark' }, { id: 'iphone.15.pro' }]
    );
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', json: true }));

    expect(JSON.parse(run.output).scenes).toMatchObject([
      { record: { target: 'desktop' } },
      { record: { target: 'desktop', theme: 'dark' } },
    ]);
    const report = await world.run(() => open({ json: true }));
    const listed = JSON.parse(report.output).captures;
    expect(listed).toHaveLength(2);
    // The two pictures differ, so one compared with the other look would read as changed.
    expect(listed.filter((kept: object) => 'previousPicture' in kept)).toEqual([]);
    expect(fs.readdirSync(path.join(root, '.sherlo/captures'))).toHaveLength(2);
  });

  it('keeps no picture of a look that an older package of the project did not draw', async () => {
    const root = webProject(
      ['cart--full'],
      [{ id: 'web.desktop' }, { id: 'web.desktop', theme: 'dark' }],
      PRETEND_PACKAGE.replace(/const look = .*/, 'const look = {};')
    );
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', png: 'out.png' }));

    expect(run.error?.message).toContain('too old to draw a scene in another theme or locale');
    expect(run.error?.message).toContain('npm install --save-dev @sherlo/web@');
    expect(fs.existsSync(path.join(root, 'out.png'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'out.dark.png'))).toBe(false);
    expect(fs.readdirSync(path.join(root, '.sherlo/captures'))).toHaveLength(1);
  });

  it('refuses a locale that does not exist before any browser opens', async () => {
    webProject(['cart--full'], [{ id: 'web.desktop', locale: 'xx_XX' }]);
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full' }));

    expect(`${run.output}${run.error}`).toContain('Unknown device locale "xx_XX" in config');
    expect(run.output).not.toContain('captured');
  });

  it('ends on a block and says why when the picture cannot be saved', async () => {
    webProject();
    flag(true);

    const run = await world.run(() =>
      capture({ scene: 'cart--full', png: 'missing/out.png', json: true })
    );

    expect(run.exitCode).toBe(1);
    const { scenes } = JSON.parse(run.output);
    expect(scenes).toHaveLength(2);
    for (const scene of scenes) expect(scene.pngError).toContain('ENOENT');
  });

  it.each([
    ['alone', { scene: 'cart--moving' }],
    ['in a run of every scene', { allScenes: true }],
  ])('keeps the picture of a moving scene, never settled as on a phone, %s', async (_, options) => {
    const root = webProject(['cart--moving']);
    flag(true);

    const run = await world.run(() => capture(options));

    expect(run.output).toContain('never settled - still changing: 20x10 at 40,30');
    // The phone's hint fakes a module, which a web scene's mocks cannot.
    expect(run.output).not.toContain('kept moving');
    expect(run.output).not.toContain('Fake the module');
    expect(run.exitCode).toBe(1);
    const captures = path.join(root, '.sherlo/captures');
    const kept = path.join(captures, fs.readdirSync(captures)[0]);
    expect(fs.readFileSync(path.join(kept, 'screen.png'), 'utf8')).toMatch(/^cart--moving /);
    expect(JSON.parse(fs.readFileSync(path.join(kept, 'record.json'), 'utf8'))).toMatchObject({
      kind: 'scene',
      hasMovingElement: true,
      movingArea: { x: 40, y: 30, width: 20, height: 10 },
      isScrollable: true,
      scrollViewportCount: 3,
      isTruncated: false,
    });
    const report = await world.run(() => open({ json: true }));
    expect(JSON.parse(report.output).captures[0].record.ending).toEqual({
      kind: 'never-settled',
      stillMoving: ['20x10 at 40,30'],
    });
  });

  it('prints the text tree of the page, or of one element, in place of its words', async () => {
    webProject();
    flag(true);

    const page = await world.run(() => capture({ scene: 'cart--full', tree: true }));
    const element = await world.run(() => capture({ scene: 'cart--full', area: 'total' }));
    const record = await world.run(() => capture({ scene: 'cart--full', json: true }));

    expect(page.output).toContain('   - button "Pay"\n   - text: whole page\n');
    expect(page.output).not.toContain('   Pay\n');
    expect(element.output).toContain('   - text: total\n');
    expect(element.exitCode).toBe(0);
    expect(JSON.parse(record.output).scenes[0].record).not.toHaveProperty('textTree');
  });

  it('keeps the picture and ends on a block when no element has the test id', async () => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full', area: 'gone', png: 'o.png' }));

    expect(run.output).toContain('No element on the screen has the test id "gone".');
    expect(run.output).toContain('Picture saved to o.png');
    expect(run.exitCode).toBe(1);
  });

  it.each([
    ['with every scene', { allScenes: true }],
    ['with the list', { list: true }],
    ['alone', {}],
  ])('takes --area only with --scene, not %s', async (_case, options) => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ area: 'total', ...options }));

    expect(run.error?.message).toContain('takes `--area` only with `--scene`');
  });

  it('refuses --area on a React Native project', async () => {
    world.project({ 'package.json': { dependencies: { 'react-native': '*' } } });

    const run = await world.run(() => capture({ scene: 'cart--full', area: 'total' }));

    expect(run.error?.message).toContain('`--area` does not apply to a run on a phone.');
  });

  it('prints what to mend in a scene that was captured, and keeps it', async () => {
    const root = webProject();
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full' }));

    expect(run.exitCode).toBe(0);
    expect(run.output).toContain('◦  2 views match text "Pay"');
    const captures = path.join(root, '.sherlo/captures');
    const kept = path.join(captures, fs.readdirSync(captures)[0]);
    expect(JSON.parse(fs.readFileSync(path.join(kept, 'record.json'), 'utf8'))).toMatchObject({
      kind: 'scene',
      warnings: ['2 views match text "Pay"'],
    });
  });

  it.each([
    ['alone', { scene: 'cart--full', json: true }],
    ['in a run of every scene', { allScenes: true, json: true }],
  ])("keeps the scene's file and does not print it, %s", async (_, options) => {
    const root = webProject(['cart--full']);
    flag(true);

    const run = await world.run(() => capture(options));

    expect(run.output).toContain('2 views match text');
    expect(run.output).not.toContain('the scene file');
    const captures = path.join(root, '.sherlo/captures');
    const kept = path.join(captures, fs.readdirSync(captures)[0]);
    expect(fs.readFileSync(path.join(kept, 'record.json'), 'utf8')).toContain('the scene file');
  });

  it('runs every scene and ends on a block when one stops', async () => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ allScenes: true }));

    expect(run.exitCode).not.toBe(0);
    expect(run.output).toContain('tap "Buy" found nothing');
    const report = await world.run(() => open({ json: true }));
    expect(JSON.parse(report.output).summary).toMatchObject({
      capturedCount: 2,
      notCapturedCount: 2,
    });
  });

  it('tells the two screens apart, and counts a scene as the worse of them', async () => {
    webProject(['cart--full', 'cart--narrow']);
    flag(true);

    const run = await world.run(() => capture({ allScenes: true }));

    expect(run.output).toContain('cart--narrow (mobile) never reached');
    expect(run.output).toContain('cart--narrow (desktop) captured');
    expect(run.output).toContain(
      '2 scenes: 1 captured, 0 never settled, 1 never reached, 0 failed'
    );
    expect(run.exitCode).toBe(1);

    const asJson = await world.run(() => capture({ scene: 'cart--narrow', json: true }));
    expect(JSON.parse(asJson.output).scenes).toMatchObject([
      { sceneId: 'cart--narrow', record: { target: 'mobile', kind: 'never-reached' } },
      { sceneId: 'cart--narrow', record: { target: 'desktop', kind: 'scene' } },
    ]);
  });

  it('says once that there is no such scene', async () => {
    webProject();
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--gone' }));

    expect(run.output.split('No scene has the id')).toHaveLength(2);
    expect(run.output).not.toContain('(mobile)');
    expect(run.exitCode).toBe(1);
  });

  const MIXED = ['cart--full', 'cli--help'];

  it('draws a terminal scene for its readers and a page on the other screens', async () => {
    webProject(MIXED, [{ id: 'web.desktop' }, { id: 'web.person' }, { id: 'web.agent' }]);
    flag(true);

    const run = await world.run(() => capture({ allScenes: true, json: true }));

    const drawn = JSON.parse(run.output).scenes.map(
      ({ sceneId, record }: { sceneId: string; record: { target: string } }) =>
        `${sceneId} ${record.target}`
    );
    expect(drawn).toEqual(['cart--full desktop', 'cli--help person', 'cli--help agent']);
  });

  it.each([
    [{ allScenes: true }, undefined, 'terminal scenes: cli--help.', '"web.person" or "web.agent"'],
    [{ scene: 'cli--help' }, undefined, 'terminal scenes: cli--help.', '"web.person"'],
    [{ allScenes: true }, [{ id: 'web.agent' }], 'page scenes: cart--full.', '"web.mobile"'],
  ])(
    'refuses %o on devices %o before anything is drawn',
    async (options, devices, names, toAdd) => {
      const root = webProject(MIXED, devices);
      flag(true);

      const run = await world.run(() => capture(options));

      expect(run.error?.message).toContain(names);
      expect(run.error?.message).toContain(toAdd);
      expect(fs.existsSync(path.join(root, '.sherlo/captures'))).toBe(false);
    }
  );

  it.each([
    ['an older package', ''],
    [
      'a package that lists the readable ones',
      "export const listScenesAndBroken = async () => ({ scenes: [{ id: 'cart--full' }] });",
    ],
  ])('draws a scene while another scenes file is broken, with %s', async (_name, listReadable) => {
    const root = webProject(
      ['cart--full'],
      undefined,
      `${PRETEND_PACKAGE.replace(
        'export const listScenes = async () =>',
        "export const listScenes = async () => { throw new Error('broken file'); };\nconst unused = () =>"
      )}\n${listReadable}`
    );
    flag(true);

    const run = await world.run(() => capture({ scene: 'cart--full' }));

    expect(run.error).toBeUndefined();
    expect(fs.existsSync(path.join(root, '.sherlo/captures'))).toBe(true);
  });

  it('asks to update a package that has no person to draw for', async () => {
    webProject(
      MIXED,
      [{ id: 'web.person' }],
      PRETEND_PACKAGE.replace(/export const WEB_DEVICES.*/, '')
    );
    flag(true);

    const run = await world.run(() => capture({ scene: 'cli--help' }));

    expect(run.error?.message).toContain('too old to draw a scene for `web.person`');
    expect(run.error?.message).toContain('npm install --save-dev @sherlo/web@');
  });
});
