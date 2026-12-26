// Module specifiers (and `@scope/*` prefixes) that must never be mockable, since mocking them
// would break Storybook's own runtime rather than the app under test. Not enforced here: the Metro
// side (metro/mockShims.js) keeps its own copy of this list and makes no mock for a match.
export const MOCK_DENY_LIST = ['react', 'react-native', '@storybook/*', '@sherlo/*'] as const;
