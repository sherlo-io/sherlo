/**
 * WHAT `sherlo capture` PRINTS.
 *
 * Pure, like everything under ./: state in, lines out. The state comes from the capture socket
 * (../seams/captureSocket), posed or real, and neither changes a line of what is printed. Every
 * ending is named, and the refusals are word for word the ones `sherlo open` prints (./openedStory).
 *
 * THE VIEW TREE IS THE RECORD, DRAWN THE WAY SHERLO'S WEB INSPECTOR DRAWS IT. Every view, none
 * left out, as the tag the inspector names it by, its style block one key per line in the
 * inspector's order (./inspectorStyle), its size in points after the opening tag, and - the two
 * things the inspector does not show - the words a text view draws, between its tags, and the
 * app's own components as tags around the view they render. It prints only with `--tree`, after
 * what the capture is missing; `--json` prints the record, no screen.
 */
import chalk from 'chalk';
import { inspectorHex, inspectorStyleEntries, isColourKey } from './inspectorStyle';
import { closestStoryIds } from './closestIds';
import { moreLines } from './moreLines';
import { noAppLines, type NoAppEnding } from './noAppLines';

/** One view in the tree, as the screen needs it. */
export type CapturedView = {
  /** The tag the inspector names the view by: `View`, `Text`, `Image`. */
  primitive: string;
  /** The app's own components that render this view, outermost first. Empty when none have names. */
  components: string[];
  /** What a text view says, when it says anything. */
  text?: string;
  /** The view's box in points, as the inspector reports it. */
  size?: { width: number; height: number };
  /** The React style matched to the view, as one object, with the keys the source wrote. */
  style?: Record<string, unknown>;
  /** The other props the screen prints beside the style: a placeholder, a testID, numberOfLines. */
  props?: Record<string, string | number | boolean>;
  children: CapturedView[];
};

/** How a run of `sherlo capture` ended, as the screen needs it. */
export type CapturedStory =
  | { kind: 'no-bundler'; port: number }
  | NoAppEnding
  | {
      kind: 'no-such-story';
      storyId: string;
      known: string[];
      /** The story files that threw while the app loaded them: when any did, they are why the story is missing. */
      brokenFiles?: { file: string; error: { name: string; message: string } }[];
    }
  | {
      kind: 'captured';
      storyId: string;
      settledMs: number;
      frames: number;
      /** How many screenfuls the story was captured in - absent or 1 is a story that fits one screen. */
      parts?: number;
      /** Whether any view in the story loads an image over the network. */
      hasNetworkImage?: boolean;
      /** The app's own modules the story reached that no mock replaced, by path. */
      stillReal?: string[];
      /** The requests the story made that no mock answered. */
      unanswered?: { method: string; url: string }[];
      tree: CapturedView;
    }
  /** The screen never stopped changing before the stabilization gave up; a cloud run would hit the same limit. It keeps the requests no mock answered, as `captured` does. */
  | {
      kind: 'never-settled';
      storyId: string;
      seconds: number;
      /** The views still changing when it gave up, each as the tag the tree draws it by. */
      changing?: string[];
      unanswered?: { method: string; url: string }[];
      tree: CapturedView;
    }
  /** The story threw while rendering; the error is the story's own, word for word. */
  | {
      kind: 'captured-and-threw';
      storyId: string;
      threw: { name: string; message: string };
      tree: CapturedView;
    }
  /** The app stopped answering mid-capture - a fatal error, a native crash, or the app being closed. */
  | {
      kind: 'crashed';
      storyId: string;
      /** The fatal error's own words, when the app reported it before it died. */
      error?: { name: string; message: string };
    };

const START_THE_APP = 'Start your app with the bundler running, then try again.';

/** The name of the error the SDK fails a story with when a mock it declares reached nothing or its module's import threw. */
const MOCKED_MODULE_ERROR = 'MockedModuleError';

/** The name of the error a story or a scene fails with when a mock it declares was never used. */
export const UNUSED_MOCK_ERROR = 'UnusedMockError';

/** The failure of a story or a scene whose mock was never used: its screen is fine, so no tree. */
export function unusedMockLines(id: string, message: string): string[] {
  return [
    `${chalk.red('✖')}  ${chalk.bold(id)} failed - a mock it declares was never used`,
    '',
    `  ${message}`,
    '',
    chalk.dim('Fix or remove the mock, then capture again. --json prints the record.'),
  ];
}

/** What a crash with no error from the app says, for a story and a scene alike. */
export const NOTHING_BEFORE_DEATH =
  '   The app said nothing before it died - a native crash, or the app was closed.';

/** Every line `sherlo capture` prints, in order; the view tree only when `showTree` is set. */
export function renderCapturedStory(state: CapturedStory, showTree = false): string[] {
  switch (state.kind) {
    case 'no-bundler':
      return [
        `${chalk.red('✖')}  No bundler on port ${chalk.bold(String(state.port))}`,
        '',
        chalk.dim(START_THE_APP),
        chalk.dim(
          `Capture looked on port ${state.port}. If your bundler runs on another port, run again with --port <port>.`
        ),
        '',
      ];

    case 'no-app':
      return noAppLines(state);

    case 'no-such-story':
      if (state.brokenFiles && state.brokenFiles.length > 0) {
        return [
          `${chalk.red('✖')}  No story ${chalk.bold(
            state.storyId
          )} in this app - a story file threw while the app loaded it`,
          '',
          ...state.brokenFiles.flatMap(({ file, error }) => [
            `  ${chalk.bold(file)}`,
            errorLine(error),
          ]),
          '',
          chalk.dim('Fix the file and save it, then try again.'),
          '',
        ];
      }
      return [
        `${chalk.red('✖')}  No story ${chalk.bold(state.storyId)} in this app`,
        '',
        ...suggestions(state.storyId, state.known),
        '',
      ];

    case 'captured': {
      const scrolls = `   captured in ${state.parts} screenfuls - the story scrolls past the first`;
      const network = '   has images loaded over the network - a cloud capture depends on them';
      const facts = [
        ...((state.parts ?? 1) > 1 ? [chalk.dim(scrolls)] : []),
        ...(state.hasNetworkImage ? [chalk.dim(network)] : []),
      ];
      const missing = [...unansweredLines(state.unanswered), ...stillRealLines(state.stillReal)];
      return [
        `${chalk.green('✔')}  ${chalk.bold(state.storyId)} captured, the way a test run records it`,
        settledLine(state.settledMs, state.frames),
        ...missing,
        ...(missing.length > 0 && facts.length > 0 ? [''] : []),
        ...facts,
        '',
        ...treeLines(state.tree, showTree),
        '',
      ];
    }

    case 'never-settled':
      return [
        `${chalk.yellow('◦')}  ${chalk.bold(state.storyId)} never stopped changing within ${
          state.seconds
        }s`,
        chalk.dim('   A test run of this story would stop at the same limit. What it read then:'),
        ...(state.changing && state.changing.length > 0
          ? [chalk.dim(`   Still changing: ${state.changing.join(', ')}`)]
          : []),
        ...unansweredLines(state.unanswered),
        '',
        ...treeLines(state.tree, showTree),
        '',
      ];

    case 'captured-and-threw':
      if (state.threw.name === UNUSED_MOCK_ERROR) {
        return [...unusedMockLines(state.storyId, state.threw.message), ''];
      }
      // A mock that did not apply fails the story's declaration, not its screen: no tree to bury the module's name.
      if (state.threw.name === MOCKED_MODULE_ERROR) {
        return [
          `${chalk.red('✖')}  ${chalk.bold(state.storyId)} failed - a module it mocks was not mocked`,
          '',
          `  ${state.threw.message}`,
          '',
          chalk.dim('Fix the mock, then capture again. --json prints the record.'),
          '',
        ];
      }
      return [
        `${chalk.red('✖')}  ${chalk.bold(state.storyId)} captured, and it threw while rendering`,
        '',
        errorLine(state.threw),
        '',
        ...treeLines(state.tree, showTree),
        '',
      ];

    case 'crashed':
      return [
        `${chalk.red('✖')}  ${chalk.bold(
          state.storyId
        )} captured to a crash - the app stopped answering`,
        '',
        ...(state.error ? [errorLine(state.error)] : [chalk.dim(NOTHING_BEFORE_DEATH)]),
        '',
      ];
  }
}

/* ========================================================================== */

/**
 * The inspector's palette, colour for colour, so the screen and the build page read as one
 * rendering. A terminal with fewer colours shows the nearest it has.
 */
const INK = {
  punct: chalk.hex('#CEB87D'),
  tag: chalk.hex('#67B5A4'),
  attr: chalk.hex('#BABABA'),
  eq: chalk.hex('#7DA776'),
  key: chalk.hex('#BA83BA'),
  inner: chalk.hex('#BCBEC3'),
  curly: chalk.hex('#5FA8B7'),
  value: chalk.hex('#E6C07B'),
  comment: chalk.hex('#7B7E84'),
  /** The one colour the inspector does not have: the app's own components, which it never shows. */
  component: chalk.hex('#D97AB8'),
};

/** An error the app threw, as one indented line: its name, then its message. */
export function errorLine(error: { name: string; message: string }): string {
  return `  ${error.name}: ${error.message}`;
}

/** How many of the app's own modules ran as real code, as one line: the list is the kept record's, never the screen's. */
export function stillRealLines(stillReal: string[] | undefined): string[] {
  if (!stillReal || stillReal.length === 0) return [];
  const count = `${stillReal.length} of the app's own modules ran as real code`;
  const where = "The full list is in the capture's record in .sherlo/captures.";
  return ['', chalk.dim(`   Not mocked - ${count}. ${where}`)];
}

/** The requests no mock answered, each a method and an address. */
export function unansweredLines(
  unanswered: { method: string; url: string; library?: string }[] | undefined
): string[] {
  if (!unanswered || unanswered.length === 0) return [];
  const one = unanswered.length === 1;
  return [
    '',
    `${chalk.yellow('◦')}  ${unanswered.length} ${one ? 'request' : 'requests'} had no mock:`,
    ...unanswered.map(
      ({ method, url, library }) => `     ${method} ${url}${library ? ` from ${library}` : ''}`
    ),
  ];
}

/** The tree as the inspector draws it when shown, then how many views it holds; nothing for a tree never read. */
export function treeLines(root: CapturedView, shown: boolean): string[] {
  if (!root.primitive && root.components.length === 0 && root.children.length === 0) return [];
  const views = `   ${countViews(root)} views`;
  const json = '--json prints the record';
  if (!shown) return [chalk.dim(`${views} · --tree prints the view tree · ${json}`)];
  return [...viewLines(root, 0), '', chalk.dim(`${views} · ${json}`)];
}

/**
 * One view as the inspector draws it, and everything under it. A view with nothing but a tag is
 * `<View>` on one line; a view with props opens its tag over several, the style block one key per
 * line, and closes it on a line of its own. The size follows the opening tag, in points. What a
 * text view says goes between its tags, where JSX would put it.
 *
 * THE APP'S OWN COMPONENTS ARE TAGS OF THE TREE, in a colour of their own: `SectionTitle` renders
 * a `Text`, so the screen shows `<SectionTitle>` wrapping `<Text>`, outermost first, the way the
 * source nests them. They are part of the tree rather than a note beside it, because a reviewer
 * points at "the header" and a developer looks for the component they wrote.
 */
function viewLines(view: CapturedView, depth: number): string[] {
  const lines: string[] = [];

  view.components.forEach((name, index) => {
    lines.push(`${indent(depth + index)}${INK.punct('<')}${INK.component(name)}${INK.punct('>')}`);
  });
  lines.push(...primitiveLines(view, depth + view.components.length));
  for (let index = view.components.length - 1; index >= 0; index -= 1) {
    const name = view.components[index];
    lines.push(`${indent(depth + index)}${INK.punct('</')}${INK.component(name)}${INK.punct('>')}`);
  }

  return lines;
}

function indent(depth: number): string {
  return `   ${'  '.repeat(depth)}`;
}

/** The native view itself: its tag, its props, its style block, its size, its words and its children. */
function primitiveLines(view: CapturedView, depth: number): string[] {
  const pad = indent(depth);
  const lines: string[] = [];

  const tag = INK.tag(view.primitive);
  const size = view.size ? ` ${INK.tag(`(${view.size.width} x ${view.size.height})`)}` : '';
  const props = Object.entries(view.props ?? {});
  const style = inspectorStyleEntries(view.style);
  const hasBody = view.text !== undefined || view.children.length > 0;
  const closer = hasBody ? INK.punct('>') : INK.punct('/>');

  if (props.length === 0 && style.length === 0) {
    lines.push(`${pad}${INK.punct('<')}${tag}${hasBody ? '' : ' '}${closer}${size}`);
  } else {
    lines.push(`${pad}${INK.punct('<')}${tag}`);
    for (const [name, value] of props) {
      lines.push(`${pad}  ${INK.attr(name)}${INK.eq('=')}${propValue(value)}`);
    }
    if (style.length > 0) {
      lines.push(`${pad}  ${INK.attr('style')}${INK.eq('=')}${INK.curly('{{')}`);
      style.forEach(([key, value], index) => {
        const comma = index < style.length - 1 ? INK.inner(',') : '';
        lines.push(`${pad}    ${INK.key(key)}${INK.inner(':')} ${styleValue(key, value)}${comma}`);
      });
      lines.push(`${pad}  ${INK.curly('}}')}`);
    }
    lines.push(`${pad}${closer}${size}`);
  }

  if (hasBody) {
    if (view.text !== undefined) lines.push(`${pad}  ${view.text}`);
    for (const child of view.children) lines.push(...viewLines(child, depth + 1));
    lines.push(`${pad}${INK.punct('</')}${tag}${INK.punct('>')}`);
  }

  return lines;
}

/** A prop the way JSX writes it: a string in quotes, anything else in braces. */
function propValue(value: string | number | boolean): string {
  if (typeof value === 'string') return INK.value(JSON.stringify(value));
  return `${INK.curly('{')}${INK.value(String(value))}${INK.curly('}')}`;
}

/**
 * A style value the way the inspector shows it: a colour on a swatch of itself, a string in
 * quotes, a number bare, and a transform as its parts.
 */
function styleValue(key: string, value: unknown): string {
  if (typeof value === 'string') {
    if (isColourKey(key) && value !== 'transparent') {
      const hex = inspectorHex(value);
      // The colour itself, printed in itself: a terminal can show it, so it does.
      if (hex.startsWith('#')) return `${INK.value('"')}${chalk.hex(hex)(hex)}${INK.value('"')}`;
    }
    return INK.value(JSON.stringify(value));
  }
  if (Array.isArray(value) || (value !== null && typeof value === 'object')) {
    return INK.value(JSON.stringify(transformParts(value)));
  }
  return INK.value(String(value));
}

/** `[{ rotate: "45deg" }, { scale: 1.2 }]` reads as `rotate(45deg) scale(1.2)`, as the inspector shows it. */
function transformParts(value: unknown): string {
  const entries = Array.isArray(value) ? value : [value];
  return entries
    .map((entry) => {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        return Object.entries(entry as Record<string, unknown>)
          .map(([name, part]) => `${name}(${Array.isArray(part) ? part.join(', ') : String(part)})`)
          .join(' ');
      }
      return String(entry);
    })
    .join(', ');
}

function countViews(view: CapturedView): number {
  return 1 + view.children.reduce((sum, child) => sum + countViews(child), 0);
}

/** `1.2s` - a duration the way every capture screen spells it. */
export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** The dim line that says how long the capture took to settle, for a story and for a scene alike. */
export function settledLine(ms: number, frames: number): string {
  return chalk.dim(`   settled in ${seconds(ms)} over ${frames} frames · testing mode`);
}

/** A handful of the app's ids nearest to the asked one, a count of the rest, and where to see all. */
function suggestions(asked: string, known: string[]): string[] {
  if (known.length === 0) return [chalk.dim('This app lists no stories at all.')];

  const shown = closestStoryIds(asked, known).slice(0, 4);

  return [
    chalk.dim('This app has:'),
    ...shown.map((storyId) => `  ${storyId}`),
    ...moreLines(known.length - shown.length),
    chalk.dim('Every id: npx sherlo capture --list'),
  ];
}
