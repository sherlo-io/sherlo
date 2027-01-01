/**
 * WHAT `sherlo init` PRINTS LAST: the next steps, in a section of their own, because they are what
 * the person, or their agent, does next.
 *
 * Pure, like everything under ./: state in, print-call arguments out.
 */
import chalk from 'chalk';
import path from 'path';
import { WRITING_STORIES_GUIDE } from '../constants';
import type { FeedbackReader } from './initFeedback';
import { renderCode, renderSectionTitle, renderStorybookMainFile, storiesGlob } from './initLines';
import {
  renderOpenStorybookSteps,
  type RootComponentFile,
  type RootRegistration,
} from './initOpenStorybookSteps';

/**
 * Why the app's story list could not be read: its Storybook folder has no main file, or the main
 * file threw, with the first line of what it threw.
 */
export type StoryListUnreadable = 'main-file-missing' | { loadError: string };

/**
 * The next steps, in their own section, numbered in the order they are done. The first ones
 * depend on the Storybook the project had:
 *
 *   - `default-setup`: the Storybook folder's index registers the app's root, and Sherlo reaches Storybook
 *     with no change to the app - no Storybook step at all.
 *   - `old-setup`: Storybook renders from the app's own root. Two equal choices, the recommended one
 *     first: move to the default setup, on any supported Storybook, or keep the
 *     old setup and render Storybook in Sherlo's testing mode - each with its code on the screen.
 *   - `not-started`: Storybook was installed before, but no app file imports its folder, so nothing
 *     starts it: the same two choices as `old-setup`, with nothing to remove.
 *   - `example-stories`, `old-setup-example-stories` and `not-started-example-stories`: the same as
 *     `default-setup`, `old-setup` and `not-started`, but the only stories are Storybook's
 *     examples, so the next step is to replace them with the app's own. A Storybook setup just
 *     installed is `example-stories`: it keeps Storybook's own root registration.
 *
 * The person reads "the default setup" and "the old setup", the same names everywhere.
 *
 * NO CI STEP HERE: setup has one goal, the first visual test. The GitHub workflow is already written
 * by setup's own step (../commands/init/steps/githubWorkflow) and ends green until GitHub is
 * connected; connecting it, or a CI token for another CI, is offered on the project page.
 *
 * ONE TEXT FOR A PERSON AND AN AGENT: each step says what to do and every detail needed to do it,
 * with no docs link. Most agents ask before opening a link, or run with no network, and Vercel's
 * evals found docs in front of an agent beat docs behind a link - so the whole how is in the output.
 */
export function renderNextSteps({
  storybook,
  storyListUnreadable,
  leftOutStory,
  storybookFolder,
  storybookIndexFile,
  hasStartFile,
  storybookRootName,
  storybookMainFile,
  storiesFolder,
  rootRegistration,
  rootComponent,
  scenesAppEntry,
  reader,
}: {
  storybook:
    | 'default-setup'
    | 'example-stories'
    | 'old-setup'
    | 'old-setup-example-stories'
    | 'not-started'
    | 'not-started-example-stories';
  /**
   * Why the app's story list could not be read (../commands/init/steps/hasStoriesOfItsOwn), or
   * null. With it, setup cannot tell the app's stories from Storybook's examples, so the line is
   * shown before the step that runs the first test.
   */
  storyListUnreadable: StoryListUnreadable | null;
  /**
   * A story file of the app that the main config's `stories` leave out (`src/Button.stories.tsx`,
   * from the app's folder), when Storybook loads none of the app's own: the step then names it
   * and the exact list that loads it, as the app already has stories to show.
   */
  leftOutStory: string | null;
  /**
   * The app's Storybook folder as the Metro wrapper finds it (../seams/storybookFolder):
   * `.rnstorybook`, or `.storybook` kept by an app upgraded from Storybook 8. Null when setup found
   * none: the steps then name no folder and no file in it, as any name would be a guess.
   */
  storybookFolder: string | null;
  /** The folder's index and main files as the app has them (`.storybook/main.js`), from the app's folder. */
  storybookIndexFile: string | null;
  /**
   * Whether the index file is there. Storybook's start file is that file, so with none the steps
   * print it whole, to create.
   */
  hasStartFile: boolean;
  /**
   * The name the index file's own `export default <name>;` line exports
   * (../commands/init/steps/storybookRootName), or null when it has no such line or is not there.
   */
  storybookRootName: string | null;
  storybookMainFile: string | null;
  /**
   * The folder the steps load and write stories in (../commands/init/steps/folderForStories), one
   * the app has, from the app's folder: `src/components`, `src`, or `.` for the app's folder itself.
   */
  storiesFolder: string;
  rootRegistration: RootRegistration;
  /** The file the app's root component is in (../commands/init/steps/rootComponentFile). */
  rootComponent: RootComponentFile;
  /**
   * With scenes on, the app's entry as Storybook's start file requires it (`../index`), when the
   * start file registers nothing yet or is not there (../commands/init/storybookAccess/writeStartFile): the
   * registration the steps print then opens the app outside Storybook mode. Null otherwise.
   */
  scenesAppEntry: string | null;
  reader: FeedbackReader;
}): string[] {
  // SETUP NEVER RUNS THE TEST ITSELF: whoever reads the screen, `npx sherlo test` is printed as the
  // last next step, and the person or the agent runs it.
  const { notStartedStep, oldSetupStep } = renderOpenStorybookSteps({
    storybookFolder,
    storybookIndexFile,
    hasStartFile,
    storybookRootName,
    rootRegistration,
    rootComponent,
    scenesAppEntry,
  });
  // A STORY FILE IN THE APP'S OWN LANGUAGE, named like its root component's file.
  const isTypeScript = /\.tsx?$/.test(rootComponent.file);

  // HOW TO WRITE A STORY, said once for every step that asks for stories.
  const writeStoriesLines = [
    'You can start with a few components or screens, one story per state:',
    // ONE STORY FILE, TWO STATES, so it is on the screen whole; the rest of the how -
    // providers, steady screenshots, Sherlo's parameters - is in the guide the SDK ships. THE FILE
    // IN THE APP'S OWN LANGUAGE: a JavaScript app's story is named like its root component's file
    // (App.js, Button.stories.js), and the snippet holds no TypeScript-only syntax either way.
    `  ${renderCode(`// Button.stories${isTypeScript ? '.tsx' : path.posix.extname(rootComponent.file)}`)}`,
    `  ${renderCode("import { Button } from './Button';")}`,
    `  ${renderCode('export default { component: Button };')}`,
    // EACH LABEL NAMES ITS STATE, so a screenshot says what it shows.
    `  ${renderCode("export const Default = { args: { title: 'Default' } };")}`,
    `  ${renderCode("export const Disabled = { args: { title: 'Disabled', disabled: true } };")}`,
    '',
    // AN INSTRUCTION, NOT A TOPIC: "How to write stories" read as basics the snippet covers.
    'Before you write stories, read:',
    `  ${chalk.cyan(WRITING_STORIES_GUIDE)}`,
  ];

  // EVERY STEP IS A TITLE AND ITS CONTENT: a bold line saying what, then indented lines in plain
  // weight, nothing dimmed, so a recommendation reads as clearly as the step it sits in.
  const replaceExampleStoriesStep = {
    title: 'Replace the example stories',
    // WHERE STORYBOOK LOOKS: an agent told to write "your components' stories" writes them where
    // Storybook never loads them.
    // A STORY THE LIST LEAVES OUT IS NAMED, with the exact list that loads its folder in the form
    // Storybook's own template writes: the app has stories already, so nothing about writing one.
    content:
      leftOutStory && storybookMainFile && storybookFolder
        ? [
            "Right now Sherlo would test Storybook's examples, not your app.",
            `Your story ${leftOutStory} isn't in "stories" in ${storybookMainFile}, so Storybook never loads it.`,
            `Set "stories" to ${renderCode(`[${storiesGlob({ storybookFolder, storiesFolder: path.posix.dirname(leftOutStory) })}]`)}.`,
          ]
        : [
            // WHY FIRST, THEN A SMALL START: the examples must go because Sherlo would test them, and
            // a few components are enough to begin, so the step never reads as a big job.
            "Right now Sherlo would test Storybook's examples, not your app.",
            // NO FOLDER NAMED: only the person knows where their stories live, and no
            // single suggestion fits every app (an Expo Router app's app/ turns a story into a screen;
            // the app's whole folder takes node_modules' stories too).
            storybookMainFile
              ? `Set "stories" in ${storybookMainFile} to the folders your stories are in.`
              : `Set "stories" in your Storybook folder's main file to the folders your stories are in.`,
            // A BLANK LINE BETWEEN PARTS - what to change, an example, where to read more - so each is
            // found without reading the others.
            '',
            ...writeStoriesLines,
          ],
  };

  // THE FIRST TEST COMES LAST, after the app's own stories, so it never photographs Storybook's
  // examples - and it is still listed, so an agent that wrote the stories knows what runs next.
  // ONE BRANCH PER STATE, never a lookup table, so the render reach test sees which states a pose
  // drew: V8 counts each case, label included, so a state no pose drew is named by its label.
  const storybookSteps = (function storybookStepsOf(): Array<{
    title: string;
    content: string[];
  }> {
    switch (storybook) {
      case 'default-setup':
        return [];
      // The app's Storybook is the person's own and already opens, but the stories are still
      // Storybook's examples.
      case 'example-stories':
        return [replaceExampleStoriesStep];
      case 'old-setup':
        return [oldSetupStep];
      case 'old-setup-example-stories':
        return [oldSetupStep, replaceExampleStoriesStep];
      case 'not-started':
        return [notStartedStep];
      case 'not-started-example-stories':
        return [notStartedStep, replaceExampleStoriesStep];
    }
  })();

  // A STORY LIST SETUP COULD NOT READ IS A STEP OF ITS OWN, right before the first test, which would
  // fail on it too. A story list is only unreadable in a folder setup found, so the folder is named.
  // A main file that is there is named with its error; a missing one is written whole, in the form
  // Storybook's own template writes, its `stories` loading the folder of the app's story, or a
  // folder the app has when it has none yet - and then writing a story is a step of its own.
  const fixStoryListStep = !storyListUnreadable
    ? []
    : storyListUnreadable === 'main-file-missing'
      ? storybookFolder
        ? [
            {
              title: `Add ${storybookFolder}/main.ts`,
              content: [
                `${storybookFolder} has no main file, which lists your stories. Add ${storybookFolder}/main.ts:`,
                ...renderStorybookMainFile({ storybookFolder, storiesFolder }).map((line) =>
                  line === '' ? '' : `  ${line}`
                ),
              ],
            },
            ...(leftOutStory
              ? []
              : [
                  {
                    title: 'Write your first stories',
                    content: [
                      `Your app has no stories yet. Write them in ${storiesFolder === '.' ? "your app's folder itself" : storiesFolder}, where main.ts looks.`,
                      '',
                      ...writeStoriesLines,
                    ],
                  },
                ]),
          ]
        : []
      : [
          {
            title: `Fix ${storybookMainFile}`,
            content: [
              `Couldn't load ${storybookMainFile} to see which stories it lists: ${storyListUnreadable.loadError}`,
            ],
          },
        ];

  return renderStepsSection([
    ...storybookSteps,
    ...fixStoryListStep,
    {
      title: FIRST_TEST_TITLE,
      // THE WAIT IS FOR AGENTS ONLY: a build outlasts an agent's command time limit, so it is told
      // not to let it time out - the goal, not a way, as agents differ in what they can do. A person
      // told it takes long may leave it for later, so a person reads the command alone. No number:
      // the time depends on the app and the machine.
      content: [
        chalk.cyan('npx sherlo test'),
        ...(reader === 'agent'
          ? [
              "AI agents: the first run builds the app and can take a long time, so don't let it time out.",
            ]
          : []),
      ],
    },
  ]);
}

/**
 * The next steps of a web app that is no React Native app: its first scenes, when it has none, the
 * built site's folder, when the config names none, and its first visual test. `sherlo test` uploads
 * the built site and never builds it, so the build comes before the test.
 */
export function renderWebNextSteps({
  hasScenes,
  hasSite,
  buildCommand,
}: {
  /** Whether the project has a `*.scenes.ts` file. */
  hasScenes: boolean;
  /** Whether sherlo.config.json names the built site's folder (`web.site`). */
  hasSite: boolean;
  /** The command that builds the site, or null when the project has none to run. */
  buildCommand: string | null;
}): string[] {
  const writeScenesStep = {
    title: 'Write your first scenes',
    content: [
      'A scene is one screen in one state. Scenes go in *.scenes.ts files in .sherlo/scenes:',
      `  ${renderCode('// .sherlo/scenes/Home/Home.scenes.ts')}`,
      `  ${renderCode("import { scenes } from '@sherlo/web/scenes';")}`,
      `  ${renderCode('export default scenes({')}`,
      `  ${renderCode("  scenes: { Default: { open: '/', ready: { text: 'Welcome' } } },")}`,
      `  ${renderCode('});')}`,
      '',
      '"open" is a path on your built site. "ready" says what the screen shows once it has loaded.',
    ],
  };
  const nameSiteStep = {
    title: "Name your built site's folder",
    content: [`In sherlo.config.json: ${renderCode('"web": { "site": "dist" }')}`],
  };

  return renderStepsSection([
    ...(hasScenes ? [] : [writeScenesStep]),
    ...(hasSite ? [] : [nameSiteStep]),
    {
      title: FIRST_TEST_TITLE,
      content: [...(buildCommand ? [chalk.cyan(buildCommand)] : []), chalk.cyan('npx sherlo test')],
    },
  ]);
}

/* ========================================================================== */

const FIRST_TEST_TITLE = 'Run your first visual test';

/** The next steps as their section. */
function renderStepsSection(steps: Array<{ title: string; content: string[] }>): string[] {
  // ONE STEP IS NOT A LIST: it gets a singular title and no number. Content lines start in one
  // column everywhere in this section.
  const stepLines =
    steps.length === 1
      ? [chalk.bold(steps[0].title), ...steps[0].content.map((line) => `   ${line}`), '']
      : steps.flatMap(({ title, content }, index) => [
          chalk.bold(`${index + 1}. ${title}`),
          ...content.map((line) => (line === '' ? '' : `   ${line}`)),
          '',
        ]);

  return [
    // The underline is one longer than the title: the emoji is counted as one character and drawn as two.
    ...(steps.length === 1
      ? renderSectionTitle('👉 Next step', 12)
      : renderSectionTitle('👉 Next steps', 13)),
    // The last step's blank line goes: nothing follows it in this section.
    ...stepLines.slice(0, -1),
  ];
}
