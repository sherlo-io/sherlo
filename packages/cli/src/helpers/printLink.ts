import chalk from 'chalk';

/** A link, underlined. Returns the text; it has never printed anything. */
export default function printLink(link: string): string {
  return chalk.underline(link);
}
