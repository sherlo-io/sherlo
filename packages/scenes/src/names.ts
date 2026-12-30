// How a name in a scene matches one on the screen: one rule, used by every platform's screen.
import type { TapTarget } from './types.js';

/** One view or text a scene names. */
export interface ViewName {
  by: 'testID' | 'text' | 'label';
  name: string;
}

/** The one name a target is matched by: its testID, else its label, else its text. */
export function matchedBy({ testID, label, text }: TapTarget): ViewName | undefined {
  if (testID !== undefined) return { by: 'testID', name: testID };
  if (label !== undefined) return { by: 'label', name: label };
  return text === undefined ? undefined : { by: 'text', name: text };
}

/**
 * A text or a label as the match reads it: every run of whitespace is one space, none at its ends,
 * and curly quotes are straight. The whole string stays: no part of it is matched. It uses nothing
 * of this module, so a platform may run it inside a page.
 */
export function asMatched(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
}

/** Whether a view is one `target` names. `read` gives the view's own testID, text or label. */
export function isMatch(
  target: TapTarget,
  read: (by: ViewName['by']) => string | null | undefined
): boolean {
  const wanted = matchedBy(target);
  const found = wanted && read(wanted.by);
  if (!wanted || typeof found !== 'string') return false;
  return wanted.by === 'testID'
    ? found === wanted.name
    : asMatched(found) === asMatched(wanted.name);
}
