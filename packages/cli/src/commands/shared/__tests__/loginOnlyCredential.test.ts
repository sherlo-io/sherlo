/**
 * Every command any message of the tool names is written the way a person types it:
 * `npx sherlo <command>`.
 */
import fs from "fs";
import path from "path";
import { parse } from "@babel/parser";
import { traverseFast } from "@babel/types";
import type * as babel from "@babel/types";
import { describe, expect, it } from "vitest";

describe("the commands named in messages", () => {
  it("every command the tool names in its messages is written as npx sherlo", () => {
    // Every string the shipped source holds - refusals, hints, next steps, help - read off the
    // syntax tree, so a comment naming `sherlo login` is not a message and is not read.
    const unprefixedMentions = shippedSourceFiles()
      .filter((file) => !isSourceForAnotherTool(file))
      .flatMap((file) =>
        stringsIn(file)
          .filter(({ text }) => namesACommandWithoutNpx(text))
          .map(({ line, text }) => `${path.relative(CLI_SRC, file)}:${line}: ${text}`),
      );

    expect(unprefixedMentions).toEqual([]);

    // A command named through its constant - `${TEST_COMMAND}` - is a mention too, and the text
    // in front of it must be the `npx sherlo ` a person types.
    const unprefixedSubstitutions = shippedSourceFiles().flatMap((file) =>
      commandSubstitutionsWithoutNpx(file).map(
        ({ line, text }) => `${path.relative(CLI_SRC, file)}:${line}: ${text}`,
      ),
    );

    expect(unprefixedSubstitutions).toEqual([]);
  });
});

/* ========================================================================== */
/* The sweep                                                                  */
/* ========================================================================== */

const CLI_SRC = path.resolve(__dirname, "../../..");

/**
 * Templates that name a command without `npx` on purpose, each one named by its file and its
 * source text. Never a pattern: a real message cannot slip through by matching one.
 */
const UNPREFIXED_ON_PURPOSE: Array<{ file: string; text: string; reason: string }> = [
  {
    file: "commands/test/appBuild/easRun.ts",
    text: "`sherlo ${EAS_BUILD_ON_COMPLETE_COMMAND}`",
    reason:
      'The VALUE of the package.json script the refusal shows ("eas-build-on-complete": "sherlo eas-build-on-complete"). A package.json script runs with node_modules/.bin on its path, so it needs no npx; it is not a command a person types.',
  },
  {
    file: "commands/test/appBuild/easRun.ts",
    text: '`"${script}": "${EAS_HOOK_COMMAND}"`',
    reason:
      "The same package.json script line, shown whole in the refusal: EAS_HOOK_COMMAND is the script value above, not a command a person types.",
  },
  {
    file: "commands/test/appBuild/easRun.ts",
    text: '`Expo\'s build runs "${EAS_HOOK_COMMAND}" when it finishes, and finds "${SHERLO_PACKAGE}" only in the app\'s node_modules. Add it:\\n`',
    reason:
      "Names the package.json script value the Expo build runs on its own machine, where node_modules/.bin is on the path: it is not a command a person types.",
  },
];

/**
 * Files whose strings are source code for another tool, not messages a person reads: no string in
 * them names a command to type.
 */
const SOURCE_FOR_ANOTHER_TOOL: Array<{ file: string; reason: string }> = [
  {
    file: "seams/gradleInitScript.ts",
    reason:
      "The Gradle init script the Android build runs, held as one string; its comments say 'Written by sherlo', which names no command.",
  },
];

/** Is this file one whose strings are another tool's source? */
function isSourceForAnotherTool(file: string): boolean {
  const relativeFile = path.relative(CLI_SRC, file);

  return SOURCE_FOR_ANOTHER_TOOL.some((exception) => exception.file === relativeFile);
}

/** Is this template, in this file, one of the named exceptions? */
function isUnprefixedOnPurpose(file: string, templateText: string): boolean {
  const relativeFile = path.relative(CLI_SRC, file);

  return UNPREFIXED_ON_PURPOSE.some(
    (exception) => exception.file === relativeFile && exception.text === templateText,
  );
}

/** Every `.ts` file the tool ships: everything under src but the tests. */
function shippedSourceFiles(folder = CLI_SRC): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : shippedSourceFiles(entryPath);

    return entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") ? [entryPath] : [];
  });
}

/**
 * Every piece of string text in a file, with its line: plain strings, and each literal part of a
 * template between its substitutions. Import paths are not text a person reads, and are left out.
 */
function stringsIn(file: string): Array<{ line: number; text: string }> {
  const pieces: Array<{ line: number; text: string }> = [];
  const sourceText = fs.readFileSync(file, "utf8");
  const textOf = (node: babel.Node) => sourceText.slice(node.start ?? 0, node.end ?? 0);

  const keep = (node: babel.Node, text: string) => {
    pieces.push({ line: node.loc?.start.line ?? 0, text });
  };

  traverseFast(parseTypeScript(file).program, (node) => {
    if (isImportOrReExport(node)) return traverseFast.skip;

    if (node.type === "StringLiteral" || node.type === "DirectiveLiteral") keep(node, node.value);

    if (node.type === "TemplateLiteral" && !isUnprefixedOnPurpose(file, textOf(node))) {
      for (const piece of node.quasis) keep(piece, piece.value.cooked ?? piece.value.raw);
    }
  });

  return pieces;
}

/** A file's syntax tree, read the way the compiler reads a `.ts` file. */
function parseTypeScript(file: string): babel.File {
  return parse(fs.readFileSync(file, "utf8"), { sourceType: "module", plugins: ["typescript"] });
}

/** `import ... from`, `export ... from` and `export { ... }`: module plumbing, not text. */
function isImportOrReExport(node: babel.Node): boolean {
  return (
    node.type === "ImportDeclaration" ||
    node.type === "ExportAllDeclaration" ||
    (node.type === "ExportNamedDeclaration" && !node.declaration)
  );
}

/**
 * Does this text name a command as `sherlo <command>` - or end on `sherlo ` with the command
 * filled in after it - without the `npx ` a person types in front?
 */
function namesACommandWithoutNpx(text: string): boolean {
  const commandMentions = text.matchAll(/\bsherlo (?=[a-z]|$)/g);

  for (const mention of commandMentions) {
    const before = text.slice(0, mention.index);
    if (!before.endsWith("npx ")) return true;
  }

  return false;
}

/**
 * Every `${...COMMAND}` substitution in a file's templates that the text in front of it does not
 * end on `npx sherlo `, with its line.
 *
 * Not a mention, and not read: `FULL_INIT_COMMAND`, which is a whole command line already;
 * a `...SUBCOMMAND`, which follows its command; and a template that is only commands joined by
 * spaces, with at most one `<arg>` or `[arg]` - a commander registration (`${VIEW_COMMAND} [build]`)
 * or a command's name put together (`${PROJECT_COMMAND} ${PROJECT_CREATE_SUBCOMMAND}`).
 */
function commandSubstitutionsWithoutNpx(file: string): Array<{ line: number; text: string }> {
  const sourceText = fs.readFileSync(file, "utf8");
  const textOf = (node: babel.Node) => sourceText.slice(node.start ?? 0, node.end ?? 0);
  const offenders: Array<{ line: number; text: string }> = [];

  traverseFast(parseTypeScript(file).program, (node) => {
    if (node.type !== "TemplateLiteral" || node.expressions.length === 0) return;
    if (isOnlyACommandName(node)) return;
    if (isUnprefixedOnPurpose(file, textOf(node))) return;

    node.expressions.forEach((expression, index) => {
      const textInFront = node.quasis[index].value.cooked ?? "";
      const constantName = textOf(expression).split(".").pop() ?? "";
      const namesACommand =
        constantName.endsWith("COMMAND") &&
        !constantName.endsWith("SUBCOMMAND") &&
        constantName !== "FULL_INIT_COMMAND";

      if (namesACommand && !textInFront.endsWith("npx sherlo ")) {
        offenders.push({ line: expression.loc?.start.line ?? 0, text: textOf(node) });
      }
    });
  });

  return offenders;
}

/** Is a template's own text only spaces, and at most one `<arg>` or `[arg]` placeholder? */
function isOnlyACommandName(template: babel.TemplateLiteral): boolean {
  const literalText = template.quasis
    .map((piece) => piece.value.cooked ?? "")
    .join("")
    .trim();

  return /^(<[^<>]*>|\[[^[\]]*\])?$/.test(literalText);
}
