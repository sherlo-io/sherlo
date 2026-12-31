/**
 * ONE SCENE ON A PHONE, step by step: find the phone, read what the scene asks of it, make it
 * clean, set it up, boot the app on the scene.
 * `open --scene` (./open) and a click on the page (./openPhone) take the same steps; the page has
 * something to do between them, so each is a function of its own.
 */
import {
  appIsInstalled,
  applySceneDevice,
  deviceState,
  isTarget,
  letterbox,
  prepareCleanDevice,
  readLocalDevice,
  type NoTarget,
  type OpenSceneResult,
  type PhoneNotApplied,
  type PhoneToSet,
  type SceneDevice,
  type SceneTarget,
} from '../../seams';
import { deviceName, type OpenedScene } from '../../render';
import { phoneOfScene } from '../shared/phoneOfScene';

/** The phone a scene is to run on; one with no target has nothing to clean or launch. */
export type ScenePhone = { target: SceneTarget | NoTarget; hasApp: boolean };

export async function findPhone(): Promise<ScenePhone> {
  const target = await deviceState().sceneTarget();
  return { target, hasApp: isTarget(target) && (await appIsInstalled(target)) };
}

/** What the scene asks of the phone (signed out, permissions, location); none without the app. */
export async function readSetup(
  { target, hasApp }: ScenePhone,
  sceneId: string
): Promise<PhoneToSet | undefined> {
  return isTarget(target) && hasApp ? phoneOfScene(target, sceneId) : undefined;
}

/**
 * Save the phone and make it clean, and hand back what puts it back (which answers what it could
 * not); none without the app. Unlike a capture, it leaves the emulator's network alone: the scene
 * stays open for work, and a command that is killed must not leave the emulator with none.
 */
export async function cleanPhone(
  { target, hasApp }: ScenePhone,
  setup: PhoneToSet | undefined
): Promise<(() => Promise<string | undefined>) | undefined> {
  return isTarget(target) && hasApp
    ? prepareCleanDevice(target.device, target.app, setup)
    : undefined;
}

/** Set the clean phone up as the scene asks, and answer what the phone refused. */
export async function setPhoneUp(
  { target }: ScenePhone,
  setup: PhoneToSet | undefined
): Promise<PhoneNotApplied[]> {
  return isTarget(target) ? applySceneDevice(target, setup) : [];
}

export async function bootOnScene(
  { target, hasApp }: ScenePhone,
  run: { sceneId: string; port: number }
): Promise<OpenSceneResult> {
  // An app that is not on the phone ends as no app attached.
  if (isTarget(target) && !hasApp) return { kind: 'no-app', why: 'not-installed' };
  return letterbox().openScene({ ...run, target });
}

/** What the screen shows for what the letterbox answered about a scene. */
export function openedSceneEnding(
  answer: OpenSceneResult,
  run: { sceneId: string; port: number; phoneNotApplied?: PhoneNotApplied[] }
): OpenedScene {
  switch (answer.kind) {
    case 'no-bundler':
    case 'no-app':
      return { kind: answer.kind, port: run.port };
    case 'no-such-scene':
      return { kind: 'no-such-scene', sceneId: run.sceneId, known: answer.known };
    case 'scene-opened':
      return {
        kind: 'opened-scene',
        sceneId: answer.sceneId,
        route: answer.route,
        phoneNotApplied: run.phoneNotApplied,
      };
    default:
      return answer;
  }
}

/** The phone's name for people; its udid or serial says nothing to them, so it is never shown. */
export async function phoneName(device: SceneDevice): Promise<string> {
  const local = await readLocalDevice(device);
  const name = local && ('deviceId' in local ? deviceName(local.deviceId) : local.model);
  return name ?? (device.platform === 'ios' ? 'your simulator' : 'your Android device');
}
