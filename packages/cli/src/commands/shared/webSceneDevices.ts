/**
 * WHICH WEB DEVICES DRAW WHICH SCENE: a terminal scene (a command's output) is drawn for its two
 * readers, `web.person` and `web.agent`, and a page scene on the other web devices.
 */
import { throwError } from '../../helpers';
import type { WebTarget } from '../../seams';

type SceneKind = { terminal?: boolean };

export function isReaderTarget(target: WebTarget): boolean {
  return target === 'person' || target === 'agent';
}

export function drawsScene(target: WebTarget, scene: SceneKind): boolean {
  return isReaderTarget(target) === Boolean(scene.terminal);
}

/** Refuse, in one message, every scene that none of the run's devices draws. */
export function refuseScenesWithNoDevice(
  scenes: (SceneKind & { id: string })[],
  targets: WebTarget[]
): void {
  const left = scenes.filter((scene) => !targets.some((target) => drawsScene(target, scene)));
  if (left.length === 0) return;

  // A run has a device, so the scenes left out are all of one kind.
  const [kind, devices] = left[0].terminal
    ? ['terminal', '"web.person" or "web.agent"']
    : ['page', '"web.mobile" or "web.desktop"'];

  throwError({
    message:
      `No device of this run draws these ${kind} scenes: ` +
      `${left.map(({ id }) => id).join(', ')}.\n` +
      `  Add ${devices} to "devices" in the config.`,
  });
}
