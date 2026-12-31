/**
 * WHAT `sherlo capture` PRINTS UNDER A WEB SCENE'S LINE (./sceneRunLine): why it stopped, what the
 * page said and where `--png` went. Internal road, see ../seams/webApp.
 */
import chalk from 'chalk';

export type WebCaptureDetails = {
  message?: string;
  /** The page as a text tree, there only when asked for. */
  textTree?: string;
  textTreeProblem?: string;
  pageErrors?: string[];
  /** What to mend in the scene, one sentence each. */
  warnings?: string[];
  png?: string;
  /** Why the `--png` picture could not be written. */
  pngError?: string;
};

export function renderWebCaptureDetails({
  message,
  textTree,
  textTreeProblem,
  pageErrors = [],
  warnings = [],
  png,
  pngError,
}: WebCaptureDetails): string[] {
  return [
    ...(message ? [`   ${message}`] : []),
    ...(textTree ? textTree.split('\n').map((line) => `   ${line}`) : []),
    ...(textTreeProblem ? [`${chalk.yellow('◦')}  ${textTreeProblem}`] : []),
    ...pageErrors.map((error) => `${chalk.yellow('◦')}  page error: ${error}`),
    ...warnings.map((warning) => `${chalk.yellow('◦')}  ${warning}`),
    ...(png ? [chalk.dim(`Picture saved to ${png}`)] : []),
    ...(pngError ? [chalk.red(`Picture could not be saved: ${pngError}`)] : []),
  ];
}
