/**
 * `sherlo open` ON A WEB PROJECT: a review page in the person's own browser shows the project's
 * scenes and runs one of them live, held open by the project's `@sherlo/web` (../../seams/webApp).
 * The command serves that page until it is stopped (./serveScenes).
 */
import {
  LIST_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
} from '../../constants';
import { throwError } from '../../helpers';
import { WEB_PACKAGE_INSTALL_LINE, type WebPackage } from '../../seams';
import refuseInBrowser from '../shared/refuseInBrowser';
import type { OpenOptions } from './openOptions';
import { serveScenes } from './serveScenes';

export async function openWeb(web: WebPackage, passedOptions: OpenOptions): Promise<void> {
  refuseInBrowser({
    [`\`--${WAIT_OPTION}\``]: passedOptions[WAIT_OPTION],
    [`\`--${PORT_OPTION}\``]: passedOptions[PORT_OPTION],
    [`\`--${TIMEOUT_OPTION}\``]: passedOptions[TIMEOUT_OPTION],
  });

  if (passedOptions[STORY_OPTION]) {
    throwError({
      message:
        `A web project has no stories to open with \`--${STORY_OPTION}\`: ` +
        `name a scene with \`--${SCENE_OPTION} <id>\`.\n` +
        '\n' +
        `  \`npx sherlo capture --${LIST_OPTION}\` lists them.`,
    });
  }

  if (!web.openSceneStream) {
    throwError({
      message:
        'This project has a `@sherlo/web` too old to open a scene. Update it:\n' +
        `  \`${WEB_PACKAGE_INSTALL_LINE}\``,
    });
  }

  await serveScenes({
    openSceneStream: web.openSceneStream,
    sceneId: passedOptions[SCENE_OPTION],
  });
}
