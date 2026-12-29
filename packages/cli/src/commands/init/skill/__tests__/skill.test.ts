/**
 * Setup leaves the person's coding agent a guide in both agent skill folders, and a marked section
 * pointing at it in AGENTS.md, and in CLAUDE.md when that file stands on its own. Whether the team
 * has scenes on comes from the service.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import { forgetScenesFlag, settleTeamFlags } from '../../../../seams';
import { skill } from '..';

const GUIDE_FOLDERS = ['.agents/skills/sherlo-tests', '.claude/skills/sherlo-tests'];
const STORIES_POINTER =
  'For finding untested screens or writing Sherlo stories, use the sherlo-tests skill first';
const SCENES_POINTER =
  'For finding untested screens or writing Sherlo stories or scenes, use the sherlo-tests skill first';

/** The guide as the CLI package ships it, holding every version. */
const SOURCE = fs.readFileSync(
  path.join(__dirname, '..', '..', '..', '..', '..', 'skill', 'SKILL.md'),
  'utf8'
);

/** Every block of the source between a marker and its closing one, with the readers that keep it. */
function sourceBlocks(): { readers: string[]; text: string }[] {
  const pattern = /^<!-- ([a-z ]+) -->\n([\s\S]*?)\n<!-- \/\1 -->$/gm;
  return [...SOURCE.matchAll(pattern)].map((match) => ({
    readers: match[1]!.split(' '),
    text: match[2]!,
  }));
}

let world: OutsideWorld;
let root: string;

beforeEach(async () => {
  world = await openOutsideWorld();
  root = world.project({});
});

afterEach(async () => {
  forgetScenesFlag();
  await world.close();
});

/** The team's scenes switch, asked of the service as setup asks it. */
async function teamHasScenes(scenes: boolean): Promise<void> {
  world.service.answer('listTeams', [{ id: 'tm000001', featureFlags: { scenes } }]);
  await settleTeamFlags('tm000001/1', undefined, 'a-token');
}

/** A project listing `@sherlo/web`, logged in, of a team with web apps on. */
function projectTakesTheBrowserRoad(): void {
  write('package.json', JSON.stringify({ dependencies: { '@sherlo/web': '*' } }));
  write('sherlo.config.json', JSON.stringify({ projectId: 'tm000001/1' }));
  world.savedLogins({ [world.service.url]: { token: 'a-token', email: 'team@sherlo.io' } });
  world.service.answer('listTeams', [{ id: 'tm000001', featureFlags: { webApps: true } }]);
}

function read(file: string): string {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function write(file: string, content: string): void {
  fs.writeFileSync(path.join(root, file), content);
}

function section(...lines: string[]): string {
  return `<!-- sherlo-tests:start -->\n${lines.join('\n')}\n<!-- sherlo-tests:end -->\n`;
}

describe('the skill setup writes', () => {
  it('writes the same guide to both agent skill folders and points AGENTS.md at it, saying nothing', async () => {
    const result = await world.run(() => skill(root));

    expect(result.output).toBe('');
    expect(read(`${GUIDE_FOLDERS[0]}/SKILL.md`)).toBe(read(`${GUIDE_FOLDERS[1]}/SKILL.md`));
    expect(read('AGENTS.md')).toBe(section(`${STORIES_POINTER}.`));
    expect(fs.existsSync(path.join(root, 'CLAUDE.md'))).toBe(false);
  });

  it("keeps one marked section however often it runs, after the person's own text", async () => {
    write('AGENTS.md', '# Our agents\n\nKeep tests green.\n');

    await skill(root);
    await skill(root);
    await teamHasScenes(true);
    await skill(root);

    expect(read('AGENTS.md')).toBe(
      `# Our agents\n\nKeep tests green.\n\n${section(`${SCENES_POINTER}.`)}`
    );
  });

  it.each([
    ['gets the section when it stands on its own', '# Rules\n', true],
    ['gets it when a sentence only names AGENTS.md', '# Rules\n\nSee @AGENTS.md for more.\n', true],
    ['is left alone when a line of it imports AGENTS.md', '# Rules\n\n@AGENTS.md\n', false],
  ])('CLAUDE.md %s', async (_case, claude, getsSection) => {
    write('CLAUDE.md', claude);

    await skill(root);
    await skill(root);

    expect(read('CLAUDE.md')).toBe(
      getsSection ? `${claude}\n${section(`${STORIES_POINTER}.`)}` : claude
    );
  });

  it("in a monorepo writes at the repository's root, one line for each app set up", async () => {
    const setUpIn = async (app: string) => {
      fs.mkdirSync(path.join(root, 'apps', app), { recursive: true });
      process.chdir(path.join(root, 'apps', app));
      await skill(root);
    };
    const lineFor = (pointer: string, app: string) =>
      `${pointer}, and run its commands in apps/${app}.`;

    await setUpIn('a');
    await setUpIn('b');
    await setUpIn('b');

    expect(read('AGENTS.md')).toBe(
      section(lineFor(STORIES_POINTER, 'a'), lineFor(STORIES_POINTER, 'b'))
    );
    expect(fs.existsSync(path.join(root, GUIDE_FOLDERS[0]!, 'SKILL.md'))).toBe(true);
    expect(fs.readdirSync(path.join(root, 'apps', 'a'))).toEqual([]);

    // A rerun after the team turned scenes on changes that app's line, where it stands.
    await teamHasScenes(true);
    await setUpIn('a');

    expect(read('AGENTS.md')).toBe(
      section(lineFor(SCENES_POINTER, 'a'), lineFor(STORIES_POINTER, 'b'))
    );
  });

  it('points a web project at scenes alone, in the line a rerun replaces', async () => {
    write('AGENTS.md', section(`${SCENES_POINTER}.`));
    projectTakesTheBrowserRoad();

    await skill(root);

    expect(read('AGENTS.md')).toBe(
      section(
        'For finding untested screens or writing Sherlo scenes, use the sherlo-tests skill first.'
      )
    );
  });

  it.each([
    ['stories', 'npx sherlo capture --story <id>', /@sherlo\/web|\b(web|browser|desktop)\b/i],
    ['scenes', 'npx sherlo capture --scene <id>', /@sherlo\/web|\b(web|browser|desktop)\b/i],
    [
      'web',
      'npx sherlo capture --scene <id>',
      /storybook|simulator|suggest|--story|open --scene|--discover/i,
    ],
  ] as const)(
    "the %s reader's guide keeps its blocks whole, and no word meant for others",
    async (reader, command, othersWords) => {
      if (reader === 'web') projectTakesTheBrowserRoad();
      else await teamHasScenes(reader === 'scenes');

      await skill(root);
      const guide = read(`${GUIDE_FOLDERS[0]}/SKILL.md`);

      expect(guide).toMatch(/^---\nname: sherlo-tests\ndescription: /);
      expect(guide.match(/^description: /gm)).toHaveLength(1);
      expect(guide).not.toMatch(/<!-- \/?(stories|scenes|web)\b/);
      const blocks = sourceBlocks();
      expect(blocks.filter((block) => block.readers.includes(reader)).length).toBeGreaterThan(0);
      for (const block of blocks) {
        if (block.readers.includes(reader)) expect(guide).toContain(block.text);
        else expect(guide).not.toContain(block.text);
      }
      expect(guide).toContain(command);
      expect(guide).toContain('npx sherlo view <build number> --json');
      expect(guide).not.toMatch(othersWords);
    }
  );

  it('says nothing of scenes in the guide of a team with scenes off', async () => {
    await teamHasScenes(false);

    await skill(root);

    expect(read(`${GUIDE_FOLDERS[0]}/SKILL.md`)).not.toMatch(/scene/i);
  });

  it('ships a guide whose block markers name known readers and close in turn, never nested', () => {
    const markers = SOURCE.split('\n').filter((line) => /^<!-- \/?[a-z ]+ -->$/.test(line));
    const opening = markers.filter((_, index) => index % 2 === 0);

    expect(markers).toEqual(
      opening.flatMap((marker) => [marker, marker.replace('<!-- ', '<!-- /')])
    );
    for (const marker of opening) {
      expect(marker).toMatch(/^<!-- (stories|scenes|web)( (stories|scenes|web))* -->$/);
    }
  });

  it("walks a signed-in screen through the app's own mocks, with a logged-in user", async () => {
    await teamHasScenes(true);

    await skill(root);
    const guide = read(`${GUIDE_FOLDERS[0]}/SKILL.md`);
    const walkthrough = guide.slice(guide.indexOf('### A screen behind a login'));
    const steps = [
      'Find where the app keeps its session.',
      'Give the logged-in user in `appMocks`.',
      'export const SIGNED_IN_USER',
      'export const appMocks = given(',
      'Capture the signed-in screen.',
      'npx sherlo capture --scene <id>',
    ].map((step) => walkthrough.indexOf(step));

    expect(guide).toContain('### A screen behind a login');
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
});
