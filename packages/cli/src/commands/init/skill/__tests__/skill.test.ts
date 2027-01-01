/**
 * Setup leaves the person's coding agent a guide in both agent skill folders, and a marked section
 * pointing at it in AGENTS.md, and in CLAUDE.md when that file stands on its own. Whether the team
 * has scenes on comes from the service.
 */
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../../__tests__/outsideWorld';
import {
  checkSceneStructure,
  forgetScenesFlag,
  settleTeamFlags,
  shippedReferences,
  shippedSkillText,
} from '../../../../seams';
import agentSkill from '../../steps/agentSkill';
import { skill } from '..';

const GUIDE_FOLDERS = ['.agents/skills/sherlo-tests', '.claude/skills/sherlo-tests'];
const STORIES_POINTER =
  'For finding untested screens or writing Sherlo stories, use the sherlo-tests skill first';
const SCENES_POINTER =
  'For finding untested screens or writing Sherlo stories or scenes, use the sherlo-tests skill first';

/** The guide and its second files as the CLI package ships them, holding every version. */
const SOURCES = guideIn(path.join(__dirname, '..', '..', '..', '..', '..', 'skill'));

/** Every block of a source between a marker and its closing one, with the readers that keep it. */
function blocksOf(source: string): { readers: string[]; text: string }[] {
  const pattern = /^<!-- ([a-z ]+) -->\n([\s\S]*?)\n<!-- \/\1 -->$/gm;
  return [...source.matchAll(pattern)].map((match) => ({
    readers: match[1]!.split(' '),
    text: match[2]!,
  }));
}

/** The text of `SKILL.md` and of every file in `references`, by path inside the guide's folder. */
function guideIn(folder: string): Map<string, string> {
  const references = fs.readdirSync(path.join(folder, 'references'));
  const files = ['SKILL.md', ...references.map((name) => `references/${name}`)];
  return new Map(files.map((file) => [file, fs.readFileSync(path.join(folder, file), 'utf8')]));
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

/** Setup run for one reader, and every file of the guide it wrote. */
async function writtenFor(reader: 'stories' | 'scenes' | 'web'): Promise<Map<string, string>> {
  if (reader === 'web') projectTakesTheBrowserRoad();
  else await teamHasScenes(reader === 'scenes');
  await skill(root);
  return guideIn(path.join(root, GUIDE_FOLDERS[0]!));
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
      section('For writing Sherlo scenes, use the sherlo-tests skill first.')
    );
  });

  it.each([
    ['stories', 'npx sherlo capture --story <id>', /@sherlo\/web|\b(web|browser|desktop)\b/i],
    ['scenes', 'npx sherlo capture --scene <id>', /@sherlo\/web|\b(web|browser|desktop)\b/i],
    ['web', 'npx sherlo capture --scene <id>', /storybook|simulator|suggest|--story|--discover/i],
  ] as const)(
    "the %s reader's guide keeps its blocks whole, and no word meant for others",
    async (reader, command, othersWords) => {
      const written = await writtenFor(reader);
      const guide = written.get('SKILL.md')!;

      expect(guide).toMatch(/^---\nname: sherlo-tests\ndescription: /);
      expect(guide.match(/^description: /gm)).toHaveLength(1);
      expect(guide).toContain(command);
      expect(guide).toContain('npx sherlo view <build number> --json');
      for (const [file, source] of SOURCES) {
        // A second file with nothing for this reader is not written.
        const text = written.get(file) ?? '';
        for (const block of blocksOf(source)) {
          if (block.readers.includes(reader)) expect(text, file).toContain(block.text);
          else expect(text, file).not.toContain(block.text);
        }
        expect(text, file).not.toContain('<!--');
        expect(text, file).not.toMatch(othersWords);
      }
    }
  );

  it('says nothing of scenes in any file for a team with scenes off', async () => {
    for (const [file, text] of await writtenFor('stories')) {
      expect(text, file).not.toMatch(/scene/i);
    }
  });

  it.each(['stories', 'scenes', 'web'] as const)(
    'gives the %s reader every second file it names, and names every one it gives',
    async (reader) => {
      const written = await writtenFor(reader);
      // A file that only names itself is still one no agent would open.
      const named = [...written].flatMap(([file, text]) =>
        (text.match(/references\/[a-z-]+\.md/g) ?? []).filter((name) => name !== file)
      );

      expect([...new Set(named)].sort()).toEqual(
        [...written.keys()].filter((file) => file !== 'SKILL.md').sort()
      );
    }
  );

  it.each(['stories', 'scenes', 'web'] as const)(
    "keeps the %s reader's SKILL.md under the 500 lines agents advise",
    async (reader) => {
      const written = await writtenFor(reader);

      expect(written.get('SKILL.md')!.split('\n').length).toBeLessThan(500);
    }
  );

  it.each([...SOURCES])(
    'ships %s with block markers that name known readers and close in turn, never nested',
    (_file, source) => {
      // Every comment line counts, so a mistyped marker fails here and does not reach a reader.
      const markers = source.split('\n').filter((line) => line.includes('<!--'));
      const opening = markers.filter((_, index) => index % 2 === 0);

      expect(markers).toEqual(
        opening.flatMap((marker) => [marker, marker.replace('<!-- ', '<!-- /')])
      );
      for (const marker of opening) {
        expect(marker).toMatch(/^<!-- (stories|scenes|web)( (stories|scenes|web))* -->$/);
      }
    }
  );

  it("walks a signed-in screen through the app's own mocks, with a logged-in user", async () => {
    await teamHasScenes(true);

    await skill(root);
    const guide = read(`${GUIDE_FOLDERS[0]}/SKILL.md`);
    const walkthrough = guide.slice(guide.indexOf('### A screen behind a login'));
    const steps = [
      'Find where the app keeps its session.',
      'Give the logged-in user in `signedIn()`.',
      'Capture the signed-in screen.',
      'npx sherlo capture --scene <id>',
    ].map((step) => walkthrough.indexOf(step));

    expect(guide).toContain('### A screen behind a login');
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it.each(['scenes', 'web'] as const)(
    "the %s reader's sample is a whole scenes folder, every file it imports included",
    (reader) => {
      const files = sampleFiles(wholeGuide(reader));

      expect([...files.keys()].sort()).toEqual([
        '.sherlo/scenes/Inbox/Inbox.mocks.ts',
        '.sherlo/scenes/Inbox/Inbox.scenes.ts',
        '.sherlo/scenes/app.mocks.ts',
        '.sherlo/scenes/data/api.ts',
        '.sherlo/scenes/data/messages.mocks.ts',
      ]);
      for (const [file, code] of files) {
        for (const imported of relativeImports(code)) {
          const target = `${path.posix.join(path.posix.dirname(file), imported)}.ts`;
          if (target.startsWith('.sherlo/')) expect([...files.keys()], file).toContain(target);
        }
      }
    }
  );

  it.each(['scenes', 'web'] as const)(
    "the folder the %s reader's guide teaches passes the check of capture and test",
    (reader) => {
      const tree = treeFiles(shippedSkillText(reader));
      const samples = sampleFiles(wholeGuide(reader));

      expect(tree).toContainEqual(expect.stringMatching(/\.scenes\.ts$/));
      for (const file of new Set([...tree, ...samples.keys()])) {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        write(file, samples.get(file) ?? plainFile(file));
      }

      expect(() => checkSceneStructure(root, { printNotes: false })).not.toThrow();
    }
  );
});

describe("the guide's second files", () => {
  const referencesOf = (folder: string) => path.join(root, folder, 'references');

  /** A package's `skill` folder holding these files and no other. */
  function ship(files: Record<string, string>): string {
    const shipped = path.join(root, 'shipped');
    fs.rmSync(shipped, { recursive: true, force: true });
    fs.mkdirSync(path.join(shipped, 'references'), { recursive: true });
    for (const [file, text] of Object.entries(files)) write(`shipped/${file}`, text);
    return shipped;
  }

  it('are written beside it in both folders, each with the lines of its reader', async () => {
    await teamHasScenes(true);

    await skill(
      root,
      ship({
        'SKILL.md': 'Guide\n',
        'references/login.md':
          'Login\n<!-- scenes -->\nPhone\n<!-- /scenes -->\n<!-- web -->\nBrowser\n<!-- /web -->\n',
        'references/browser.md': '<!-- web -->\nBrowser\n<!-- /web -->\n',
      })
    );

    for (const folder of GUIDE_FOLDERS) {
      expect(read(`${folder}/SKILL.md`)).toBe('Guide\n');
      expect(fs.readdirSync(referencesOf(folder))).toEqual(['login.md']);
      expect(read(`${folder}/references/login.md`)).toBe('Login\nPhone\n');
    }
  });

  it('are replaced by a second run, which removes the ones that no longer ship', async () => {
    await skill(
      root,
      ship({ 'SKILL.md': 'Guide\n', 'references/a.md': 'Old\n', 'references/b.md': 'B\n' })
    );
    for (const folder of GUIDE_FOLDERS) write(`${folder}/notes.md`, 'Mine\n');

    await skill(root, ship({ 'SKILL.md': 'Guide\n', 'references/a.md': 'New\n' }));
    for (const folder of GUIDE_FOLDERS) {
      expect(fs.readdirSync(referencesOf(folder))).toEqual(['a.md']);
      expect(read(`${folder}/references/a.md`)).toBe('New\n');
    }

    await skill(root, ship({ 'SKILL.md': 'Guide\n' }));
    for (const folder of GUIDE_FOLDERS) {
      expect(fs.existsSync(referencesOf(folder))).toBe(false);
      expect(read(`${folder}/notes.md`)).toBe('Mine\n');
    }
  });

  it('may be missing from the package', async () => {
    const shipped = ship({ 'SKILL.md': 'Guide\n' });
    fs.rmdirSync(path.join(shipped, 'references'));

    await skill(root, shipped);

    expect(fs.existsSync(referencesOf(GUIDE_FOLDERS[0]!))).toBe(false);
  });

  it('count as a change in the line setup prints', async () => {
    world.service.answer('listTeams', [{ id: 'tm000001', featureFlags: { agentSkills: true } }]);
    await settleTeamFlags('tm000001/1', undefined, 'a-token');
    const setUp = async () => (await world.run(() => agentSkill(root))).output;

    expect(await setUp()).not.toContain('already done');
    expect(await setUp()).toContain('already done');

    fs.mkdirSync(referencesOf(GUIDE_FOLDERS[0]!), { recursive: true });
    write(`${GUIDE_FOLDERS[0]}/references/no-longer-shipped.md`, 'Old\n');
    expect(await setUp()).not.toContain('already done');
  });
});

/** Everything one reader gets: the guide and its second files. */
function wholeGuide(reader: 'scenes' | 'web'): string {
  return [shippedSkillText(reader), ...shippedReferences(reader).values()].join('\n');
}

/**
 * The files the guide's folder tree names: its first code block with `.sherlo/scenes/` at the start
 * of a line. A file stands under the folder above it that is indented less.
 */
function treeFiles(guide: string): string[] {
  const blocks = [...guide.matchAll(/^```\w*\n([\s\S]*?)^```$/gm)].map((block) => block[1]!);
  const tree = blocks.find((block) => /^\.sherlo\/scenes\//m.test(block)) ?? '';
  const files: string[] = [];
  const above: { indent: number; folder: string }[] = [];
  for (const line of tree.split('\n')) {
    const [, lead = '', name = ''] = /^([^\w.<]*)(\S+)/.exec(line) ?? [];
    // Any other first word is a sentence going on from the line before.
    if (!/(\/|\.\w+)$/.test(name)) continue;
    while (above.length > 0 && above[above.length - 1]!.indent >= lead.length) above.pop();
    const whole = `${above[above.length - 1]?.folder ?? ''}${name.replace(/<(\w+)>/g, '$1')}`;
    if (name.endsWith('/')) above.push({ indent: lead.length, folder: whole });
    else files.push(whole);
  }
  return files;
}

/** The least a file the guide only names must hold to follow the structure. */
function plainFile(file: string): string {
  if (file.endsWith('/app.mocks.ts')) return 'export const appMocks = [];\n';
  if (!file.endsWith('.scenes.ts')) return '';
  const up = '../'.repeat(file.split('/').length - 3);
  return `import { scenes } from '@sherlo/web';
import { appMocks } from '${up}app.mocks';
export default scenes({
  scenes: { Full: { open: '/', given: [appMocks], ready: { text: 'A' } } },
});
`;
}

/** The sample in a guide: each code block that starts with a comment naming its path. */
function sampleFiles(guide: string): Map<string, string> {
  const blocks = guide.matchAll(/^```ts\n\/\/ (\.sherlo\/scenes\/\S+)\n([\s\S]*?)^```$/gm);
  return new Map([...blocks].map((block) => [block[1]!, block[2]!]));
}

/** The relative paths a file imports. Code that does not parse throws. */
function relativeImports(code: string): string[] {
  return parse(code, { sourceType: 'module', plugins: ['typescript'] })
    .program.body.flatMap((line) => (line.type === 'ImportDeclaration' ? [line.source.value] : []))
    .filter((source) => source.startsWith('.'));
}
