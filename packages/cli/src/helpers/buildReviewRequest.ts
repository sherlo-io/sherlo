/**
 * THE `getBuildReview` WIRE READ - what people said about the stories of one test: their comments,
 * and the pictures of each story they rejected or commented on. The seam (../seams/serverCalls)
 * reaches it, so a pose can answer it instead of the network; ../commands/view/readBuildReview
 * reads it once.
 *
 * A query of its own, so a service without it never refuses the read of the test itself. Every
 * field is named as the service names it.
 */
import { CodedRequestError, postGraphql } from './graphqlRequest';
import stripControlCharacters from './stripControlCharacters';

// The answer's shapes, written here until @sherlo/api-types carries them.
export type ReviewComment = {
  id: string;
  message: string;
  /** The display name, `null` when unknown; never an email. */
  author: string | null;
  createdAt: string;
  updatedAt: string | null;
  /** The test it was written on: lower than the test read means it was carried over. */
  buildIndex: number;
  // The rest is answered only for a team that has it, and left out when it says nothing.
  /** An agent wrote it from the command line, as the author. */
  isByAgent?: boolean;
  /** The elements the message names as `[n name]`. */
  tags?: CommentTag[];
  /** The devices it is about. */
  devices?: CommentDevice[];
  /** The comment this one answers. */
  replyToId?: string;
  /** On a comment that answers none. */
  isResolved?: boolean;
  resolvedAt?: string;
  /** The display name of who last resolved or reopened it. */
  resolvedBy?: string;
  isResolvedByAgent?: boolean;
};

/** An element of a picture. Every string comes from the tested app, so none is to be trusted. */
export type CommentTag = {
  n: number;
  device?: string;
  testID?: string;
  label?: string;
  text?: string;
  class?: string;
  path?: number[];
  rect?: number[];
};

export type CommentDevice = {
  targetId: string;
  name: string;
  osVersion: string;
  osTheme: string;
  osLocale: string;
  osFontScale: string;
  /** Set for a browser size only. */
  windowWidth?: number;
  windowHeight?: number;
};

/** One story on one device. The links are signed and live 1 to 2 hours. */
export type ReviewPicture = {
  device: {
    id: string;
    osVersion: string;
    osTheme: string;
    osLocale: string;
    osFontScale: string;
  };
  /** The words of the story's own status, for this device alone. */
  status: string;
  snapshotUrl: string | null;
  baselineUrl: string | null;
  comparisonUrl: string | null;
};

type StoryReview = {
  /** Names the story to `sherlo answer`; there when a comment of the story can be answered. */
  viewId?: string;
  name: string;
  /** Oldest first. */
  comments: ReviewComment[];
  pictures: ReviewPicture[];
};

/** Only the stories a person rejected or commented on. */
export type BuildReview = { stories: StoryReview[] };

export type BuildReviewVariables = {
  teamId: string;
  projectIndex: number;
  buildIndex: number;
};

/** The fields of `ReviewPicture['device']`, as a query asks for them. */
export const DEVICE_FIELDS = 'id osVersion osTheme osLocale osFontScale';

/** The fields of `CommentTag`, as a query asks for them. */
export const TAG_FIELDS = 'n device testID label text class path rect';

const THREAD_FIELDS = `
          isByAgent
          tags { ${TAG_FIELDS} }
          devices { targetId name osVersion osTheme osLocale osFontScale windowWidth windowHeight }
          replyToId
          isResolved
          resolvedAt
          resolvedBy
          isResolvedByAgent
`;

const buildReviewQuery = (withThreads: boolean) => `
  query getBuildReview($teamId: String!, $projectIndex: Int!, $buildIndex: Int!) {
    getBuildReview(teamId: $teamId, projectIndex: $projectIndex, buildIndex: $buildIndex) {
      stories {
        ${withThreads ? 'viewId' : ''}
        name
        comments {
          id
          message
          author
          createdAt
          updatedAt
          buildIndex
          ${withThreads ? THREAD_FIELDS : ''}
        }
        pictures {
          device { ${DEVICE_FIELDS} }
          status
          snapshotUrl
          baselineUrl
          comparisonUrl
        }
      }
    }
  }
`;

/** The review of one test, or `null` when the service does not know the test. */
export async function fetchBuildReview(
  endpointUrl: string,
  apiToken: string,
  variables: BuildReviewVariables,
  timeoutMs?: number
): Promise<BuildReview | null> {
  const read = (withThreads: boolean) =>
    postGraphql<{ getBuildReview: BuildReview | null }>({
      endpointUrl,
      apiToken,
      timeoutMs,
      query: buildReviewQuery(withThreads),
      variables,
    });

  // A service that does not know the newer fields refuses the whole query, so it is asked again
  // without them.
  const data = await read(true).catch((error: Error) => {
    if (error instanceof CodedRequestError && error.message.includes('FieldUndefined')) {
      return read(false);
    }
    throw error;
  });

  const review = data?.getBuildReview;
  return review ? { stories: review.stories.map(tidyStory) } : null;
}

/* ========================================================================== */

/**
 * The story as the record prints it. A team without the newer facts is answered `null` for them,
 * and its comments read as they always did.
 */
function tidyStory({ viewId, comments, ...story }: StoryReview): StoryReview {
  const tidied = comments.map(tidyComment);
  const canBeAnswered = tidied.some(({ isResolvedByAgent }) => isResolvedByAgent !== undefined);

  return { ...(canBeAnswered && { viewId }), ...story, comments: tidied };
}

function tidyComment(comment: ReviewComment): ReviewComment {
  const {
    isByAgent,
    tags,
    devices,
    replyToId,
    isResolved,
    resolvedAt,
    resolvedBy,
    isResolvedByAgent,
    ...said
  } = comment;

  return {
    ...said,
    message: stripControlCharacters(said.message),
    author: said.author && stripControlCharacters(said.author),
    ...withoutNulls({
      isByAgent: isByAgent || undefined,
      tags: tags?.map(tidyTag),
      devices: devices?.map(withoutNulls),
      replyToId,
      isResolved,
      resolvedAt,
      resolvedBy: resolvedBy && stripControlCharacters(resolvedBy),
      isResolvedByAgent,
    }),
  };
}

function tidyTag(tag: CommentTag): CommentTag {
  return Object.fromEntries(
    Object.entries(withoutNulls(tag)).map(([key, value]) => [
      key,
      typeof value === 'string' ? stripControlCharacters(value) : value,
    ])
  ) as CommentTag;
}

function withoutNulls<Value extends object>(value: Value): Value {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field != null)) as Value;
}
