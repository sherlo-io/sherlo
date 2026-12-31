/**
 * WHAT `sherlo open --scene` PRINTS.
 *
 * Pure, like everything under ./. The scene is booted fresh, as `capture --scene` boots it, and
 * then stays on screen for development. The refusals are the story screens' own words
 * (./openedStory), and the unknown-scene refusal is the one `capture --scene` prints (./capturedScene).
 *
 * A web project's scene opens in a browser window instead, and each thing its page tells later is
 * one more line.
 */
import chalk from 'chalk';
import { noSuchSceneLines, renderCapturedScene, route } from './capturedScene';
import type { SceneEnding } from './capturedScene';
import { renderOpenedStory } from './openedStory';

/** What an open web scene tells after it opened, as `@sherlo/web` words it. */
export type LiveSceneNews =
  /** Drawn anew; a warning says what to mend in the scene. */
  | { kind: 'shown'; warnings: string[] }
  | { kind: 'gap'; message: string }
  /** The warnings are those of the steps before it. */
  | { kind: 'problem'; message: string; warnings?: string[] };

/** How a run of `sherlo open --scene` ended, as the screen needs it. */
export type OpenedScene =
  /**
   * No `address` when the scene opens a page of its own, which no other window can open. The
   * warnings are of its first drawing.
   */
  | { kind: 'opened-web-scene'; sceneId: string; address?: string; warnings: string[] }
  /** The browser did not open on the scene; `message` is the web package's own reason. */
  | { kind: 'web-scene-refused'; message: string }
  | { kind: 'web-scene-news'; news: LiveSceneNews }
  | { kind: 'no-bundler'; port: number }
  | { kind: 'no-app'; port: number }
  | { kind: 'no-such-scene'; sceneId: string; known: string[] }
  | { kind: 'opened-scene'; sceneId: string; route: string[] }
  /** The scene did not come up: the app booted, and the ending is the one a capture prints. */
  | Exclude<SceneEnding, { kind: 'no-such-scene' | 'scene' }>;

/** Every line `sherlo open --scene` prints, in order. */
export function renderOpenedScene(state: OpenedScene): string[] {
  switch (state.kind) {
    case 'no-bundler':
    case 'no-app':
      return renderOpenedStory(state);

    case 'no-such-scene':
      return noSuchSceneLines(state.sceneId, state.known);

    case 'opened-scene':
      return [
        `${chalk.green('✔')}  ${chalk.bold(state.sceneId)} is on screen, booted fresh at ${route(
          state.route
        )}`,
        '',
        chalk.dim(
          'Edits to the screen reload in place. Edits to a mock or a scene need `npx sherlo open --scene ' +
            `${state.sceneId}\` again.`
        ),
        '',
      ];

    case 'opened-web-scene':
      return [
        `${chalk.green('✔')}  ${chalk.bold(state.sceneId)} is open in the browser` +
          (state.address ? ` at ${state.address}` : ''),
        '',
        chalk.dim('Edits show in the window. Close it, or press Ctrl-C, to end.'),
        '',
        ...state.warnings.map(toMendLine),
      ];

    case 'web-scene-refused':
      return [`${chalk.red('✖')}  ${state.message}`, ''];

    case 'web-scene-news':
      return webNewsLines(state.news);

    default:
      return renderCapturedScene(state);
  }
}

function webNewsLines(news: LiveSceneNews): string[] {
  switch (news.kind) {
    case 'shown':
      return [chalk.dim('   drawn again'), ...news.warnings.map(toMendLine)];
    case 'gap':
      return [toMendLine(news.message)];
    case 'problem':
      return [`${chalk.red('✖')}  ${news.message}`, ...(news.warnings ?? []).map(toMendLine)];
  }
}

const toMendLine = (message: string): string => `${chalk.yellow('◦')}  ${message}`;
