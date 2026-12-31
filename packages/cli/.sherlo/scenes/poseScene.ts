import path from 'path';
import type { Scene } from '@sherlo/web/scenes';
import { POSES_ROOT, renderPose } from '../../src/commands/pose/catalogue';

/**
 * What a command prints in one pose, to a person and to an agent. The pose holds the command, its
 * faked data and what changes from run to run; `poses/<command>/<name>.txt` is the approved text.
 */
export function poseScene(name: string): Scene {
  const posePath = path.join(POSES_ROOT, `${name}.pose.json`);
  return {
    open: { terminal: (reader) => renderPose(posePath, reader) },
    ready: { requestsIdle: true },
  };
}
