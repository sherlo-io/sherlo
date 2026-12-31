/**
 * WHAT A SCENE ASKS OF THE PHONE, read before the phone is touched: its own setup from its file,
 * and every permission the app declares (one the scene does not list is granted). `capture` and
 * `open` set the same phone up for the same scene.
 */
import { throwError } from '../../helpers';
import {
  declaredPermissions,
  deviceOfScene,
  getCwd,
  type PhoneToSet,
  type SceneTarget,
} from '../../seams';

/** Throws, naming the file, when the scene's phone setup is not a plain literal. */
export async function phoneOfScene(target: SceneTarget, sceneId: string): Promise<PhoneToSet> {
  return { ...deviceOfScene(getCwd(), sceneId), declared: await declaredPermissions(target) };
}

/** What a command does with a scene file it cannot read; the page shows the plain reason instead. */
export function endOnUnreadableScene(error: unknown): never {
  return throwError({ message: error instanceof Error ? error.message : String(error) });
}
