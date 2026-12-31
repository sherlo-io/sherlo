/**
 * What `sherlo review` prints when it ends: one record, as the screen a person reads or, with
 * `--json`, as the record alone. A decision and a listing each have a record of their own.
 */
import chalk from 'chalk';
import type { ReviewPicture } from '../helpers';
import { WEB_DEVICE_TARGETS } from '../seams';
import { deviceName, renderReviewLink } from './testSteps';

/** The screens that wait for a review, with their waiting pictures only. */
export type ReviewWaitingRecord = {
  test: number;
  url: string;
  waiting: Array<{ name: string; pictures: Array<ReviewPicture & { isInherited: boolean }> }>;
  /** Screens that failed, which are not read. */
  failedScreens: number;
};

export type ReviewRecord = {
  test: number;
  url: string;
  decision: 'approved' | 'rejected';
  /** Pictures reviewed: one screen on one device is one picture. */
  reviewedCount: number;
  /** The screens with a picture that was sent and not reviewed. */
  notReviewed: string[];
  /** `null`, with `status`, when nothing was sent, so the service said neither. */
  waitingCount: number | null;
  status: string | null;
  /** What `--approve-all` did not take: waiting pictures carried over, and screens that failed. */
  leftOut: { carriedOver: number; failedScreens: number };
};

export function renderReviewResult(record: ReviewRecord): string[] {
  const { decision, reviewedCount, notReviewed, waitingCount, status, leftOut } = record;
  const lines = [
    reviewedCount > 0
      ? `${chalk.green('✔')}  ${decision === 'approved' ? 'Approved' : 'Rejected'} ${countOfPictures(
          reviewedCount
        )}`
      : `${chalk.dim('◦')}  No picture was ${decision}`,
  ];

  if (leftOut.carriedOver > 0) {
    lines.push(
      `   Left out ${countOfPictures(leftOut.carriedOver)} carried over from an earlier test:`,
      '   approve those screens by name.'
    );
  }

  if (leftOut.failedScreens > 0) {
    const screens = leftOut.failedScreens === 1 ? 'screen that failed' : 'screens that failed';
    lines.push(
      `   Left out ${leftOut.failedScreens} ${screens}: look at the Review link,`,
      '   then approve by name what is right.'
    );
  }

  if (notReviewed.length > 0) {
    lines.push(
      chalk.yellow(`!  Not reviewed: ${quotedNames(notReviewed)}`),
      `   Run \`npx sherlo review ${record.test}\` and name those that still wait.`
    );
  }

  if (waitingCount !== null) {
    lines.push(
      `   ${countOfPictures(waitingCount)} still ${waitingCount === 1 ? 'waits' : 'wait'}. ` +
        `Test status: ${status}`
    );
  }

  return ['', ...lines, '', renderReviewLink(record.url), ''];
}

export function renderReviewWaiting(record: ReviewWaitingRecord): string[] {
  const { test, url, waiting, failedScreens } = record;
  const command = `npx sherlo review ${test}`;
  const lines =
    waiting.length === 0
      ? [`${chalk.dim('◦')}  No screen waits for a review`]
      : [
          `${waiting.length} ${waiting.length === 1 ? 'screen waits' : 'screens wait'} ` +
            'for a review:',
          '',
          ...waiting.map(
            ({ name, pictures }) => `   ${name}: ${pictures.map(describePicture).join('; ')}`
          ),
        ];

  if (failedScreens > 0) {
    const screens = failedScreens === 1 ? 'screen that failed is' : 'screens that failed are';
    const them = failedScreens === 1 ? 'it' : 'them';
    lines.push(
      '',
      `   ${failedScreens} ${screens} not listed: look at ${them} at the Review link first.`
    );
  }

  if (waiting.length > 0) {
    lines.push(
      '',
      `   Look at every picture first: \`${command} --json\` links to them.`,
      `   Then: ${command} --approve "<screen>" ...`,
      `   Or:   ${command} --reject "<screen>" ... --comment "what is wrong"`
    );
  }

  return ['', ...lines, '', renderReviewLink(url), ''];
}

/** `--token` on `sherlo review` or `answer`: no token of any kind does either, so none is offered. */
export function renderLoginOnlyTakesNoToken(command: 'review' | 'answer'): {
  message: string;
  below: string;
} {
  return {
    message: `\`npx sherlo ${command}\` takes no token: it ${command}s as the person logged in.`,
    below: `Run \`npx sherlo login\`, then ${command} without \`--token\`.`,
  };
}

/** `sherlo review --json`'s entire output. */
export function renderReviewJson(record: ReviewRecord | ReviewWaitingRecord): string {
  return JSON.stringify(record, null, 2);
}

/** Screen names as a refusal or a result line lists them. */
export function quotedNames(names: string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}

/* ========================================================================== */

/**
 * `Pixel 7 (13, light, en_US, M)`, then whether the picture is carried over. A web screen has no
 * system version and no font size of its own: `web.desktop (light, en_US)`.
 */
function describePicture({ device, isInherited }: ReviewPicture & { isInherited: boolean }) {
  const { id, osVersion, osTheme, osLocale, osFontScale } = device;
  const name = deviceName(id) ?? id;
  const look =
    id in WEB_DEVICE_TARGETS ? [osTheme, osLocale] : [osVersion, osTheme, osLocale, osFontScale];
  const label = `${name} (${look.join(', ')})`;

  return isInherited ? `${label} [carried over]` : label;
}

function countOfPictures(count: number): string {
  return `${count} ${count === 1 ? 'picture' : 'pictures'}`;
}
