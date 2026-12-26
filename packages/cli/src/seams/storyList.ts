/**
 * THE STORY LIST - the question `sherlo capture --list` puts to the bundler's line: which story
 * ids does the running app have? The line answers from what the app last said, and sends an app that
 * shows itself to its Storybook first. No picture is taken.
 */
import { withPortTheAppAsks } from './appBundlerPort';
import { keepStrings } from './appLog';
import { askTheBundlerLine } from './bundlerLine';
import type { CaptureResult } from './captureOutcome';

/**
 * How long the tool waits: a little longer than the minute the line gives an app that shows itself
 * to open its Storybook.
 */
const LIST_PATIENCE_MS = 65_000;

/** What the app answered about its story ids: the two endings a capture has, or the ids. */
export type StoryListResult =
  | Extract<CaptureResult, { kind: 'no-bundler' | 'no-app' }>
  | { kind: 'listed'; ids: string[] };

/** Ask the line on this port for the story ids of the running app. */
export async function listLiveStories(port: number): Promise<StoryListResult> {
  const answer = await askTheBundlerLine({
    port,
    question: { action: 'listStories' },
    patienceMs: LIST_PATIENCE_MS,
  });

  if (answer.kind === 'nothing-on-the-port') return { kind: 'no-bundler' };
  if (answer.kind !== 'said' || answer.reply.kind === 'no-app') {
    return withPortTheAppAsks({ kind: 'no-app' as const }, port);
  }
  return { kind: 'listed', ids: keepStrings(answer.reply.stories) };
}
