/**
 * THE `getBuildReview` WIRE READ - what people said about the stories of one test: their comments,
 * and the pictures of each story they rejected or commented on. The seam (../seams/serverCalls)
 * reaches it, so a pose can answer it instead of the network; ../commands/view/readBuildReview
 * reads it once.
 *
 * A query of its own, so a service without it never refuses the read of the test itself. Every
 * field is named as the service names it.
 */
import { postGraphql } from './graphqlRequest';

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

export type StoryReview = {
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

const BUILD_REVIEW_QUERY = `
  query getBuildReview($teamId: String!, $projectIndex: Int!, $buildIndex: Int!) {
    getBuildReview(teamId: $teamId, projectIndex: $projectIndex, buildIndex: $buildIndex) {
      stories {
        name
        comments {
          id
          message
          author
          createdAt
          updatedAt
          buildIndex
        }
        pictures {
          device {
            id
            osVersion
            osTheme
            osLocale
            osFontScale
          }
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
  const data = await postGraphql<{ getBuildReview: BuildReview | null }>({
    endpointUrl,
    apiToken,
    timeoutMs,
    query: BUILD_REVIEW_QUERY,
    variables,
  });

  return data?.getBuildReview ?? null;
}
