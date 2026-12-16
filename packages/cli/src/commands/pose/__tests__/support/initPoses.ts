/**
 * THE COMMITTED INIT POSES, read for a test: the pose itself and the screen the catalogue committed
 * for it. One reader for every test file that runs an init pose.
 */
import fs from "fs";
import path from "path";
import type { CommandPose } from "../../../../seams/commandPose";
import { POSES_ROOT } from "../../catalogue";
import { readPoseDocument } from "../../readPose";

/** One of the committed init poses, read the way `sherlo pose` reads it. */
export function poseNamed(name: string): CommandPose {
  return readPoseDocument(
    fs.readFileSync(path.join(POSES_ROOT, "init", `${name}.pose.json`), "utf8"),
  );
}

/** The bytes the catalogue committed for a file of the init poses: the whole screen, then its exit code. */
export function committedInitFile(file: string): string {
  return fs.readFileSync(path.join(POSES_ROOT, "init", file), "utf8");
}
