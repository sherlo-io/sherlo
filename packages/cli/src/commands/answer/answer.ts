/**
 * `sherlo answer <test>` - an agent answers a comment, and may resolve it, as the person logged in
 * with `sherlo login`. `<test>`, `--story` and `--comment` are what `sherlo view --json` gives as
 * the comment's `buildIndex`, the story's `viewId` and the comment's `id`.
 *
 * Only the saved login is used, as on `sherlo review`. An answer always has words.
 */
import { getAppBuildUrl, reporting, throwError } from '../../helpers';
import { emit, printTheLogoInATerminal, serverCalls } from '../../seams';
import {
  COMMENT_OPTION,
  FILE_OPTION,
  JSON_OPTION,
  MESSAGE_OPTION,
  RESOLVE_OPTION,
  STORY_OPTION,
} from '../../constants';
import type { Options } from '../../types';
import { resolveLogin } from '../shared';
import readTextFile from '../shared/readTextFile';
import resolveBuildIndex from '../shared/resolveBuildIndex';
import resolveConfigProject from '../shared/resolveConfigProject';
import { LONGEST_ANSWER, THIS_COMMAND } from './constants';
import { refuseAnswerError } from './refuseAnswerError';

async function answer(
  testArgument: string | undefined,
  passedOptions: Options<THIS_COMMAND>
): Promise<void> {
  // `--json` prints the record and nothing else, so no logo even in a terminal.
  const printJson = passedOptions[JSON_OPTION] === true;
  if (!printJson) printTheLogoInATerminal(passedOptions.projectRoot);

  const buildIndex = resolveBuildIndex(testArgument, THIS_COMMAND);
  const viewId = passedOptions[STORY_OPTION];
  const commentId = passedOptions[COMMENT_OPTION];
  if (!viewId || !commentId) {
    throwError({
      message:
        'Name the comment to answer: add `--story <viewId>` and `--comment <id>`, both given by ' +
        '`npx sherlo view <test> --json`.',
    });
  }
  const message = readMessage(passedOptions);
  const isResolved = passedOptions[RESOLVE_OPTION] === true;

  const { token } = resolveLogin(THIS_COMMAND);
  const { teamId, projectIndex } = resolveConfigProject(passedOptions, 'no comment to answer');

  reporting.setTag('build_index', String(buildIndex));

  await serverCalls()
    .answerComment({
      token,
      teamId,
      projectIndex,
      buildIndex,
      viewId,
      commentId,
      message,
      isResolved,
    })
    .catch((error: Error) => refuseAnswerError(error, buildIndex));

  emit({
    kind: printJson ? 'answer-json' : 'answer-result',
    record: {
      test: buildIndex,
      url: getAppBuildUrl({ buildIndex, projectIndex, teamId }),
      commentId,
      resolved: isResolved,
    },
  });
}

export default answer;

/* ========================================================================== */

/** The answer's words, from `--message` or from `--file`, and from one of them only. */
function readMessage(passedOptions: Options<THIS_COMMAND>): string {
  const text = passedOptions[MESSAGE_OPTION];
  const file = passedOptions[FILE_OPTION];

  if ((text === undefined) === (file === undefined)) {
    throwError({
      message:
        'An answer needs words: pass `--message "what you did"`, or `--file <path>` ' +
        '(`--file -` reads a pipe or a here-document), not both.',
    });
  }

  if (file === '-' && process.stdin.isTTY) {
    throwError({
      message: '`--file -` reads the answer from a pipe or a here-document, and none was piped in.',
    });
  }

  const message = file === undefined ? (text as string).trim() : readTextFile(file);

  if (!message) throwError({ message: 'The answer is empty: say what you did.' });
  if (message.length > LONGEST_ANSWER) {
    throwError({
      message: `The answer is too long: shorten it to ${LONGEST_ANSWER} characters and run again.`,
    });
  }

  return message;
}
