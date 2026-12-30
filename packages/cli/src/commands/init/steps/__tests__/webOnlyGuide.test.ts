/**
 * A web app that is no React Native app, of a team with web apps on, gets the agent skill alone.
 * Which apps count as such, and what their one setup step writes.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { forgetScenesFlag } from '../../../../seams';
import init from '../../init';
import skill from '../../skill/skill';
import webOnlyGuide, { isWebOnlyApp } from '../webOnlyGuide';

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

/** A project listing `dependencies`, logged in, of a team with web apps and agent skills on or off. */
function app(dependencies: Record<string, string>, webApps = true, agentSkills = true): string {
  const root = world.project({
    'package.json': { dependencies },
    'sherlo.config.json': { projectId: 'tm000001/1' },
  });
  world.savedLogins({ [world.service.url]: { token: 'a-token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ id: 'tm000001', featureFlags: { webApps, agentSkills } }]);
  return root;
}

describe('setting up a web app', () => {
  it.each([
    ['a web app of a team with web apps on', { '@sherlo/web': '*' }, true, true],
    ['the same app with web apps off', { '@sherlo/web': '*' }, false, false],
    ['a React Native app', { '@sherlo/web': '*', 'react-native': '*' }, true, false],
    ['an app without @sherlo/web', {}, true, false],
  ])('%s', async (_case, dependencies, webApps, webOnly) => {
    app(dependencies, webApps);

    expect(await isWebOnlyApp()).toBe(webOnly);
  });

  it('stops on a CI credential alone: setup needs a saved login', async () => {
    app({ '@sherlo/web': '*' });
    world.savedLogins({});
    process.env.SHERLO_TOKEN = 'a-project-token';

    await expect(isWebOnlyApp()).rejects.toThrow(
      '`npx sherlo init` needs you to be logged in. Run `npx sherlo login`.'
    );
  });

  it('writes the web guide for the coding agent', async () => {
    const root = app({ '@sherlo/web': '*' });

    await world.run(() => webOnlyGuide());

    const guide = fs.readFileSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'), 'utf8');
    expect(guide).toContain('@sherlo/web/scenes');
    expect(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8')).toContain('sherlo-tests');
  });

  it('is all that `init` does for a web app', async () => {
    const root = app({ '@sherlo/web': '*' });

    const { output } = await world.run(() => init({} as Parameters<typeof init>[0]));

    expect(output).toContain('sherlo-tests');
    expect(fs.existsSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'))).toBe(true);
  });

  it('says there is nothing to set up for a team with agent skills off', async () => {
    const root = app({ '@sherlo/web': '*' }, true, false);

    const { output } = await world.run(() => init({} as Parameters<typeof init>[0]));

    expect(output).toContain('There is nothing to set up in this project.');
    expect(fs.existsSync(path.join(root, '.agents'))).toBe(false);
  });

  it('writes nothing of the web into a setup of web apps off', async () => {
    const root = app({ '@sherlo/web': '*' }, false);

    await skill(root);

    const guide = fs.readFileSync(path.join(root, '.agents/skills/sherlo-tests/SKILL.md'), 'utf8');
    expect(guide).not.toContain('@sherlo/web');
  });
});
