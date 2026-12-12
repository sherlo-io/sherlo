"use strict";

// ---------------------------------------------------------------------------
// Story titles for the Diff Scope module manifest
// ---------------------------------------------------------------------------
//
// The manifest's story set is keyed by SOURCE FILE PATH, and the server narrows
// a build's capture scope by matching that key against the project's configured
// include/exclude lists. The runner on the device narrows by a different string
// entirely: a snapshot's display name, which the runner builds as
// `"<title> - <story name>"` - where <title> is the Storybook TITLE of the
// story's file. Paths and titles are two namespaces, so a server matching paths
// can drop a story the runner would photograph. This module emits the title.
//
// READ THIS BEFORE YOU NARROW ANYTHING BY IT. A title is PER FILE and the
// string the runner matches is PER EXPORT, so a title is only the first half of
// every display name a file produces (`"Sanity/Hello - Empty"`, and every other
// export beside it). That is not enough to drop a story and be CERTAIN the
// runner would have dropped it too: the scope is matched with picomatch under
// `contains`, so a pattern matches if it appears ANYWHERE in the display name -
// including inside the story-name half, which a per-file title does not
// constrain at all. A title is therefore NECESSARY and NOT SUFFICIENT for a
// certain drop. What would be sufficient is the per-export display name, which
// is a separate and much larger read (every named export, isExportStory
// honouring includeStories/excludeStories, storyName and name annotations) and
// is deliberately not attempted here. Build the certain-drop rung on THAT, not
// on this map (architect ruling, 2026-09-21).
//
// Storybook titles a story file in exactly one of two ways (see
// @storybook/react-native's prepareStories -> userOrAutoTitleFromSpecifier):
//
//   1. the file's default export DECLARES `title` -> that string, with the
//      loader entry's titlePrefix joined in front;
//   2. it declares none -> the title is DERIVED from the file's path relative
//      to the loader entry's directory (deriveAutoTitle below is a port of
//      Storybook's own arithmetic, down to its file-name quirks).
//
// THE LOADER ENTRY GATES BOTH BRANCHES, which is easy to get wrong: Storybook
// prefixes a DECLARED title with the entry's titlePrefix exactly as it prefixes
// a derived one, so a project with a non-empty titlePrefix has no certain title
// in either branch until that entry has been read. There is no "declared titles
// need no loader" shortcut.
//
// CERTAINTY IS THE WHOLE POINT. A title that is computed, imported or spread
// into the default export cannot be read without evaluating the file, and a
// Metro serializer must never evaluate anything. Every function here answers
// "I do not know" rather than guessing, and the manifest then omits that
// story's title: the server reads an absent title as "I cannot rule this story
// out", which costs a full capture and is safe. A GUESSED title would be the
// very defect this exists to remove - the fixture app's `Sanity/Hello` declares
// its title while its path derives `components/Sanity/Hello`, so the two forms
// genuinely differ and neither substitutes for the other.

var fs = require("fs");
var path = require("path");

var getBabelParser = require("./babelParser");

function parseSource(source) {
  try {
    return getBabelParser().parse(source, {
      sourceType: "unambiguous",
      errorRecovery: true,
      plugins: ["typescript", "jsx"],
    });
  } catch (_) {
    return null;
  }
}

function readFileOrNull(absPath) {
  try {
    return fs.readFileSync(absPath, "utf8");
  } catch (_) {
    return null;
  }
}

// Strip TypeScript-only expression wrappers so we can see the ObjectExpression
// underneath `x satisfies T`, `x as T`, `<T>x`, `x!`, and `(x)`. Same set
// mockScan.js unwraps.
function unwrapExpression(node) {
  while (
    node &&
    (node.type === "TSAsExpression" ||
      node.type === "TSSatisfiesExpression" ||
      node.type === "TSNonNullExpression" ||
      node.type === "TSTypeAssertion" ||
      node.type === "ParenthesizedExpression")
  ) {
    node = node.expression;
  }
  return node;
}

// The value of an object property whose key is written plainly as `name`.
// Computed and numeric keys are invisible here on purpose: we only read what a
// human wrote literally.
function propertyValue(objectExpression, name) {
  var props = objectExpression.properties || [];
  for (var i = 0; i < props.length; i++) {
    var prop = props[i];
    if (prop.type !== "ObjectProperty" || prop.computed || !prop.key) continue;
    var key =
      prop.key.type === "Identifier"
        ? prop.key.name
        : prop.key.type === "StringLiteral"
          ? prop.key.value
          : null;
    if (key === name) return unwrapExpression(prop.value);
  }
  return null;
}

function hasSpread(objectExpression) {
  var props = objectExpression.properties || [];
  for (var i = 0; i < props.length; i++) {
    if (props[i].type === "SpreadElement") return true;
  }
  return false;
}

// The string a node evaluates to, when that needs no evaluation at all: a plain
// string literal, or a template literal with no `${}` in it. Anything else
// returns null, which every caller treats as "not knowable".
function staticString(node) {
  if (!node) return null;
  if (node.type === "StringLiteral") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return null;
}

// ---------------------------------------------------------------------------
// The loader entries of a generated storybook.requires file
// ---------------------------------------------------------------------------

/**
 * The object literal `require.context(...)` was called inside, or null when the
 * node is not such a call. Recognises `require.context('../src', true, /re/)`
 * only - the exact shape @storybook/react-native's generator writes.
 */
function requireContextDirectoryArgument(node) {
  if (!node || node.type !== "CallExpression") return null;
  var callee = node.callee;
  if (
    !callee ||
    callee.type !== "MemberExpression" ||
    callee.computed ||
    callee.object.type !== "Identifier" ||
    callee.object.name !== "require" ||
    callee.property.type !== "Identifier" ||
    callee.property.name !== "context"
  ) {
    return null;
  }
  return staticString(unwrapExpression(node.arguments[0]));
}

/**
 * Every story loader entry declared in a generated storybook.requires file.
 *
 * The generator writes one object per `stories` glob in `.rnstorybook/main.ts`,
 * each carrying the two fields Storybook titles with (`titlePrefix`,
 * `directory`) beside the `req: require.context(...)` that gathers the files.
 * We find the entries by that `req` call rather than by the array's name, so a
 * renamed or hand-edited file still reads.
 *
 * An entry whose three fields are not all plain literals is DROPPED rather than
 * half-read: a story whose loader entry is missing gets no title at all.
 *
 * @param {string} requiresAbsPath absolute path of storybook.requires.{ts,js}
 * @returns {{ contextDirAbsPath: string, directory: string, titlePrefix: string }[]}
 */
function readStoryLoaderEntries(requiresAbsPath) {
  var source = readFileOrNull(requiresAbsPath);
  if (source === null) return [];
  var ast = parseSource(source);
  if (!ast) return [];

  var entries = [];
  var requiresDir = path.dirname(requiresAbsPath);

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) walk(node[i]);
      return;
    }
    if (typeof node.type !== "string") return;

    if (node.type === "ObjectExpression") {
      var contextDirArgument = requireContextDirectoryArgument(propertyValue(node, "req"));
      if (contextDirArgument !== null) {
        var directory = staticString(propertyValue(node, "directory"));
        var titlePrefix = staticString(propertyValue(node, "titlePrefix"));
        if (directory !== null && titlePrefix !== null) {
          entries.push({
            contextDirAbsPath: path.resolve(requiresDir, contextDirArgument),
            directory: directory,
            titlePrefix: titlePrefix,
          });
        }
      }
    }

    for (var key in node) {
      if (key === "loc" || key === "start" || key === "end" || key === "range") continue;
      if (key === "leadingComments" || key === "trailingComments" || key === "innerComments") {
        continue;
      }
      walk(node[key]);
    }
  }

  walk(ast.program || ast);
  return entries;
}

// ---------------------------------------------------------------------------
// The title a story file declares, if it declares one knowably
// ---------------------------------------------------------------------------

function defaultExportedExpression(program) {
  var body = program.body || [];
  for (var i = 0; i < body.length; i++) {
    if (body[i].type === "ExportDefaultDeclaration") return unwrapExpression(body[i].declaration);
  }
  return null;
}

/** The object literal a top-level `const <name> = { ... }` binds, or null. */
function topLevelObjectBinding(program, name) {
  var body = program.body || [];
  for (var i = 0; i < body.length; i++) {
    var statement = body[i];
    if (statement.type !== "VariableDeclaration") continue;
    for (var d = 0; d < statement.declarations.length; d++) {
      var declarator = statement.declarations[d];
      if (declarator.id.type !== "Identifier" || declarator.id.name !== name) continue;
      var init = unwrapExpression(declarator.init);
      return init && init.type === "ObjectExpression" ? init : null;
    }
  }
  return null;
}

/**
 * What the story file's own default export says about its title.
 *
 * Returns one of three answers, and the caller must honour all three:
 *   { isKnown: false }                     - not readable without evaluating the
 *                                            file (computed/imported/spread
 *                                            title, an unresolvable default
 *                                            export, or no default export at all)
 *   { isKnown: true, declaredTitle: null } - the file certainly declares NO
 *                                            title, so Storybook derives one
 *                                            from its path
 *   { isKnown: true, declaredTitle: 'X' }  - the file declares exactly this
 *
 * Handles the two ordinary CSF forms: a default-exported object literal, and
 * the `const meta = {...}; export default meta;` form. A spread inside the meta
 * object is "not readable" whether or not a `title` is written beside it - the
 * spread could carry one, or override the one that is written.
 *
 * @param {string} source the story file's own source text
 */
function readDeclaredTitle(source) {
  var ast = parseSource(source);
  if (!ast) return { isKnown: false };
  var program = ast.program || ast;

  var meta = defaultExportedExpression(program);
  if (meta && meta.type === "Identifier") meta = topLevelObjectBinding(program, meta.name);
  if (!meta || meta.type !== "ObjectExpression") return { isKnown: false };
  if (hasSpread(meta)) return { isKnown: false };

  var title = propertyValue(meta, "title");
  if (title === null) return { isKnown: true, declaredTitle: null };

  var declaredTitle = staticString(title);
  if (declaredTitle === null) return { isKnown: false };
  return { isKnown: true, declaredTitle: declaredTitle };
}

// ---------------------------------------------------------------------------
// Storybook's own title arithmetic, ported
// ---------------------------------------------------------------------------

/** Storybook's pathJoin: split every input on "/", drop the empty pieces. */
function joinPathSegments(parts) {
  var segments = [];
  for (var i = 0; i < parts.length; i++) {
    var pieces = String(parts[i]).split("/");
    for (var p = 0; p < pieces.length; p++) {
      if (pieces[p]) segments.push(pieces[p]);
    }
  }
  return segments;
}

/**
 * Storybook's `sanitize`: turn the last path segment (a file name) into a title
 * segment, dropping it entirely when it carries no meaning. Ported branch for
 * branch from autoTitle.ts so the three quirks below stay exact.
 */
function stripStoryFileName(segments) {
  if (segments.length === 0) return segments;

  var fileName = segments[segments.length - 1];
  var withoutExtension = fileName.replace(/(?:[.](?:story|stories))?([.][^.]+)$/i, "");
  if (segments.length === 1) return [withoutExtension];

  // "Button/Button.stories.tsx" titles as "Button" - the repeated folder name
  // is not said twice.
  var parentFolder = segments[segments.length - 2];
  if (withoutExtension.toLowerCase() === parentFolder.toLowerCase()) {
    return segments.slice(0, -2).concat(withoutExtension);
  }
  // "Button/stories.tsx" and "Button/index.tsx" title as "Button" - the file
  // name says nothing the folder has not already said.
  if (/^(story|stories)([.][^.]+)$/i.test(fileName) || /^index$/i.test(withoutExtension)) {
    return segments.slice(0, -1);
  }
  return segments.slice(0, -1).concat(withoutExtension);
}

/**
 * The title Storybook derives for a story file that declares none: its path
 * relative to the loader entry's context directory, with the entry's
 * titlePrefix in front and the file name stripped by the rules above.
 *
 * @param {{ contextDirAbsPath: string, directory: string, titlePrefix: string }} loaderEntry
 * @param {string} contextKey the story's require.context key ("./a/B.stories.tsx")
 */
function deriveAutoTitle(loaderEntry, contextKey) {
  // Storybook strips the entry's `directory` out of the key before joining.
  // For the shape the generator writes the key is already relative to that
  // directory, so this is usually a no-op - it is reproduced anyway because it
  // is not a no-op for a directory of "./", which loses the key's leading dot.
  var suffix = contextKey.replace(loaderEntry.directory, "");
  return stripStoryFileName(joinPathSegments([loaderEntry.titlePrefix, suffix])).join("/");
}

// ---------------------------------------------------------------------------
// The one question this module answers
// ---------------------------------------------------------------------------

/**
 * The loader entry that gathered a story, found by the directory its
 * require.context reads - the one thing Metro's graph and the generated file
 * both name. Null when no entry claims that directory.
 *
 * Two `stories` globs over the SAME directory (e.g. one for `*.stories.tsx` and
 * one for `*.mdx`) produce two entries this cannot tell apart: Storybook picks
 * between them with each entry's file-name matcher, which Metro's graph does not
 * carry. When such entries agree on the fields a title is built from, either one
 * gives the same answer and that answer is certain; when they disagree, any
 * choice is a guess, so this returns null and the stories go untitled.
 *
 * @param {{ contextDirAbsPath: string, directory: string, titlePrefix: string }[]} loaderEntries
 * @param {string|null} contextDirAbsPath
 */
function findLoaderEntry(loaderEntries, contextDirAbsPath) {
  if (!contextDirAbsPath) return null;
  var claiming = loaderEntries.filter(function (entry) {
    return entry.contextDirAbsPath === contextDirAbsPath;
  });
  if (claiming.length === 0) return null;
  for (var i = 1; i < claiming.length; i++) {
    if (
      claiming[i].directory !== claiming[0].directory ||
      claiming[i].titlePrefix !== claiming[0].titlePrefix
    ) {
      return null;
    }
  }
  return claiming[0];
}

/**
 * The title the runner will see for every story in `storyAbsPath`, or null when
 * it cannot be known without evaluating the file.
 *
 * Null is a real answer, not a failure: the manifest omits the story's title and
 * the server falls back to capturing it.
 *
 * @param {string} storyAbsPath absolute path of the story file
 * @param {{ contextDirAbsPath: string, directory: string, titlePrefix: string }} loaderEntry
 *        the loader entry that gathered this story (readStoryLoaderEntries)
 * @returns {string|null}
 */
function readStoryTitle(storyAbsPath, loaderEntry) {
  var source = readFileOrNull(storyAbsPath);
  if (source === null) return null;

  var declared = readDeclaredTitle(source);
  if (!declared.isKnown) return null;

  var title;
  if (declared.declaredTitle === null) {
    var contextKey =
      "./" + path.relative(loaderEntry.contextDirAbsPath, storyAbsPath).split(path.sep).join("/");
    title = deriveAutoTitle(loaderEntry, contextKey);
  } else if (loaderEntry.titlePrefix) {
    title = joinPathSegments([loaderEntry.titlePrefix, declared.declaredTitle]).join("/");
  } else {
    title = declared.declaredTitle;
  }

  // @storybook/react-native's makeTitle strips one "./" from whatever the title
  // arithmetic produced; a derived title keeps the key's leading dot as a
  // segment until this point.
  return title.replace("./", "");
}

// ---------------------------------------------------------------------------
// How many stories a file holds
// ---------------------------------------------------------------------------
//
// @storybook/react-native's prepareStories makes one story of every key of the
// module's exports that (a) is not "default", (b) passes isExportStory - not
// "__esModule", in includeStories when set, not in excludeStories when set - and
// (c) is truthy. Nothing else: "__namedExportsOrder" is NOT excluded and counts
// when it is truthy. Same rule as the title: a count that needs evaluation is
// null ("I do not know"), never a guess.

function metaObjectOf(program) {
  var meta = defaultExportedExpression(program);
  if (meta && meta.type === "Identifier") meta = topLevelObjectBinding(program, meta.name);
  return meta && meta.type === "ObjectExpression" && !hasSpread(meta) ? meta : null;
}

/** Array of string literals / regex literal -> matcher, undefined if absent, null if unreadable. */
function readStoryFilter(meta, name) {
  var node = propertyValue(meta, name);
  if (node === null) return undefined;
  if (node.type === "RegExpLiteral") {
    try {
      var re = new RegExp(node.pattern, node.flags);
      return function (key) {
        return !!key.match(re);
      };
    } catch (_) {
      return null;
    }
  }
  if (node.type === "ArrayExpression") {
    var names = [];
    for (var i = 0; i < node.elements.length; i++) {
      var text = staticString(unwrapExpression(node.elements[i]));
      if (text === null) return null;
      names.push(text);
    }
    return function (key) {
      return names.indexOf(key) !== -1;
    };
  }
  return null;
}

function isFalsyLiteral(node) {
  node = unwrapExpression(node);
  if (!node) return false;
  if (node.type === "NullLiteral" || (node.type === "Identifier" && node.name === "undefined")) {
    return true;
  }
  if (node.type === "BooleanLiteral") return node.value === false;
  if (node.type === "NumericLiteral") return node.value === 0;
  if (node.type === "StringLiteral") return node.value === "";
  return false;
}

/**
 * The truthy named value exports of a module, or null when the export list
 * cannot be read without evaluating (export *, re-exports, destructuring).
 */
function namedValueExports(program) {
  var names = [];
  var body = program.body || [];
  for (var i = 0; i < body.length; i++) {
    var node = body[i];
    if (node.type === "ExportAllDeclaration") return node.exportKind === "type" ? names : null;
    if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") continue;
    if (node.source) return null;
    var declaration = node.declaration;
    if (declaration) {
      if (declaration.type === "VariableDeclaration") {
        for (var d = 0; d < declaration.declarations.length; d++) {
          var declarator = declaration.declarations[d];
          if (declarator.id.type !== "Identifier") return null;
          if (!isFalsyLiteral(declarator.init)) names.push(declarator.id.name);
        }
      } else if (
        declaration.type === "FunctionDeclaration" ||
        declaration.type === "ClassDeclaration" ||
        declaration.type === "TSEnumDeclaration"
      ) {
        names.push(declaration.id.name);
      }
      continue;
    }
    for (var s = 0; s < node.specifiers.length; s++) {
      var specifier = node.specifiers[s];
      if (specifier.exportKind === "type") continue;
      if (specifier.type !== "ExportSpecifier") return null;
      // The local binding's value is not read, so truthiness is assumed.
      names.push(
        specifier.exported.type === "Identifier"
          ? specifier.exported.name
          : specifier.exported.value,
      );
    }
  }
  return names;
}

/**
 * How many stories Storybook makes of this file, or null when not knowable.
 * @param {string} source the story file's own source text
 */
function readStoryCount(source) {
  var ast = parseSource(source);
  if (!ast) return null;
  var program = ast.program || ast;

  var names = namedValueExports(program);
  if (names === null) return null;
  // No default export: prepareStories skips the whole file.
  var hasDefault =
    names.indexOf("default") !== -1 ||
    (program.body || []).some(function (n) {
      return n.type === "ExportDefaultDeclaration";
    });
  if (!hasDefault) return 0;

  var meta = metaObjectOf(program);
  if (!meta) return null;
  var include = readStoryFilter(meta, "includeStories");
  var exclude = readStoryFilter(meta, "excludeStories");
  if (include === null || exclude === null) return null;

  var seen = {};
  var count = 0;
  names.forEach(function (key) {
    if (key === "default" || key === "__esModule" || seen[key]) return;
    seen[key] = true;
    if (include && !include(key)) return;
    if (exclude && exclude(key)) return;
    count++;
  });
  return count;
}

// ---------------------------------------------------------------------------
// Which title each story file has, by the import path the app knows it by
// ---------------------------------------------------------------------------
//
// A story file that throws as the app loads it leaves the app knowing nothing of its stories, its
// title included. The bundle carries this record so the app can still tell which story ids such a
// file would have held.

var STORY_FILE_NAME = /\.(stories|story)\.[cm]?[jt]sx?$/;

function storyFilesUnder(folder) {
  var found = [];
  var children;
  try {
    // Sorted, so the order never depends on the file system.
    children = fs.readdirSync(folder, { withFileTypes: true }).sort(function (a, b) {
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  } catch (_) {
    // A folder the loader names but the disk does not have holds no story files.
    return found;
  }
  children.forEach(function (child) {
    var childPath = path.join(folder, child.name);
    if (child.isDirectory()) {
      if (child.name !== "node_modules") found = found.concat(storyFilesUnder(childPath));
    } else if (STORY_FILE_NAME.test(child.name)) {
      found.push(childPath);
    }
  });
  return found;
}

/**
 * The title of every story file a generated storybook.requires file gathers, by the import path
 * the app names the file with ("./src/Button.stories.tsx": the loader entry's directory and the
 * file's key in it without its leading "./"). A file whose title cannot be read without evaluating
 * it is absent.
 *
 * @param {string} requiresAbsPath absolute path of storybook.requires.{ts,js}
 * @returns {Record<string, string>}
 */
function readTitlesByImportPath(requiresAbsPath) {
  var titles = {};
  forEachStoryFile(requiresAbsPath, function (loaderEntry, storyAbsPath) {
    var title = readStoryTitle(storyAbsPath, loaderEntry);
    if (!title) return;
    var key = path.relative(loaderEntry.contextDirAbsPath, storyAbsPath).split(path.sep).join("/");
    titles[loaderEntry.directory + "/" + key] = title;
  });
  return titles;
}

/**
 * Every story file a generated storybook.requires file gathers, with the loader entry that gathers
 * it: the one walk behind the titles record and the list of files.
 */
function forEachStoryFile(requiresAbsPath, visit) {
  readStoryLoaderEntries(requiresAbsPath).forEach(function (loaderEntry) {
    storyFilesUnder(loaderEntry.contextDirAbsPath).forEach(function (storyAbsPath) {
      visit(loaderEntry, storyAbsPath);
    });
  });
}

/**
 * The absolute path of every story file the bundle's Storybook loads, whether or not its title can
 * be read: an edit to any of them changes what the app shows.
 *
 * @param {string} requiresAbsPath absolute path of storybook.requires.{ts,js}
 * @returns {string[]}
 */
function readStoryFilePaths(requiresAbsPath) {
  var files = [];
  forEachStoryFile(requiresAbsPath, function (_, storyAbsPath) {
    files.push(storyAbsPath);
  });
  return files;
}

module.exports = {
  readTitlesByImportPath: readTitlesByImportPath,
  readStoryFilePaths: readStoryFilePaths,
  readStoryCount: readStoryCount,
  readStoryLoaderEntries: readStoryLoaderEntries,
  findLoaderEntry: findLoaderEntry,
  readDeclaredTitle: readDeclaredTitle,
  deriveAutoTitle: deriveAutoTitle,
  readStoryTitle: readStoryTitle,
};
