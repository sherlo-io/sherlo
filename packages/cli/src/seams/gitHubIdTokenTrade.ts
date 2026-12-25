/** The service's answer to `tradeGitHubIdToken` (./serverCalls). */
export type GitHubIdTokenTrade =
  | { status: 'signed-in'; token: string }
  | { status: 'not-connected'; teamName: string };
