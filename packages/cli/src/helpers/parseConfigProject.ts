import { TEAM_ID_LENGTH } from '@sherlo/shared';
import throwError from './throwError';

/** The team id, a slash and the project's number, such as `k3j9x2ab/4`. */
const CONFIG_PROJECT_SHAPE = new RegExp(`^([^/\\s]{${TEAM_ID_LENGTH}})/([1-9][0-9]*)$`);

/**
 * The team and project the config's `projectId` names. The config file is JSON a person wrote, so
 * its `projectId` may be anything at all.
 */
export default function parseConfigProject(configProject: unknown): {
  teamId: string;
  projectIndex: number;
} {
  const match = typeof configProject === 'string' ? CONFIG_PROJECT_SHAPE.exec(configProject) : null;

  if (!match) refuseMalformedProject(configProject);

  return { teamId: match[1], projectIndex: Number(match[2]) };
}

function refuseMalformedProject(configProject: unknown): never {
  const shownValue =
    typeof configProject === 'string' ? configProject : JSON.stringify(configProject);

  throwError({
    message:
      `The \`projectId\` in sherlo.config.json is \`${shownValue}\`, which is not a team id, a slash and a project number.\n` +
      '  It looks like `k3j9x2ab/4`. Run `npx sherlo init` to write it.',
  });
}
