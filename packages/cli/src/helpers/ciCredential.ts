/** The variable CI keeps the project token in. */
export const PROJECT_TOKEN_ENV_VAR = 'SHERLO_TOKEN';

/** The project token of this run. An empty one counts as unset: GitHub makes one of a missing secret. */
export function projectTokenOfRun(): string | undefined {
  const token = process.env[PROJECT_TOKEN_ENV_VAR];
  return token?.trim() ? token : undefined;
}

export function isGitHubActions(): boolean {
  return process.env.GITHUB_ACTIONS === 'true';
}

/** Whether a push of this run spends a credential of CI rather than a person's login. */
export function hasCiCredential(): boolean {
  return projectTokenOfRun() !== undefined || isGitHubActions();
}
