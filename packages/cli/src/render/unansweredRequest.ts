import type { RefusedRequest } from '../../../react-native-storybook/src/mocking/refusedRequest';

/**
 * A request that no mock answered; the app lists it whether the story refused it or let it through.
 * The details are what a discover capture sends (masked, never a whole body); a story record keeps none.
 */
export type UnansweredRequest = RefusedRequest & {
  /** The npm package whose code made the request, when the app's call stack names one. */
  library?: string;
  /** Set on the Mac, never by the app: the package under node_modules whose code holds the host (see ../seams/senderByCode). */
  codeNames?: string;
};
