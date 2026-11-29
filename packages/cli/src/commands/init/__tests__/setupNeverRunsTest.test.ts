import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { renderNextSteps } from '../../../render/initSteps';

/**
 * SETUP NEVER RUNS `sherlo test` ITSELF (epic init-for-agents, operator 29 Nov 2026, D13): whoever
 * reads the screen, a person or an agent, the first test is printed as the last next step and they
 * run it. Two reads hold it: the renderer over every Storybook state and reader, and every committed
 * init pose that reached setup's last step (its `7_testing` progress call), which is the screen the
 * whole run printed.
 */

const POSES = path.join(__dirname, '../../../../poses/init');
const BUILDING_LINE = 'Building your app so Sherlo can test it';
const LAST_STEP = /Run your first visual test\n\s+npx sherlo test\n*$/;

const STORYBOOK_STATES = [
  'installed',
  'default-setup',
  'example-stories',
  'old-setup',
  'old-setup-example-stories',
  'not-started',
  'not-started-example-stories',
] as const;

function nextStepsOf(
  storybook: (typeof STORYBOOK_STATES)[number],
  reader: 'person' | 'agent'
): string {
  const lines = renderNextSteps({
    storybook,
    storyListUnreadable: null,
    leftOutStory: null,
    storybookFolder: '.rnstorybook',
    storybookIndexFile: '.rnstorybook/index.ts',
    hasStartFile: true,
    storybookMainFile: '.rnstorybook/main.ts',
    storiesFolder: 'src',
    rootRegistration: { registers: 'main' },
    rootComponent: { file: 'App.tsx', found: true, defaultExport: null },
    scenesAppEntry: null,
    reader,
  });
  return stripVTControlCharacters(lines.join('\n'));
}

/** Every committed init pose whose run reached setup's last step, with the screen it printed. */
function finishedSetups(): { name: string; screen: string }[] {
  return fs
    .readdirSync(POSES)
    .filter((file) => file.endsWith('.pose.json'))
    .filter((file) => {
      const pose = JSON.parse(fs.readFileSync(path.join(POSES, file), 'utf8')) as {
        api?: { call: string; with?: { event?: string } }[];
      };
      return (pose.api ?? []).some(
        (call) => call.call === 'trackCliInit' && call.with?.event === '7_testing'
      );
    })
    .map((file) => {
      const name = file.replace(/\.pose\.json$/, '');
      const screen = fs.readFileSync(path.join(POSES, `${name}.txt`), 'utf8');
      return { name, screen: stripVTControlCharacters(screen) };
    });
}

describe('the end of a setup', () => {
  it('setup never runs sherlo test itself, it only prints the command', () => {
    for (const storybook of STORYBOOK_STATES) {
      for (const reader of ['person', 'agent'] as const) {
        const steps = nextStepsOf(storybook, reader);
        expect(steps, `${storybook}, ${reader}`).not.toContain(BUILDING_LINE);
        expect(
          steps.replace(/\n\s*AI agents:.*$/, ''),
          `${storybook}, ${reader}: the last step runs the first test`
        ).toMatch(LAST_STEP);
      }
    }

    const finished = finishedSetups();
    expect(finished.length).toBeGreaterThan(0);
    const building = finished.filter(({ screen }) => screen.includes(BUILDING_LINE));
    expect(building.map(({ name }) => name)).toEqual([]);
    const withoutTheCommand = finished.filter(({ screen }) => !screen.includes('npx sherlo test'));
    expect(withoutTheCommand.map(({ name }) => name)).toEqual([]);
  });
});
