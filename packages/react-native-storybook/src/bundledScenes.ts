import type { GivenMark } from './builtIn/scenes';
import type { ScenePhone } from './sceneDeviceTypes';

/**
 * EVERY SCENE THE BUNDLE HOLDS, by its id (`chat--conversation`): the file that declares it, from
 * the project root as the bundler's scan names it (`./src/chat.scenes.tsx`), the scene's name in
 * that file, its phone settings and member, and a function that requires the file.
 *
 * This module is empty on purpose. Sherlo's bundler config answers the SDK's imports of it with
 * the project's own list, written while the bundler starts and again each time a scene file
 * changes while it runs (metro/sceneFiles.js, writeBundledScenesModule and keepSceneListCurrent),
 * and requiring a scene file is left to the one launch that opens it.
 * A bundle made without Sherlo's bundler config holds no scenes.
 */
type BundledScene = {
  filePath: string;
  /** The scene's key in its file (`MenuOpen`). */
  sceneName: string;
  /** The component's title with the folders it sits in, in words (`Account/Sign In`). */
  title: string;
  /** The scene's name in words (`Menu Open`). */
  name: string;
  /** The scene's phone settings and member, worked out from its `given` list while bundling. */
  device: ScenePhone;
  /** Which entries of its `given` list a shared file built, worked out while bundling. */
  shared?: GivenMark;
  loadFile: () => unknown;
};

const bundledScenes: Record<string, BundledScene> = {};

export default bundledScenes;
