/**
 * What `sherlo answer` prints when the answer is written: one record, as the screen a person reads
 * or, with `--json`, as the record alone.
 */
import chalk from 'chalk';
import { renderReviewLink } from './testSteps';

export type AnswerRecord = {
  test: number;
  url: string;
  /** The comment answered. */
  commentId: string;
  /** This answer resolved it. */
  resolved: boolean;
};

export function renderAnswerResult({ url, resolved }: AnswerRecord): string[] {
  const done = resolved ? 'Answered and resolved the comment' : 'Answered the comment';

  return ['', `${chalk.green('✔')}  ${done}`, '', renderReviewLink(url), ''];
}

/** `sherlo answer --json`'s entire output. */
export function renderAnswerJson(record: AnswerRecord): string {
  return JSON.stringify(record, null, 2);
}
