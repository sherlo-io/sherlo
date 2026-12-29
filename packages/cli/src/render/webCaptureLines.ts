/**
 * WHAT `sherlo capture` PRINTS UNDER A WEB SCENE'S LINE (./sceneRunLine): why it stopped, what the
 * page said and where `--png` went. Internal road, see ../seams/webApp.
 */
import chalk from 'chalk';

export type WebCaptureDetails = {
  message?: string;
  /** The words on the screen, listed only when asked for. */
  words?: string[];
  pageErrors?: string[];
  png?: string;
  /** Why the `--png` picture could not be written. */
  pngError?: string;
};

export function renderWebCaptureDetails({
  message,
  words = [],
  pageErrors = [],
  png,
  pngError,
}: WebCaptureDetails): string[] {
  return [
    ...(message ? [`   ${message}`] : []),
    ...words.map((word) => `   ${word}`),
    ...pageErrors.map((error) => `${chalk.yellow('◦')}  page error: ${error}`),
    ...(png ? [chalk.dim(`Picture saved to ${png}`)] : []),
    ...(pngError ? [chalk.red(`Picture could not be saved: ${pngError}`)] : []),
  ];
}
