// The text a scene types is a member's: it is taken out of whatever the platform says.
import type { PlayStep } from './types.js';

/** From this length on a typed text is taken out also where it is a part of a longer word. */
const LONG_ENOUGH = 6;

/** Asked with no `\p{L}`, which the engine of an older app does not know. */
const isLetterOrDigit = (one: string): boolean =>
  /[0-9]/.test(one) || one.toLowerCase() !== one.toUpperCase();

function standsWhole(said: string, start: number, end: number): boolean {
  const afterEncoded = /%[0-9a-f]{2}$/i.test(said.slice(Math.max(0, start - 3), start));
  const joinedBefore = start > 0 && isLetterOrDigit(said[start - 1]) && !afterEncoded;
  return !joinedBefore && !(end < said.length && isLetterOrDigit(said[end]));
}

/**
 * Text with everything `play` types replaced, also as a request's address carries it. A short typed
 * text goes only where it stands whole, and a single character stays: "4" is no secret, and without
 * it "status code 404" says nothing.
 */
export function hidesTyped(play: readonly PlayStep[]): (text: string) => string {
  const typed = play
    .map((step) => ('type' in step ? step.type.text : ''))
    .filter((text) => text.length > 1);
  if (typed.length === 0) return (text) => text;

  const anywhere = new Set<string>();
  const wanted: string[] = [];
  typed.forEach((text) => {
    const forms = [text, encodeURIComponent(text)];
    if (text.length >= LONG_ENOUGH) forms.forEach((form) => anywhere.add(form));
    wanted.push(...forms);
  });
  // The longest first: a text that holds a shorter one is replaced whole.
  wanted.sort((one, other) => other.length - one.length);
  const anyOfThem = new RegExp(
    wanted.map((form) => form.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'),
    'g'
  );
  return (text) =>
    text.replace(anyOfThem, (found: string, start: number) =>
      anywhere.has(found) || standsWhole(text, start, start + found.length) ? '<typed>' : found
    );
}
