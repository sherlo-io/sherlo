/**
 * THE `answerComment` WIRE WRITE of `sherlo answer`. The seam (../seams/serverCalls) reaches it,
 * so a pose can answer it instead of the network.
 *
 * It asks back for every field of every comment of the view: an open web page is told of the
 * answer with exactly what was asked for here.
 */
import { TAG_FIELDS } from './buildReviewRequest';
import { postGraphql } from './graphqlRequest';

/** A write is given longer than a single read. */
const ANSWER_TIMEOUT_MS = 30_000;

export type AnswerCommentVariables = {
  teamId: string;
  projectIndex: number;
  /** The test the comment was written on. */
  buildIndex: number;
  viewId: string;
  commentId: string;
  message: string;
  isResolved: boolean;
};

const ANSWER_COMMENT_MUTATION = `
  mutation answerComment(
    $teamId: String!
    $projectIndex: Int!
    $buildIndex: Int!
    $viewId: String!
    $commentId: String!
    $message: String!
    $isResolved: Boolean
  ) {
    answerComment(
      teamId: $teamId
      projectIndex: $projectIndex
      buildIndex: $buildIndex
      viewId: $viewId
      commentId: $commentId
      message: $message
      isResolved: $isResolved
    ) {
      buildIndex
      projectIndex
      teamId
      userId
      view {
        buildKey
        id
        comments {
          id
          createdAt
          message
          userId
          updatedAt
          isByAgent
          tags { ${TAG_FIELDS} }
          targetIds
          replyToId
          isResolved
          resolvedAt
          resolvedByUserId
          isResolvedByAgent
        }
        commentsCount
      }
    }
  }
`;

export async function sendCommentAnswer(
  endpointUrl: string,
  apiToken: string,
  variables: AnswerCommentVariables
): Promise<void> {
  const data = await postGraphql<{ answerComment: unknown }>({
    endpointUrl,
    apiToken,
    timeoutMs: ANSWER_TIMEOUT_MS,
    query: ANSWER_COMMENT_MUTATION,
    variables,
  });

  if (!data?.answerComment) throw new Error('Sherlo answered with no result.');
}
