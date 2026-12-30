import { parseConfigProject, throwError } from '../../helpers';
import type { Options } from '../../types';
import getOptionsWithDefaults from './getValidatedCommandParams/getOptionsWithDefaults';
import parseConfigFile from './getValidatedCommandParams/getNormalizedConfig/parseConfigFile';
import resolveConfigPath from './getValidatedCommandParams/getNormalizedConfig/resolveConfigPath';

/**
 * The team and project of the config's `projectId`, for a command that runs on the saved login.
 * `without` ends the refusal: what there is none of without a project.
 */
function resolveConfigProject(
  passedOptions: Options<'review'> | Options<'answer'>,
  without: string
): { teamId: string; projectIndex: number } {
  const { projectId } = parseConfigFile(resolveConfigPath(getOptionsWithDefaults(passedOptions)));

  if (projectId === undefined) {
    throwError({
      message:
        `sherlo.config.json names no project, so there is ${without}.\n` +
        '  Run `npx sherlo init` to choose one. It writes `projectId` into the config.',
    });
  }

  return parseConfigProject(projectId);
}

export default resolveConfigProject;
