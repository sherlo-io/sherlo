/**
 * `sherlo open --scene` on a web project, with a pretend `@sherlo/web` in the project: the lines it
 * prints, how each ending exits, and that the window is closed whatever ends the command.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { forgetScenesFlag, WEB_PACKAGE_INSTALL_LINE } from '../../../seams';
import { decideScenesBeforeCommands, openSceneOptions } from '../../shared/sceneOptions';
import open from '..';

const PRETEND_PACKAGE = `
import fs from 'fs';

export const openLiveScene = async ({ cwd, sceneId, tell, signal }) => {
  if (sceneId === 'cart--slow') {
    setTimeout(() => process.emit('SIGTERM'));
    await new Promise((resolve) => signal.addEventListener('abort', resolve));
    fs.writeFileSync(cwd + '/closed', sceneId);
    return { kind: 'cannot-open', message: 'Stopped before the scene opened' };
  }
  if (sceneId === 'cart--gone') return { kind: 'no-such-scene', message: 'No scene cart--gone' };

  tell({ kind: 'gap', message: 'GET https://api.example.com/cart' });
  tell({ kind: 'shown', warnings: ['2 views match text "Buy"'] });
  let closed = new Promise(() => {});
  if (sceneId === 'cart--stopped') setTimeout(() => process.emit('SIGINT'));
  else {
    closed = new Promise((resolve) => setTimeout(() => {
      tell({ kind: 'shown', warnings: ['3 views match text "Buy"'] });
      tell({ kind: 'problem', message: 'tap "Buy" found nothing', warnings: ['4 views match'] });
      resolve();
    }));
  }
  const close = async () => fs.writeFileSync(cwd + '/closed', sceneId);
  const address = sceneId === 'cart--own-page' ? undefined : 'http://localhost:3000/cart';
  return { kind: 'opened', address, closed, close };
};
`;

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
  forgetScenesFlag();
  world.savedLogins({ [world.service.url]: { token: 'token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps: true } }]);
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

function webProject(packageCode = PRETEND_PACKAGE): string {
  return world.project({
    'package.json': { dependencies: { '@sherlo/web': '*' } },
    'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    'node_modules/@sherlo/web/package.json': JSON.stringify({
      type: 'module',
      exports: { '.': { default: './index.js' } },
    }),
    'node_modules/@sherlo/web/index.js': packageCode,
  });
}

const closedScene = (root: string) => fs.readFileSync(path.join(root, 'closed'), 'utf8');

describe('sherlo open --scene on a web project', () => {
  it('says where it is open, then each later thing, until the window is closed', async () => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.exitCode).toBe(0);
    const said = [
      'is open in the browser at http://localhost:3000/cart',
      '2 views match text "Buy"',
      'GET https://api.example.com/cart',
      'drawn again',
      '3 views match text "Buy"',
      'tap "Buy" found nothing',
      '4 views match',
    ].map((words) => run.output.indexOf(words));
    expect(said).not.toContain(-1);
    expect(said).toEqual([...said].sort((a, b) => a - b));
    expect(run.output.split('drawn again')).toHaveLength(2);
    expect(closedScene(root)).toBe('cart--full');
  });

  it('names no address for a scene that opens a page of its own', async () => {
    webProject();

    const run = await world.run(() => open({ scene: 'cart--own-page' }));

    expect(run.exitCode).toBe(0);
    expect(run.output).toMatch(/is open in the browser\n/);
  });

  it('closes the window when the command is stopped, and exits as an interrupt', async () => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--stopped' }));

    expect(run.exitCode).toBe(130);
    expect(closedScene(root)).toBe('cart--stopped');
  });

  it('stops a scene still opening, and prints no refusal of it', async () => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--slow' }));

    expect(run.exitCode).toBe(143);
    expect(run.output).not.toContain('Stopped before');
    expect(closedScene(root)).toBe('cart--slow');
  });

  it("ends on a block with the package's reason when nothing opened", async () => {
    webProject();

    const run = await world.run(() => open({ scene: 'cart--gone' }));

    expect(run.exitCode).toBe(1);
    expect(run.output).toContain('No scene cart--gone');
  });

  it('asks to update a package too old to open a scene', async () => {
    webProject('export const listScenes = async () => [];');

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.error?.message).toContain('too old to open a scene');
    expect(run.error?.message).toContain(WEB_PACKAGE_INSTALL_LINE);
  });

  it('says how to install a package that is listed and not installed', async () => {
    world.project({
      'package.json': { dependencies: { '@sherlo/web': '*' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4' },
    });

    const run = await world.run(() => open({ scene: 'cart--full' }));

    expect(run.error?.message).toContain('could not be loaded from this project');
    expect(run.error?.message).toContain(WEB_PACKAGE_INSTALL_LINE);
  });

  it('installs the published package under the name it is imported by', () => {
    expect(WEB_PACKAGE_INSTALL_LINE).toBe(
      'npm install --save-dev @sherlo/web@npm:@sherlo-io/web@dev'
    );
  });

  it('asks for a scene when given a story', async () => {
    webProject();

    const run = await world.run(() => open({ story: 'cart--full' }));

    expect(run.error?.message).toContain(
      'no stories to open with `--story`: name a scene with `--scene <id>`'
    );
    expect(run.error?.message).toContain('npx sherlo capture --list');
  });

  it.each([
    ['--wait', { wait: true }],
    ['--port', { port: '8082' }],
    ['--timeout', { timeout: '5' }],
  ])('refuses %s, which is about an app', async (option, passed) => {
    const root = webProject();

    const run = await world.run(() => open({ scene: 'cart--full', ...passed }));

    expect(run.error?.message).toContain(`\`${option}\` does not apply to a run in a browser.`);
    expect(fs.existsSync(path.join(root, 'closed'))).toBe(false);
  });

  it('lists --scene for a web project of a team with scenes off', async () => {
    webProject();

    await world.run(() => decideScenesBeforeCommands(['open']));

    expect(openSceneOptions()).toEqual(['scene']);
  });
});
