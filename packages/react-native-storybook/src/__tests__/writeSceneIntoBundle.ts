/**
 * The generated scene list (src/bundledScenes.ts) is the slot Sherlo's bundler replaces with a
 * project's scenes, so a test writes the scene its bundle holds into it. Tests reach that file only
 * through here.
 */
type BundledScene = (typeof import("../bundledScenes"))["default"][string];

/** Writes the scene into the list the next import of the SDK reads: call it after vi.resetModules. */
export async function writeSceneIntoBundle(
  sceneId: string,
  scene: Omit<BundledScene, "device"> & Partial<Pick<BundledScene, "device">>,
): Promise<void> {
  const { default: bundledScenes } = await import("../bundledScenes");
  bundledScenes[sceneId] = scene as BundledScene;
}
