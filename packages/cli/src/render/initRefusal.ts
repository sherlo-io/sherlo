/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS: the one red line saying what is wrong, then everything
 * needed to fix it, in the output itself.
 *
 * EVERY FIX IS COMPLETE ON THE SCREEN: agents often do not open a link, so a
 * refusal never leans on the docs. It names the exact command, the exact file and the exact lines,
 * and ends on the command that carries on. When a fix is a real choice - an upgrade that changes the
 * whole app, which account to use - the options are lettered and the recommended one comes first.
 *
 * AS SHORT AS STILL WORKS: every line is a command, a file, or the one fact needed to act. A reason,
 * a reassurance or a second way of saying it is cut.
 *
 * Pure, like everything under ./: state in, the `message` and `below` that `throwError` prints -
 * but for the setup command each refusal ends on, which repeats the flags typed on this run's
 * command line (../commands/init/typedInitCommand), so a rerun asks for what this run asked for.
 */
import chalk from "chalk";
import typedInitCommand from "../commands/init/typedInitCommand";

export type InitRefusal = { message: string; below: string };

/** A command, indented and in the command colour; code to add goes through `renderCode`. */
export const commandLine = (line: string): string => chalk.cyan(`  ${line}`);

/** Plain words: `throwError` prints only the first line red, and these reset any colour above. */
export const plainWords = (line: string): string => chalk.reset(line);

/**
 * The name of one way out when a refusal offers two: bold and alone on its line, a blank line
 * between the two, so the eye finds a) and b) before reading either - as the next steps do.
 */
export const choiceName = (name: string): string => chalk.bold(name);

/**
 * The closing lines of a refusal whose fix is words, not commands: what to run once it is fixed.
 * They say the rerun picks up where it stopped, so nobody undoes the steps already done first.
 */
export function rerunLines(backTo?: string): string[] {
  return [
    "",
    ...commandsThenSetupLines(
      "Then run setup again. It picks up where it stopped:",
      backTo ? [`cd ${backTo}`] : [],
    ),
  ];
}

/** Plain words, then each command, then the setup command that carries on: the shape of nearly every fix. */
export function commandsThenSetupLines(intro: string, commands: string[] = []): string[] {
  return [
    plainWords(intro),
    ...commands.map((command) => commandLine(command)),
    commandLine(typedInitCommand()),
  ];
}

export function makeRefusal(message: string, below: string[]): InitRefusal {
  return { message, below: ["", ...below].join("\n") };
}

/** Where setup runs, for every refusal that is about the folder. */
export function goToFolderLines(folderWords: string, folder: string): string[] {
  return commandsThenSetupLines(`Go to ${folderWords} and run setup again:`, [`cd ${folder}`]);
}
