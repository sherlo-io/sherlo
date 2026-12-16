export const EVENT = "3_metro_config";

export const NEW_IMPORT_PACKAGE = "@sherlo/react-native-storybook/withStorybook";

/** The path setup wrote before the short one: an app set up with it keeps working. */
export const OLD_IMPORT_PACKAGE = "@sherlo/react-native-storybook/metro/withStorybook";

/** Storybook's own withStorybook path, with or without `metro/`: the one fact the patterns below share. */
const STORYBOOK_WITH_STORYBOOK_PATH = "@storybook/react-native/(?:metro/)?withStorybook";

/** A path that is exactly Storybook's own withStorybook. */
export const STORYBOOK_WITH_STORYBOOK_PATH_RE = new RegExp(`^${STORYBOOK_WITH_STORYBOOK_PATH}$`);

/** The whole line that requires Storybook's own withStorybook. */
export const WITH_STORYBOOK_IMPORT_RE = new RegExp(
  `^.*require\\(["']${STORYBOOK_WITH_STORYBOOK_PATH}["']\\).*$`,
  "m",
);

/** Storybook's own withStorybook, loaded by require or by import. */
export const STORYBOOKS_WITH_STORYBOOK_RE = new RegExp(`["']${STORYBOOK_WITH_STORYBOOK_PATH}["']`);
