import { throwError } from '../../helpers';

/**
 * The build a command is about, from its positional argument, or a refusal that says what to pass
 * and why there is no default (../view/view's header names the read that does not exist).
 */
function resolveBuildIndex(buildArgument: string | undefined, thisCommand: string): number {
  if (buildArgument === undefined) {
    throwError({
      message:
        `\`npx sherlo ${thisCommand}\` needs the build to look at, e.g. \`npx sherlo ${thisCommand} 7\`.\n` +
        '  A build index is the `b=` value of its URL, which `npx sherlo test` prints when it\n' +
        '  opens a build. Looking one up by "latest" or by branch is not something this\n' +
        '  command can do yet.',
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
