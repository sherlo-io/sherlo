// The text a scene types is a member's: it is taken out of whatever the platform says.
import type { PlayStep } from './types.js';

/**
 * Text with everything `play` types replaced, also as a request's address carries it. For the
 * platform's words alone: a short typed text would garble the names the scene itself wrote.
 */
export function hidesTyped(play: readonly PlayStep[]): (text: string) => string {
  const typed: string[] = [];
  for (const step of play) {
    if ('type' in step && step.type.text !== '') {
      typed.push(step.type.text, encodeURIComponent(step.type.text));
    }
  }
  // The longest first: a text that holds a shorter one is replaced whole.
  typed.sort((one, other) => other.length - one.length);
  return (text) => typed.reduce((left, secret) => left.split(secret).join('<typed>'), text);
}
