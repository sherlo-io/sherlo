/**
 * THE WIRE OF `sherlo review` - which screens of a test wait for a review, and the review itself.
 * The seam (../seams/serverCalls) reaches both, so a pose can answer them instead of the network.
 *
 * The read asks `getBuildReview` for other fields than `sherlo view` does (./buildReviewRequest),
 * in a query of its own, so neither command can be refused over a field only the other reads.
 */
import { DEVICE_FIELDS, type ReviewPicture } from './buildReviewRequest';
import { postGraphql } from './graphqlRequest';

/** The most story names one read takes (the service refuses more). */
export const MAX_STORY_NAMES_PER_READ = 50;

/** A review is a write of many rows, so it is given longer than a single read. */
const REVIEW_TIMEOUT_MS = 30_000;

// The answers' shapes, written here until @sherlo/api-types carries them.

/** One story on one device, as far as a review needs it. */
export type PictureToReview = {
  /** Names the device to the review. */
  targetId: string;
  status: string;
  /** Nobody reviewed it yet, this branch caused its difference and its story did not fail. */
  isWaiting: boolean;
  /** Not this test's own finding: carried over from an earlier one. */
  isInherited: boolean;
  // The rest is answered only to a read `withLinks`. The links are signed and expire.
  device?: ReviewPicture['device'];
  snapshotUrl?: string | null;
  baselineUrl?: string | null;
  comparisonUrl?: string | null;
};

export type ScreensToReview = {
  stories: Array<{ viewId: string; name: string; pictures: PictureToReview[] }>;
};

export type ScreensToReviewVariables = {
  teamId: string;
  projectIndex: number;
  buildIndex: number;
  storyNames: string[];
  /** Also answer each picture's device and links: asked for a listing, not for a decision. */
  withLinks: boolean;
};

export type ReviewedScreen = { viewId: string; targetId: string };

export type ReviewScreensVariables = {
  teamId: string;
  projectIndex: number;
  buildIndex: number;
  status: 'approved' | 'reported';
  screens: ReviewedScreen[];
  comment?: string;
};

export type ReviewScreensAnswer = {
  reviewedCount: number;
  /** Named and still not reviewed: somebody else got there first, or the writing stopped. */
  notReviewed: ReviewedScreen[];
  waitingCount: number;
  /** The test's status after this review. */
  status: string;
};

const SCREENS_TO_REVIEW_QUERY = `
  query getBuildReview(
    $teamId: String!
    $projectIndex: Int!
    $buildIndex: Int!
    $storyNames: [String!]
    $withLinks: Boolean!
  ) {
    getBuildReview(teamId: $teamId, projectIndex: $projectIndex, buildIndex: $buildIndex, storyNames: $storyNames) {
      stories {
        viewId
        name
        pictures {
          targetId
          status
          isWaiting
          isInherited
          device @include(if: $withLinks) { ${DEVICE_FIELDS} }
          snapshotUrl @include(if: $withLinks)
          baselineUrl @include(if: $withLinks)
          comparisonUrl @include(if: $withLinks)
        }
      }
    }
  }
`;

const REVIEW_SCREENS_MUTATION = `
  mutation reviewScreens(
    $teamId: String!
    $projectIndex: Int!
    $buildIndex: Int!
    $status: AgentReviewStatus!
    $screens: [ReviewScreenInput!]!
    $comment: String
  ) {
    reviewScreens(
      teamId: $teamId
      projectIndex: $projectIndex
      buildIndex: $buildIndex
      status: $status
      screens: $screens
      comment: $comment
    ) {
      reviewedCount
      notReviewed {
        viewId
        targetId
      }
      waitingCount
      status
    }
  }
`;

/** The named stories of one test, or `null` when the service does not know the test. */
export async function fetchScreensToReview(
  endpointUrl: string,
  apiToken: string,
  variables: ScreensToReviewVariables,
  timeoutMs?: number
): Promise<ScreensToReview | null> {
  const data = await postGraphql<{ getBuildReview: ScreensToReview | null }>({
    endpointUrl,
    apiToken,
    timeoutMs,
    query: SCREENS_TO_REVIEW_QUERY,
    variables,
  });

  return data?.getBuildReview ?? null;
}

export async function sendScreensReview(
  endpointUrl: string,
  apiToken: string,
  variables: ReviewScreensVariables
): Promise<ReviewScreensAnswer> {
  const data = await postGraphql<{ reviewScreens: ReviewScreensAnswer }>({
    endpointUrl,
    apiToken,
    timeoutMs: REVIEW_TIMEOUT_MS,
    query: REVIEW_SCREENS_MUTATION,
    variables,
  });

  if (!data?.reviewScreens) throw new Error('Sherlo answered the review with no result.');

  return data.reviewScreens;
}
