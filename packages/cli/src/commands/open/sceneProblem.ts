/**
 * WHY A SCENE CLICKED ON THE PAGE IS NOT ON THE PHONE, as plain text for the page. An ending the
 * terminal of `open --scene` has words for keeps them (../../render/openedScene); a page can say
 * more about a missing app than that screen does, and its next step is the button, not a command.
 */
import type { NoApp, OpenSceneResult, PhoneFound, PhoneNotApplied, SceneDevice } from '../../seams';
import {
  noAppLines,
  phoneNotAppliedLines,
  renderOpenedScene,
  SET_BY_HAND_WHILE_OPEN,
} from '../../render';
import { stripAnsi } from '../../helpers';
import { openedSceneEnding, phoneName } from './showScene';

type Run = { sceneId: string; port: number; device?: string };

/** What the page says of a boot that did not end on the scene. */
export async function problemOfAnswer(answer: OpenSceneResult, run: Run): Promise<string> {
  return answer.kind === 'no-app'
    ? noAppProblem(answer, run)
    : onThePage(renderOpenedScene(openedSceneEnding(answer, run)).join('\n'));
}

/** What the page says of an id it asked for that no scene of the project has. */
export function unknownSceneProblem(sceneId: string, known: string[]): string {
  return onThePage(renderOpenedScene({ kind: 'no-such-scene', sceneId, known }).join('\n'));
}

/** What the page says beside a scene on screen when the phone refused a setting; else nothing. */
export function notAppliedOnThePage(phoneNotApplied: PhoneNotApplied[]): { message?: string } {
  if (phoneNotApplied.length === 0) return {};
  const lines = phoneNotAppliedLines({ phoneNotApplied }, SET_BY_HAND_WHILE_OPEN);
  return {
    message: lines
      .map((line) => stripAnsi(line).replace(/^[◦\s]+/, ''))
      .join('\n')
      .trim(),
  };
}

/** What the page says of anything that threw on the way. */
export function problemOfError(error: unknown): string {
  return onThePage(error instanceof Error ? error.message : String(error));
}

/* ========================================================================== */

async function noAppProblem(
  { why, detail, appAsks, found = [] }: NoApp,
  { port, device }: Run
): Promise<string> {
  const noAppAttached = () => onThePage(noAppLines({ kind: 'no-app', port, appAsks }).join('\n'));
  if (appAsks) return noAppAttached();

  switch (why) {
    case 'no-phone':
      return 'No simulator, emulator or phone is running. Start one, then press Start again.';
    case 'several-phones': {
      const withApp = found.filter(({ hasApp }) => hasApp);
      const phones = withApp.length > 0 ? withApp : found;
      const names = (await Promise.all(phones.flatMap(deviceFound).map(phoneName))).join(', ');
      return withApp.length > 0
        ? `Your app is on more than one running device: ${names}. ` +
            'Leave one of them running, then press Start again.'
        : `Your app is not installed on any running device: ${names}. ` +
            'Install a development build on one of them, then press Start again.';
    }
    case 'no-app-id':
      return "Sherlo could not find your app's id in this project.";
    case 'not-installed':
      return (
        `Your app is not installed on ${device}. ` +
        'Install a development build, then press Start again.'
      );
    default:
      return detail ? onThePage(detail) : noAppAttached();
  }
}

function deviceFound({ udid, serial }: PhoneFound): SceneDevice[] {
  if (udid) return [{ platform: 'ios', udid }];
  return serial ? [{ platform: 'android', serial }] : [];
}

/**
 * The terminal's words without their colors and the mark they start with, and with the page's next
 * step: its button, where a terminal says to run the command again.
 */
function onThePage(text: string): string {
  return stripAnsi(text)
    .replace(/^[✖◦✔]\s+/, '')
    .replace(
      /,? (?:then|and) (?:capture|try|run the command) again\.(?=\s|$)/g,
      ', then press Start again.'
    )
    .trimEnd();
}
