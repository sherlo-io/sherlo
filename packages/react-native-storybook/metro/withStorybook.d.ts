export interface WithStorybookOptions {
  /**
   * Whether Storybook is enabled for this build. When `false`, Sherlo installs the
   * storybook-disabled polyfill instead of the full one. It counts only on the older Storybook
   * setup; the default setup ignores it. Unrelated to mocking.
   */
  enabled?: boolean;

  /** Path to the Storybook config directory (e.g. `./.storybook`). */
  configPath?: string;

  /**
   * Extra module keys to make mockable that the story scan cannot see - a module whose
   * name a story composes while the app runs, rather than naming it with an import
   * expression the scan can read.
   */
  mockModules?: string[];

  [key: string]: unknown;
}

/**
 * Wraps the app's Metro config, so that the same app can open on Storybook, show scenes and take mocks.
 *
 * ```js
 * // metro.config.js
 * const { getDefaultConfig } = require('expo/metro-config');
 * const { withStorybook } = require('@sherlo/react-native-storybook/withStorybook');
 *
 * module.exports = withStorybook(getDefaultConfig(__dirname));
 * ```
 *
 * | Option | Default | What it is |
 * | --- | --- | --- |
 * | `enabled` | not set | Storybook's own switch. It counts only on the older Storybook setup, in a debug build with no `SHERLO_BUILD` |
 * | `configPath` | `.rnstorybook`, else `.storybook` | The folder with the Storybook config. The first of the two that exists |
 * | `mockModules` | none | Extra modules to make mockable that the story scan cannot see |
 *
 * The config can be an object, a function or a promise. An app with no Storybook config folder gets scenes only.
 *
 * What goes wrong:
 *
 * - No app entry: `Sherlo could not find your app's entry file. It looked for the "main" field in package.json, then for index.js. Sherlo needs the app's entry to choose between the app and Storybook at launch, so add a "main" field that points to it.`
 * - On Storybook's default setup, the app imports the Storybook entry itself: `<importer> imports the Storybook entry file. On Storybook's default setup, Sherlo loads Storybook itself, so remove that import.`
 * - Package exports are off: `Sherlo loaded its mock registry twice, so no mock can reach the module it names. This happens when package exports are off: set resolver.unstable_enablePackageExports to true in metro.config.js`
 * - The app was built with an older SDK than the one installed: `Sherlo: this app was built with SDK <native>, older than the installed package <js>. Rebuild the app.`
 */
declare function withStorybook(config: any, options?: WithStorybookOptions): any;
export default withStorybook;
export { withStorybook };
