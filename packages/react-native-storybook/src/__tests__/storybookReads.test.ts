/**
 * Reads of Storybook's own fields (../storybook/storybookReads): it is the one guarded file that
 * may read a field of Storybook's starting with an underscore.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { parse } from "@babel/parser";
import { traverseFast } from "@babel/types";
import { describe, expect, it } from "vitest";

// src: this file is at src/__tests__/.
const SDK_SOURCE_DIR = path.resolve(__dirname, "..");
const GUARDED_FILE = path.join(SDK_SOURCE_DIR, "storybook", "storybookReads.ts");

/**
 * A field of Storybook's own that is not on its public face: one underscore and a name (`_preview`,
 * `_storyIndex`, `_channel`), or one of the globals Storybook sets (`__STORYBOOK_ADDONS_CHANNEL__`).
 * Sherlo's own fields (`__sherloOriginalGetStorybookUI`, `__SHERLO_CORE__`) are not Storybook's.
 */
const STORYBOOKS_OWN_FIELD = /^_[A-Za-z]|^__STORYBOOK/;

describe("reads of Storybook's own fields", () => {
  it("outside the one guarded file no module of the SDK reads a field of Storybook's that starts with an underscore", () => {
    const readsByFile = sdkSourceFiles().map((file) => ({
      file: path.relative(SDK_SOURCE_DIR, file),
      reads: storybookFieldsReadIn(file),
    }));

    const readsOutsideTheGuardedFile = readsByFile
      .filter(({ file }) => file !== path.relative(SDK_SOURCE_DIR, GUARDED_FILE))
      .flatMap(({ file, reads }) => reads.map((field) => `${file} reads ${field}`));
    expect(readsOutsideTheGuardedFile).toEqual([]);

    // The guarded file does read them, so the scan finds a read when there is one.
    expect(storybookFieldsReadIn(GUARDED_FILE)).toEqual(
      expect.arrayContaining(["_channel", "_preview", "__STORYBOOK_ADDONS_CHANNEL__"]),
    );
  });
});

/* ========================================================================== */

/** Every TypeScript file of the SDK's own source, its tests and their stubs left out. */
function sdkSourceFiles(): string[] {
  const filesUnder = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "__tests__" ? [] : filesUnder(entryPath);
      return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [entryPath] : [];
    });
  return filesUnder(SDK_SOURCE_DIR);
}

/**
 * The fields of Storybook's own that `file` reads: every `a._field`, `a['_field']` and
 * `{ _field } = a`.
 */
function storybookFieldsReadIn(file: string): string[] {
  const { program } = parse(fs.readFileSync(file, "utf8"), {
    sourceType: "module",
    plugins: file.endsWith(".tsx") ? ["typescript", "jsx"] : ["typescript"],
  });
  const fields: string[] = [];
  const keepIfStorybooks = (field: string) => {
    if (STORYBOOKS_OWN_FIELD.test(field)) fields.push(field);
  };

  traverseFast(program, (node) => {
    if (node.type === "MemberExpression" || node.type === "OptionalMemberExpression") {
      if (!node.computed && node.property.type === "Identifier") {
        keepIfStorybooks(node.property.name);
      }
      if (node.computed && node.property.type === "StringLiteral") {
        keepIfStorybooks(node.property.value);
      }
    }
    if (node.type === "ObjectPattern") {
      for (const property of node.properties) {
        if (property.type === "ObjectProperty" && property.key.type === "Identifier") {
          keepIfStorybooks(property.key.name);
        }
      }
    }
  });
  return [...new Set(fields)];
}
