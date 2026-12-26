import chalk from 'chalk';

/**
 * `ERROR: <first line>` in red, and the lines under it plain: only the line that says what went
 * wrong is red, and the fix under it reads as ordinary text, in every refusal at once.
 */
function labelled(label: string, message: string): string {
  const [firstLine, ...linesBelow] = `${label}: ${message.trim()}`.split('\n');
  return [chalk.red(firstLine), ...linesBelow].join('\n');
}

export default labelled;
