/**
 * THE SCENE OPTIONS OF `open` AND `capture` - listed only for a team with the scenes flag on.
 *
 * `start()` decides before it builds the commands, because the list depends on the answer. Only a
 * line naming `open` or `capture` asks (through the workstation seam, which keeps the answer for
 * the run, ../../seams/scenesFlag); any other command lists no scene option, so it asks nothing. A run that
 * was never asked, as a pose states nothing about a team, lists today's options; a run the service
 * answered "no" for, or could not answer, lists none.
 */
import {
  ALL_SCENES_OPTION,
  AREA_OPTION,
  CAPTURE_COMMAND,
  DEFAULT_CONFIG_FILENAME,
  DISCOVER_OPTION,
  OPEN_COMMAND,
  PNG_OPTION,
  SCENE_OPTION,
  SUGGEST_COMMAND,
} from '../../constants';
import { projectFiles, takesBrowserRoad, webAppsOn, workstation } from '../../seams';
import { readProjectJson } from '../../helpers';

/** The scene options as `--help` words them; `start.ts` lists them only when scenes are on. */
export const SCENE_OPTION_DEFINITION: Record<string, [string, string]> = {
  [SCENE_OPTION]: [
    `--${SCENE_OPTION} <id>`,
    'The scene to boot the app fresh on, by its id (e.g. chat--conversation) - instead of --story',
  ],
  [ALL_SCENES_OPTION]: ['--all-scenes', 'Capture every scene the app declares, each one kept'],
  [DISCOVER_OPTION]: [
    `--${DISCOVER_OPTION}`,
    'List the requests the scene makes that no mock answers, as rules to paste into a mocks file in .sherlo/scenes/data. Writes no picture. Needs --scene.',
  ],
  [AREA_OPTION]: [
    `--${AREA_OPTION} <test id>`,
    'Print the text tree of the one element with this test id. Web scenes only. Needs --scene.',
  ],
};

/** Whether scenes are on for this run: off only when the service answered "no" for the team. */
export function scenesOn(): boolean {
  return workstation().scenesFlag() !== 'off';
}

/** The scene options `open` takes: none with scenes off. */
export function openSceneOptions(): string[] {
  return scenesOn() || webAppsOn() ? [SCENE_OPTION] : [];
}

/**
 * Whether the service said this team has scenes or web apps. The top-level `--help` asks nobody,
 * and must not tell a team without them that they exist, so not asked counts as no here.
 */
export function scenesOrWebAppsConfirmed(): boolean {
  return workstation().scenesFlag() === 'on' || webAppsOn();
}

/** The scene options `capture` takes (`--png` only goes with a scene): none with scenes off. */
export function captureSceneOptions(): string[] {
  if (!scenesOn() && !webAppsOn()) return [];

  return [SCENE_OPTION, ALL_SCENES_OPTION, DISCOVER_OPTION, PNG_OPTION, AREA_OPTION];
}

/** Ask for the team of the project the config in the working folder names, if a command needs it. */
export async function decideScenesBeforeCommands(args: string[]): Promise<void> {
  const asking = [OPEN_COMMAND, CAPTURE_COMMAND, SUGGEST_COMMAND];
  if (!args.some((arg) => asking.includes(arg))) return;

  const configProject = readProjectJson(projectFiles().root(), DEFAULT_CONFIG_FILENAME)?.projectId;
  await workstation().askScenesFlag(configProject);

  // A web project takes the scene options of `open` and `capture` even with scenes off; asked only
  // for one.
  if (args.includes(OPEN_COMMAND) || args.includes(CAPTURE_COMMAND)) {
    await takesBrowserRoad(projectFiles().root());
  }
}
