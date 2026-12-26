/**
 * The posed run over this tool's own command line. It is apart from ./pose, which takes the command
 * line as an argument: ../../start names the commands, and `pose` is one of them.
 */
import start from '../../start';
import type { CommandPose } from '../../seams';
import { poseWith, runPoseWith, type PoseOptions } from './pose';

export const runPose = (commandPose: CommandPose, options?: PoseOptions) =>
  runPoseWith(start, commandPose, options);

export const pose = (documentPath: string, options: PoseOptions) =>
  poseWith(start, documentPath, options);
