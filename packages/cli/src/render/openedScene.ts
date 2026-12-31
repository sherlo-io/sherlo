/**
 * WHAT `sherlo open --scene` PRINTS.
 *
 * Pure, like everything under ./. The scene is booted fresh, as `capture --scene` boots it, and
 * then stays on screen for development. The refusals are the story screens' own words
 * (./openedStory), and the unknown-scene refusal is the one `capture --scene` prints (./capturedScene).
 *
 * A web project's scenes show on a page in the browser instead, and a phone project's page runs
 * the scene that is clicked. Each thing the page's scenes tell later is one more line.
 */
import chalk from 'chalk';
import { noSuchSceneLines, renderCapturedScene, route } from './capturedScene';
import type { SceneEnding } from './capturedScene';
import { renderOpenedStory } from './openedStory';
import { phoneNotAppliedLines, SET_BY_HAND_WHILE_OPEN } from './phoneNotAppliedLines';
import type { SceneLeft } from './sceneTypes';

/** What the scene opened from the page tells. */
export type WebSceneNews =
  | { kind: 'drawn-again' }
  /** A scene clicked on the page came up on the phone; `device` is the phone's name. */
  | { kind: 'on-phone'; sceneId: string; device: string }
  /** A request no mock answers, or a warning: what to mend in the scene. */
  | { kind: 'to-mend'; message: string }
  | { kind: 'problem'; message: string };

/** How a run of `sherlo open --scene` ended, as the screen needs it. */
export type OpenedScene =
  /** The page is served; `sceneId` is the scene it starts with, when one was named. */
  | { kind: 'opened-web-page'; address: string; sceneId?: string }
  /** The page of a phone project's captures and scenes is served. */
  | { kind: 'opened-phone-page'; address: string }
  /** The named scene could not be shown; `message` is the web package's own reason. */
  | { kind: 'web-scene-refused'; message: string }
  | { kind: 'web-scene-news'; news: WebSceneNews }
  | { kind: 'no-bundler'; port: number }
  | { kind: 'no-app'; port: number }
  | { kind: 'no-such-scene'; sceneId: string; known: string[] }
  | {
      kind: 'opened-scene';
      sceneId: string;
      route: string[];
      phoneNotApplied?: SceneLeft['phoneNotApplied'];
    }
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
        ...phoneNotAppliedLines(state, SET_BY_HAND_WHILE_OPEN),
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

    case 'opened-web-page':
      return [
        `${chalk.green('✔')}  ` +
          (state.sceneId
            ? `${chalk.bold(state.sceneId)} is open in the browser at ${state.address}`
            : `Your scenes are open in the browser at ${state.address}`),
        '',
        chalk.dim('Edits show on the page. Press Ctrl-C to end.'),
        '',
      ];

    case 'opened-phone-page':
      return [
        `${chalk.green('✔')}  Your captures and scenes are open in the browser at ${state.address}`,
        '',
        chalk.dim(
          'Click a scene to run it on your simulator or emulator. This closes the app and clears ' +
            'its data while the scene is open, and puts the data back when you stop.'
        ),
        chalk.dim('Press Ctrl-C to end.'),
        '',
      ];

    case 'web-scene-refused':
      return [`${chalk.red('✖')}  ${state.message}`, ''];

    case 'web-scene-news':
      return webNewsLines(state.news);

    default:
      return renderCapturedScene(state);
  }
}

function webNewsLines(news: WebSceneNews): string[] {
  switch (news.kind) {
    case 'drawn-again':
      return [chalk.dim('   drawn again')];
    case 'on-phone':
      return [`${chalk.green('✔')}  ${chalk.bold(news.sceneId)} is on screen on ${news.device}`];
    case 'to-mend':
      return [`${chalk.yellow('◦')}  ${news.message}`];
    case 'problem':
      return [`${chalk.red('✖')}  ${news.message}`];
  }
}
