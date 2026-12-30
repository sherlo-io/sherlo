import { throwError } from '../../helpers';

/**
 * The build a command is about, from its positional argument. A command that writes to a build
 * takes no default: the newest one may not be the one the person looked at.
 */
function resolveBuildIndex(buildArgument: string | undefined, thisCommand: string): number {
  if (buildArgument === undefined) {
    throwError({
      message:
        `\`npx sherlo ${thisCommand}\` needs a build number, e.g. \`npx sherlo ${thisCommand} 7\`.\n` +
        '  It is the `b=` value of the build URL, which `npx sherlo test` prints. For the newest\n' +
        '  build, run `npx sherlo view`.',
    });
  }

  const buildIndex = Number(buildArgument);

  if (!Number.isInteger(buildIndex) || buildIndex < 1) {
    throwError({
      message: `\`${buildArgument}\` is not a build index. Pass the build's number, e.g. \`npx sherlo ${thisCommand} 7\`.`,
    });
  }

  return buildIndex;
}

export default resolveBuildIndex;
