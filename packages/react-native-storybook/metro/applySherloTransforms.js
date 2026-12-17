'use strict';

var fs = require('fs');
var path = require('path');
var crypto = require('crypto');

var getBabelParser = require('./babelParser');
var mockShims = require('./mockShims');
var writeMockSpecifierTransformer =
  require('./mockSpecifierTransformer').writeMockSpecifierTransformer;
var sherloLine = require('./sherloLine');
var watchBuildErrors = require('./bundleBuildFailure').watchBuildErrors;
var storyTitleReader = require('./storyTitleReader');
var stillReal = require('./stillReal');
var stableStringify = require('./stableStringify');
var readSceneIds = require('./sceneFiles').readSceneIds;
var findSceneFiles = require('./sceneFiles').findSceneFiles;
var pathsOfChange = require('./sceneFiles').pathsOfChange;
var fileWatcherOfMetro = require('./sceneFiles').fileWatcherOfMetro;
var storybookEntryCandidates = require('./detectStorybookSetup').storybookEntryCandidates;
var isPreviewFile = require('./sourceFiles').isPreviewFile;
var isSceneFile = require('./sourceFiles').isSceneFile;
var sceneIdsOfSource = require('./sceneFiles').sceneIdsOfSource;
var bundledScenesModulePath = require('./sceneFiles').bundledScenesModulePath;
var STORYBOOK_REQUIRES_BASENAMES = require('./ensureStorybookRequires').REQUIRES_FILE_BASENAMES;
var resolveConfigDir = require('./ensureStorybookRequires').resolveConfigDir;
var projectRootOf = require('./projectPaths').projectRootOf;
var sherloCacheFolder = require('./projectPaths').sherloCacheFolder;
var handOverFilePath = require('./projectPaths').handOverFilePath;

var moduleMapKeyOf = require('./projectPaths').moduleMapKeyOf;
var importsOf = require('./importsOf').importsOf;
var importKeysOf = require('./importsOf').importKeysOf;
var importEdgesOf = require('./importsOf').importEdgesOf;

// ---------------------------------------------------------------------------
// Module manifest sidecar (SHERLO-1890 Diff Scope - Phase A)
// ---------------------------------------------------------------------------
// Emitted on the test:bundled bundling path only: the CLI sets
// SHERLO_MODULE_MANIFEST to the platform it bundles in the bundler subprocess it spawns (see the
// serializer below), and off that path the env var is unset so not one byte of
// this code runs inside a build.
//
// The manifest answers one empirical question: are per-module content hashes,
// keyed by SOURCE PATH, deterministic across clean rebuilds of unchanged source?
// It records:
//   1. moduleHashes  - source-path -> sha256 of the module's TRANSFORMED output,
//                      without its comments and positions (hashModuleOutput).
//                      Keyed by source path (never Metro's ordinal module id,
//                      which renumbers on any import add/remove/reorder).
//   2. storyClosures - story source-path -> its transitive forward dependency
//                      set (source paths). Stories are the require.context
//                      targets collectStories resolves below. Unioned into
//                      EVERY story's set: the preview module (collectPreviewAbsPaths)
//                      and its own transitive closure - Storybook applies the
//                      preview's annotations/decorators around every story, so no
//                      story's own downward walk ever reaches it (SHERLO-3). The
//                      Storybook entry file (collectEntryAbsPaths) joins the same
//                      way, minus the requires file and the stories it reaches.
//      imports       - source-path -> the files that module imports (importsOf),
//                      so the chain from a changed file to a story can be named.
//   3. storyTitles   - story source-path -> the Storybook TITLE of that story
//                      file. The other two maps are keyed by path and the
//                      runner knows nothing about paths, so without this the
//                      server's include/exclude narrowing and the runner's are
//                      done in two different namespaces. A story whose title
//                      cannot be read without evaluating its source is OMITTED
//                      rather than guessed. NOT SUFFICIENT on its own to drop a
//                      story certainly - the runner matches a PER-EXPORT display
//                      name and this is per file - see the header of
//                      metro/storyTitleReader.js before narrowing by it.
//   4. storyCounts   - story source-path -> how many stories the file holds, by
//                      Storybook's own rule. OMITTED when it cannot be read
//                      without evaluating the file (an `export *`, say).
//   5. header        - toolchain/env fingerprint (metro version, transformer/
//                      babel config digest, env digest) so a build produced by a
//                      different toolchain/env is never mistaken for an unchanged one,
//                      plus `generatedFiles`: the graph files a tool wrote at
//                      bundle time and the inputs it wrote them from.
//
// Bail-open on any unrecognised Metro shape or error - never throw into a user's
// bundle.

/**
 * The parts of a Babel syntax tree that record how the code was written, not what it does:
 * where each node stood, the comments around it, and its raw spelling (quotes, parentheses).
 */
var KEYS_THAT_ARE_NOT_BEHAVIOUR = {
  start: true,
  end: true,
  loc: true,
  range: true,
  extra: true,
  leadingComments: true,
  trailingComments: true,
  innerComments: true,
  comments: true,
};

/**
 * What a module's transformed code does, written without its comments, spacing or line
 * positions: its Babel syntax tree with those parts left out. The test bundle is built
 * unminified, so the code itself keeps the source's comments and the blank lines a stripped
 * type stood on - and a change no screen can show must not count as a change.
 * Code Babel cannot read is returned as it is.
 */
function behaviourOf(code) {
  try {
    var syntaxTree = getBabelParser().parse(code, { sourceType: 'unambiguous' });
    return JSON.stringify(syntaxTree.program, function (key, value) {
      return KEYS_THAT_ARE_NOT_BEHAVIOUR[key] ? undefined : value;
    });
  } catch (_) {
    return code;
  }
}

/**
 * sha256 of what a module's transformed output code does.
 *
 * Metro puts transformed code on module.output[].data.code. We hash the code of
 * every output entry in array order (a module can have >1 output, e.g. js/module
 * + js/script), through behaviourOf, so a comment, a re-indent or a type hint
 * leaves the hash as it was. The code references dependencies through a per-module
 * dependency map by LOCAL index, not by global module id, so this hash is stable
 * across the ordinal-id renumbering that import add/remove/reorder causes elsewhere. Because the
 * code names an import by that local index only, the hash also takes what each import resolves to
 * (importsOf), so an import a bundler rule points at another file moves the hash.
 *
 * @returns {string|null} hex digest, or null if the module has no hashable output.
 */
function hashModuleOutput(module, projectRoot) {
  if (!module || !Array.isArray(module.output)) return null;
  var hash = crypto.createHash('sha256');
  var hashedAnything = false;
  module.output.forEach(function (out) {
    var code = out && out.data && out.data.code;
    if (typeof code === 'string') {
      hash.update(behaviourOf(code));
      hashedAnything = true;
    }
  });
  if (!hashedAnything) return null;
  hash.update('\0imports\0' + JSON.stringify(importsOf(module, projectRoot)));
  return hash.digest('hex');
}

/**
 * Cross-machine determinism guard (SHERLO-1894). Returns true when a module's
 * TRANSFORMED output inlines the absolute project root - the one path fragment that
 * necessarily differs machine-to-machine, so its presence means the module's content
 * hash is NOT portable across machines. Scans the exact same bytes hashModuleOutput
 * hashes (module.output[].data.code), so a leak found here is a leak in the hash.
 * Pure read: never mutates output, never influences the hash.
 *
 * @returns {boolean} true if any output entry's code contains the absolute projectRoot.
 */
function moduleOutputLeaksAbsolutePath(module, projectRoot) {
  if (!module || !Array.isArray(module.output) || !projectRoot) return false;
  for (var i = 0; i < module.output.length; i++) {
    var out = module.output[i];
    var code = out && out.data && out.data.code;
    if (typeof code === 'string' && code.indexOf(projectRoot) !== -1) {
      return true;
    }
  }
  return false;
}

/**
 * The directory a Metro require.context module gathers from, read back out of
 * its own synthetic path.
 *
 * Metro builds that path as `<directory>?ctx=<hash>` and nowhere else records
 * the directory (a dependency's `contextParams` carries the filter and mode, not
 * the directory), so this suffix is the only source for it. A path without the
 * marker is not a Metro context module and yields null, which leaves the stories
 * behind it without titles rather than with invented ones.
 */
function contextDirectoryOf(contextModuleAbsPath) {
  var marker = contextModuleAbsPath.indexOf('?ctx=');
  return marker === -1 ? null : contextModuleAbsPath.slice(0, marker);
}

/**
 * Collects the absolute paths of every story module: the targets of the
 * require.context() edge declared in Storybook's own generated requires file
 * (STORYBOOK_REQUIRES_BASENAMES, matched by basename exactly like
 * describeGeneratedFiles below). require.context is an ordinary Metro feature
 * an app is free to use for its own gathering (icons, fonts, locale files) -
 * a require.context dependency is a synthetic module whose own dependencies
 * are the matched files, and nothing in its shape distinguishes "this is a
 * story list" from "this is an icon folder". Matching only the DECLARING
 * MODULE, not the context's directory or filter regex (an app may legitimately
 * reuse either), is what tells the two apart.
 *
 * Found via the Diff Scope fixture app's StorefrontBadge component, which
 * gathers its own icons with `require.context('./badgeIcons', false, /\.ts$/)`:
 * before this guard, truck.ts and cart.ts were counted as stories neither is,
 * inflating every capture's story count by 2 and giving each icon a
 * storyClosures entry it should never have had.
 *
 * Bail-open: if no such generated file is in the graph (e.g. a machine that
 * never bundled - see describeGeneratedFiles), the result is an empty story
 * list, exactly as for an app with no require.context at all.
 *
 * Each story is returned with the two paths its TITLE is derived from: the
 * require.context directory it was gathered from, and the generated requires
 * file that declared that context (see storyTitleReader.js). Either can be null on
 * an unrecognised shape; a story then simply gets no title.
 *
 * @returns {{ absPath: string, contextDirAbsPath: string|null, requiresAbsPath: string }[]}
 *   one entry per unique story absolute path.
 */
function collectStories(graph) {
  var seen = {};
  var stories = [];
  collectRequiresAbsPaths(graph).forEach(function (requiresAbsPath) {
    importEdgesOf(graph.dependencies.get(requiresAbsPath)).forEach(function (edge) {
      if (!edge.isContext) return;
      var contextDirAbsPath = contextDirectoryOf(edge.absolutePath);
      importEdgesOf(graph.dependencies.get(edge.absolutePath)).forEach(function (storyEdge) {
        if (!seen[storyEdge.absolutePath]) {
          seen[storyEdge.absolutePath] = true;
          stories.push({
            absPath: storyEdge.absolutePath,
            contextDirAbsPath: contextDirAbsPath,
            requiresAbsPath: requiresAbsPath,
          });
        }
      });
    });
  });
  return stories;
}

/**
 * Absolute paths of every scene file in the bundle. A scene file is no require.context target: the
 * generated scene list (sceneFiles.js writeBundledScenesModule) requires it, so collectStories
 * never finds it. Files in node_modules are no scene of the project.
 *
 * @returns {string[]} unique scene file absolute paths.
 */
function collectSceneAbsPaths(graph, projectRoot) {
  var sceneAbsPaths = [];
  graph.dependencies.forEach(function (_module, absPath) {
    var rel = moduleMapKeyOf(absPath, projectRoot);
    if (rel && isSceneFile(absPath) && rel.indexOf('node_modules/') === -1) {
      sceneAbsPaths.push(absPath);
    }
  });
  return sceneAbsPaths;
}

/**
 * Absolute paths of every preview module: an ORDINARY (non-require.context)
 * dependency of the generated requires file whose basename matches the
 * preview convention (`require('./preview')` in storybook.requires.ts).
 *
 * The requires file sits ABOVE every story - Storybook applies its
 * `annotations` (which include the preview module) around every story it
 * renders, so no story ever imports preview.ts itself and a downward walk
 * from a story can never reach it (SHERLO-3: "a global decorator captures
 * every story"). This is the other direction: walking OUT of the requires
 * file along its ordinary edges to find the preview module that wraps
 * everything.
 *
 * @returns {string[]} unique preview absolute paths.
 */
function collectPreviewAbsPaths(graph) {
  var seen = {};
  var previews = [];
  collectRequiresAbsPaths(graph).forEach(function (requiresAbsPath) {
    importEdgesOf(graph.dependencies.get(requiresAbsPath)).forEach(function (edge) {
      var depAbs = edge.absolutePath;
      if (seen[depAbs]) return;
      if (edge.isContext) return; // require.context edge -> stories, not the preview
      if (!isPreviewFile(depAbs)) return;
      seen[depAbs] = true;
      previews.push(depAbs);
    });
  });
  return previews;
}

/**
 * Absolute paths of the Storybook entry file: the module the setup check calls the entry
 * (storybookEntryCandidates, in the folder of the generated requires file, which is the Storybook
 * config folder: `.rnstorybook/index.tsx` on the default setup, which starts Storybook with the
 * requires file's stories).
 *
 * Like the preview, it sits ABOVE every story: the app starts Storybook from it,
 * so an edit to it, or to anything it imports, can change every story, yet no
 * story ever imports it.
 *
 * @returns {string[]} entry absolute paths (empty when the setup has none).
 */
function collectEntryAbsPaths(graph) {
  var entries = [];
  collectRequiresAbsPaths(graph).forEach(function (requiresAbsPath) {
    storybookEntryCandidates(path.dirname(requiresAbsPath)).forEach(function (candidateAbsPath) {
      if (graph.dependencies.has(candidateAbsPath) && entries.indexOf(candidateAbsPath) === -1) {
        entries.push(candidateAbsPath);
      }
    });
  });
  return entries;
}

/**
 * Transitive forward dependency closure of one story, as a sorted list of
 * repo-relative source paths (the story itself is NOT included).
 *
 * `excludedAbsPaths` (a map of absolute path -> true) names modules the walk
 * neither records nor descends into. The entry file passes the requires file
 * and every story here: it imports the requires file, which reaches every story,
 * and those are no part of the entry's own closure.
 *
 * Follows every dependency edge - static, async (dynamic import) and
 * require.context. A require.context edge points at a synthetic module; we
 * descend THROUGH it (recording its matched targets, not the synthetic path
 * itself), so files reached only via require.context still land in the closure.
 * Paths with no map key (moduleMapKeyOf -> null: a node_modules file outside the project) are
 * skipped as keys but still traversed, so a source file reached only through a node_modules hop is
 * not lost.
 */
function collectForwardClosure(graph, storyAbsPath, projectRoot, excludedAbsPaths) {
  var excluded = excludedAbsPaths || {};
  var closure = {};
  var visited = {};
  var stack = [storyAbsPath];
  while (stack.length) {
    var absPath = stack.pop();
    if (visited[absPath]) continue;
    visited[absPath] = true;
    var module = graph.dependencies.get(absPath);
    if (!module || !(module.dependencies instanceof Map)) continue;
    importEdgesOf(module).forEach(function (edge) {
      var depAbs = edge.absolutePath;
      if (excluded[depAbs]) return;
      // A require.context edge resolves to a synthetic module: don't record its
      // path, just traverse into it so its matched targets get recorded.
      if (!edge.isContext) {
        var rel = moduleMapKeyOf(depAbs, projectRoot);
        if (rel) closure[rel] = true;
      }
      if (!visited[depAbs]) stack.push(depAbs);
    });
  }
  return Object.keys(closure).sort();
}

/**
 * Expo's CLI sets this itself, inside the bundler process, to the absolute path of
 * the project root being bundled - "required for @expo/metro-runtime to format
 * paths in the web LogBox" (@expo/cli's withMetroMultiPlatform.js). It reaches no
 * module (the header's own absolutePathLeaks guard is the proof), so it is never a
 * legitimate reason for the header to differ - unlike every other EXPO_PUBLIC_ var,
 * which really is string-inlined into the bundle by babel-preset-expo. Excluded by
 * name, not by pattern, so a real EXPO_PUBLIC_ var still changes the header.
 */
var EXPO_PROJECT_ROOT_ENV_VAR = 'EXPO_PUBLIC_PROJECT_ROOT';

/**
 * The env vars whose values can inline into a bundle, so a change to any of them
 * is a legitimate reason for otherwise-unchanged source to produce a different
 * bundle. Populated from Phase A spike question 4 (measured empirically, not read
 * from docs): NODE_ENV / BABEL_ENV drive dead-code branches (`__DEV__`,
 * `process.env.NODE_ENV === 'production'`); EXPO_PUBLIC_* are string-inlined by
 * babel-preset-expo. The header records BOTH the digest and the sorted key list,
 * so the manifest is self-describing about which vars were considered.
 */
function selectBundleInliningEnv() {
  var picked = {};
  Object.keys(process.env).forEach(function (name) {
    if (name === EXPO_PROJECT_ROOT_ENV_VAR) return;
    if (name === 'NODE_ENV' || name === 'BABEL_ENV' || name.indexOf('EXPO_PUBLIC_') === 0) {
      picked[name] = process.env[name];
    }
  });
  return picked;
}

/**
 * Builds the toolchain/env header. Every input is stable across rebuilds on the
 * same machine with the same toolchain and env, and changes exactly when the
 * thing it fingerprints changes - never on wall-clock or run identity.
 */
function buildManifestHeader(projectRoot) {
  var metroVersion = null;
  try {
    metroVersion = require('metro/package.json').version || null;
  } catch (_) {
    metroVersion = null;
  }

  // Transformer/babel config digest: hash the project's babel config source. This
  // is the config that actually shapes every module's transformed output.
  var babelConfigDigest = null;
  var babelCandidates = ['babel.config.js', 'babel.config.cjs', '.babelrc', '.babelrc.js'];
  for (var i = 0; i < babelCandidates.length; i++) {
    var candidate = path.join(projectRoot, babelCandidates[i]);
    if (fs.existsSync(candidate)) {
      babelConfigDigest = crypto
        .createHash('sha256')
        .update(fs.readFileSync(candidate, 'utf8'))
        .digest('hex');
      break;
    }
  }

  var env = selectBundleInliningEnv();
  var envKeys = Object.keys(env).sort();
  var envDigest = crypto.createHash('sha256').update(stableStringify(env)).digest('hex');

  return {
    // How a module's hash is made; a map made another way is never compared with this one. Raise
    // it when the way a module is hashed changes (2: the hash takes what imports resolve to).
    moduleHashFormat: 2,
    metroVersion: metroVersion,
    babelConfigDigest: babelConfigDigest,
    envDigest: envDigest,
    envKeys: envKeys,
  };
}

// ---------------------------------------------------------------------------
// Generated files in the graph
// ---------------------------------------------------------------------------
//
// Storybook's requires generator rewrites `<config dir>/storybook.requires.ts`
// (or .js) on every bundle, from the config directory it sits in: main.* names
// the story globs and addons, preview.* is imported when present, and the
// generator options come from the same withStorybook call. Projects are told
// not to track the file - a tracked copy is rewritten at bundle time, which
// dirties the tree - so on a machine that never bundled it does not exist.
//
// The CLI digests every app source file in this graph to decide whether a
// prebuilt bundle still matches a tree. A generated file cannot be digested by
// its bytes on a machine that has no copy, but its INPUTS can, and equal inputs
// mean an equal output. So the manifest header names each generated file and
// the files it was generated from, and the CLI digests those instead.

function isStorybookRequiresBasename(basename) {
  return STORYBOOK_REQUIRES_BASENAMES.indexOf(basename) !== -1;
}

/** Absolute paths of the generated requires files among the graph's modules. */
function collectRequiresAbsPaths(graph) {
  var requiresAbsPaths = [];
  graph.dependencies.forEach(function (_module, absPath) {
    if (isStorybookRequiresBasename(path.basename(absPath))) requiresAbsPaths.push(absPath);
  });
  return requiresAbsPaths;
}

/**
 * The generated files among the graph's modules, keyed like moduleHashes, each
 * with the generator that wrote it and the project-relative inputs it read.
 *
 * @returns {Record<string, { generatedBy: string, inputs: string[] }>}
 */
function describeGeneratedFiles(graph, projectRoot) {
  var generated = {};
  collectRequiresAbsPaths(graph).forEach(function (absPath) {
    var rel = moduleMapKeyOf(absPath, projectRoot);
    if (!rel) return;

    var inputs = [];
    try {
      fs.readdirSync(path.dirname(absPath), { withFileTypes: true }).forEach(function (entry) {
        if (!entry.isFile()) return;
        if (isStorybookRequiresBasename(entry.name)) return;
        var inputRel = moduleMapKeyOf(path.join(path.dirname(absPath), entry.name), projectRoot);
        if (inputRel) inputs.push(inputRel);
      });
    } catch (_) {
      // An unreadable config directory leaves the file with no inputs; the CLI
      // then digests nothing for it, exactly as if it were absent.
    }
    inputs.sort();

    generated[rel] = { generatedBy: 'storybook-requires', inputs: inputs };
  });
  return generated;
}

var PHONE_PLATFORMS = ['android', 'ios'];

/**
 * Whether a graph is the bundle the module map describes. One bundler process can serialize more
 * than one graph through this serializer (`expo export:embed` for an app with web output "server"
 * also bundles for web), and the map is one file, so a graph of another platform must never write
 * it. Metro hands the graph's platform as graph.transformOptions.platform (Metro's Graph keeps the
 * transformOptions it was built with; Expo's own serializer reads the platform from there too).
 *
 * With a platform named, only a graph of exactly that platform writes: a graph naming no platform
 * cannot be shown to be the phone's, so it writes nothing and the CLI reads no map, which captures
 * everything. With none named (Expo's cloud, or the switch set to 1), each machine bundles one
 * phone, so a graph of a phone, or naming no platform, writes, and a graph of any other platform
 * (web) never does.
 *
 * @param {object} graph Metro ReadOnlyGraph passed to the customSerializer
 * @param {string | null} bundledPlatform the platform the CLI bundles, or null when none is named
 * @returns {boolean}
 */
function graphOfTheBundledPlatform(graph, bundledPlatform) {
  var platform = graph && graph.transformOptions ? graph.transformOptions.platform : undefined;
  if (bundledPlatform) return platform === bundledPlatform;
  return !platform || PHONE_PLATFORMS.indexOf(platform) >= 0;
}

/**
 * Emits the module manifest sidecar to node_modules/.cache/sherlo/module-manifest.json.
 *
 * Pure side-effect: never influences bundle output.
 *
 * Bail-open: any unrecognised Metro Graph shape or error -> no manifest.
 *
 * @param {object} graph      Metro ReadOnlyGraph passed to the customSerializer
 * @param {string} projectRoot absolute project root
 * @param {string} cacheDir   absolute cache directory (node_modules/.cache/sherlo)
 * @param {string} [entryPoint] the bundle's entry point: a scene boots the whole app from it
 */
function emitModuleManifestSidecar(graph, projectRoot, cacheDir, entryPoint) {
  try {
    if (!graph || typeof graph !== 'object' || !(graph.dependencies instanceof Map)) {
      return;
    }

    /** @type {Record<string, string>} */
    var moduleHashes = {};
    /** @type {Record<string, string[]>} the files each module imports, keyed like moduleHashes. */
    var imports = {};
    /** @type {string[]} source-path keys whose transformed output leaks an abs path. */
    var absolutePathLeaks = [];
    graph.dependencies.forEach(function (module, absPath) {
      var rel = moduleMapKeyOf(absPath, projectRoot);
      if (!rel) return; // skip synthetic modules and node_modules outside the project
      var digest = hashModuleOutput(module, projectRoot);
      if (digest) {
        moduleHashes[rel] = digest;
        imports[rel] = importKeysOf(module, projectRoot);
      }
      if (moduleOutputLeaksAbsolutePath(module, projectRoot)) {
        absolutePathLeaks.push(rel);
      }
    });
    absolutePathLeaks.sort();

    // Files that reach every story from ABOVE (the preview module and its own
    // transitive closure), unioned into every story's closure below. A story's
    // own downward walk can never find these - Storybook applies the preview
    // around the story, the story never imports it.
    /** @type {Record<string, boolean>} */
    var globalRelPaths = {};
    // The generated scene list and every scene file: the SDK reaches the list and the list
    // requires every scene file, so no walk goes into them, or one scene's edit (or a scene
    // added) would reach every story and every other scene.
    var sceneAbsPaths = collectSceneAbsPaths(graph, projectRoot);
    /** @type {Record<string, boolean>} */
    var sceneListAndSceneFiles = {};
    sceneListAndSceneFiles[bundledScenesModulePath(cacheDir)] = true;
    sceneAbsPaths.forEach(function (sceneAbsPath) {
      sceneListAndSceneFiles[sceneAbsPath] = true;
    });
    collectPreviewAbsPaths(graph).forEach(function (previewAbsPath) {
      var previewRel = moduleMapKeyOf(previewAbsPath, projectRoot);
      if (previewRel) globalRelPaths[previewRel] = true;
      collectForwardClosure(graph, previewAbsPath, projectRoot, sceneListAndSceneFiles).forEach(
        function (rel) {
          globalRelPaths[rel] = true;
        }
      );
    });

    // The Storybook entry file joins the same way, with one trap: it imports the
    // requires file, which reaches every story. Its walk stops at the requires
    // file and at every story file.
    /** @type {Record<string, boolean>} */
    var notPartOfEntryClosure = Object.assign({}, sceneListAndSceneFiles);
    collectRequiresAbsPaths(graph).forEach(function (requiresAbsPath) {
      notPartOfEntryClosure[requiresAbsPath] = true;
    });
    var stories = collectStories(graph);
    stories.forEach(function (story) {
      notPartOfEntryClosure[story.absPath] = true;
    });
    collectEntryAbsPaths(graph).forEach(function (entryAbsPath) {
      var entryRel = moduleMapKeyOf(entryAbsPath, projectRoot);
      if (entryRel) globalRelPaths[entryRel] = true;
      collectForwardClosure(graph, entryAbsPath, projectRoot, notPartOfEntryClosure).forEach(
        function (rel) {
          globalRelPaths[rel] = true;
        }
      );
    });

    // A scene boots the whole app and reaches its screen by taps or a link, so the app entry's
    // closure joins every scene file's closure (a story renders its own component, not the app).
    // The walk stops where the entry walk above stops.
    /** @type {Record<string, boolean>} */
    var appRelPaths = {};
    if (typeof entryPoint === 'string' && entryPoint) {
      var appEntryAbsPath = path.resolve(projectRoot, entryPoint);
      var appEntryRel = moduleMapKeyOf(appEntryAbsPath, projectRoot);
      if (appEntryRel && graph.dependencies.has(appEntryAbsPath)) {
        appRelPaths[appEntryRel] = true;
        collectForwardClosure(graph, appEntryAbsPath, projectRoot, notPartOfEntryClosure).forEach(
          function (rel) {
            appRelPaths[rel] = true;
          }
        );
      }
    }

    /** @type {Record<string, string[]>} */
    var storyClosures = {};
    /**
     * @type {Record<string, string>} story source-path -> the Storybook title
     * the runner matches its snapshots by. A story is absent here when its
     * title cannot be read without evaluating its source; the server must read
     * an absent key as "unknown", never as "untitled".
     */
    var storyTitles = {};
    /** @type {Record<string, number>} story source-path -> how many stories the file holds. */
    var storyCounts = {};
    /** @type {Record<string, object[]>} requires-file path -> its loader entries. */
    var loaderEntriesByRequiresFile = {};

    // A story's closure, or a scene file's: its forward closure plus the global paths, and for a
    // scene file the app's closure too.
    function closureOf(fileAbsPath, appPaths) {
      var closureSet = {};
      collectForwardClosure(graph, fileAbsPath, projectRoot, sceneListAndSceneFiles).forEach(
        function (rel) {
          closureSet[rel] = true;
        }
      );
      Object.keys(globalRelPaths).forEach(function (rel) {
        closureSet[rel] = true;
      });
      Object.keys(appPaths || {}).forEach(function (rel) {
        closureSet[rel] = true;
      });
      return Object.keys(closureSet).sort();
    }

    // A scene file has a closure and a count of its scenes, and no title: an absent title is read
    // as unknown. It is keyed by the path the scene list writes as its filePath.
    sceneAbsPaths.forEach(function (sceneAbsPath) {
      var sceneRel = moduleMapKeyOf(sceneAbsPath, projectRoot);
      storyClosures[sceneRel] = closureOf(sceneAbsPath, appRelPaths);
      if (fs.existsSync(sceneAbsPath)) {
        var sceneIds = sceneIdsOfSource(
          path.basename(sceneAbsPath),
          fs.readFileSync(sceneAbsPath, 'utf8')
        );
        storyCounts[sceneRel] = sceneIds.length;
      }
    });

    stories.forEach(function (story) {
      var storyRel = moduleMapKeyOf(story.absPath, projectRoot);
      if (!storyRel) return;
      storyClosures[storyRel] = closureOf(story.absPath);

      var storySource = fs.existsSync(story.absPath)
        ? fs.readFileSync(story.absPath, 'utf8')
        : null;
      var storyCount = storySource === null ? null : storyTitleReader.readStoryCount(storySource);
      if (storyCount !== null) storyCounts[storyRel] = storyCount;

      if (!loaderEntriesByRequiresFile[story.requiresAbsPath]) {
        loaderEntriesByRequiresFile[story.requiresAbsPath] =
          storyTitleReader.readStoryLoaderEntries(story.requiresAbsPath);
      }
      var loaderEntry = storyTitleReader.findLoaderEntry(
        loaderEntriesByRequiresFile[story.requiresAbsPath],
        story.contextDirAbsPath
      );
      if (!loaderEntry) return;
      var title = storyTitleReader.readStoryTitle(story.absPath, loaderEntry);
      if (title) storyTitles[storyRel] = title;
    });

    var header = buildManifestHeader(projectRoot);
    // Cross-machine determinism guard (SHERLO-1894): FLAG (never fail) modules whose
    // transformed output inlines the absolute project root - their hashes are not
    // portable across machines. Recorded in the header so the manifest is
    // self-describing; a non-empty list means the hashes are machine-local. Bail-open
    // is preserved: we warn and still emit, never throw.
    header.absolutePathLeaks = absolutePathLeaks;
    // Files a tool wrote at bundle time, and what it wrote them from - see
    // describeGeneratedFiles. Keyed like moduleHashes.
    header.generatedFiles = describeGeneratedFiles(graph, projectRoot);
    if (absolutePathLeaks.length > 0) {
      console.warn(
        '[Sherlo] Module manifest: ' +
          absolutePathLeaks.length +
          ' module(s) inline an absolute path into transformed output; their hashes ' +
          'are not cross-machine portable: ' +
          absolutePathLeaks.join(', ')
      );
    }

    // version stays 1 across the addition of storyTitles: the map
    // is additive, and the two things a consumer must tell apart are already
    // told apart without it - a manifest with NO storyTitles key was written by
    // an SDK that predates titles, and a key missing from the map is a story
    // this SDK could not be certain about. Neither is an empty title, and
    // neither lets the server narrow that story away. Bumping would instead
    // make every manifest unreadable to the server already deployed, which is
    // exactly the window this change was ordered to land before.
    var manifest = {
      version: 1,
      header: header,
      moduleHashes: moduleHashes,
      storyClosures: storyClosures,
      imports: imports,
      storyTitles: storyTitles,
      storyCounts: storyCounts,
      sceneIds: readSceneIds(projectRoot),
    };

    fs.writeFileSync(
      path.join(cacheDir, 'module-manifest.json'),
      stableStringify(manifest),
      'utf8'
    );
  } catch (err) {
    // Non-fatal: if we fail, no manifest is emitted. Never throw into the bundle.
    console.warn('[Sherlo] Failed to emit module manifest sidecar:', err && err.message);
  }
}

/**
 * Returns Metro's built-in default serializer (baseJSBundle + bundleToString).
 * Used when there is no pre-existing customSerializer to delegate to.
 * Returns null if Metro internals cannot be resolved (non-fatal, just skip wrapping).
 */
function getMetroDefaultSerializer() {
  var metroFiles = requireMetroFiles();
  if (!metroFiles) return null;
  var baseJSBundle = metroFiles.baseJSBundle.default || metroFiles.baseJSBundle;
  var bundleToString = metroFiles.bundleToString.default || metroFiles.bundleToString;
  return function defaultSerializer(entryPoint, preModules, graph, options) {
    return bundleToString(baseJSBundle(entryPoint, preModules, graph, options)).code;
  };
}

/**
 * The two Metro files the default serializer is made of. Metro 0.83 and later let another package
 * reach its files only under metro/private/; an older Metro has no such path and keeps them under
 * metro/src/. Each require names its path in full, so the plugin's build keeps both external.
 *
 * @returns {{ baseJSBundle: any, bundleToString: any } | null} null when neither Metro is found
 */
function requireMetroFiles() {
  try {
    return {
      baseJSBundle: require('metro/private/DeltaBundler/Serializers/baseJSBundle'),
      bundleToString: require('metro/private/lib/bundleToString'),
    };
  } catch (_) {
    // An older Metro, without metro/private/.
  }
  try {
    return {
      baseJSBundle: require('metro/src/DeltaBundler/Serializers/baseJSBundle'),
      bundleToString: require('metro/src/lib/bundleToString'),
    };
  } catch (_) {
    return null;
  }
}

/**
 * Writes a tiny polyfill that sets global.__sherloStorybookDisabledFlag = true.
 * This file is prepended to the bundle's polyfill list when opts.enabled === false,
 * so src/index.ts can read the flag and emit the WITHSTORYBOOK_DISABLED protocol marker.
 *
 * @param {string} cacheDir - directory to write the file into (e.g. node_modules/.cache/sherlo/)
 * @returns {string} absolute path to the generated file
 */
function writeDisabledFlagPolyfill(cacheDir) {
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }
  var flagPath = path.join(cacheDir, 'storybook-disabled-flag.js');
  fs.writeFileSync(
    flagPath,
    "'use strict';\n" +
      'global.__sherloWithStorybookApplied = true;\n' +
      'global.__sherloStorybookDisabledFlag = true;\n',
    'utf8'
  );
  return flagPath;
}

/**
 * How `config` resolves a module before Sherlo adds a step: the resolveRequest it already set, or
 * Metro's own when it set none. Every resolver step Sherlo adds hands what it does not answer
 * itself to this, so the project's own step, and Storybook's, still run.
 *
 * @param {object} config - a Metro config
 * @returns {function(object, string, string): object} a resolveRequest
 */
function resolveThroughConfig(config) {
  var configResolveRequest =
    config && config.resolver && config.resolver.resolveRequest
      ? config.resolver.resolveRequest
      : null;

  return function resolveRequest(context, moduleName, platform) {
    return configResolveRequest
      ? configResolveRequest(context, moduleName, platform)
      : context.resolveRequest(context, moduleName, platform);
  };
}

// ---------------------------------------------------------------------------
// The line, on the bundler's own port
// ---------------------------------------------------------------------------

/**
 * Mounts Sherlo's line (sherloLine.js) on the bundler, through the one door a Metro config has:
 * the middleware.
 *
 * Metro owns its HTTP server's 'upgrade' event, and a config has no way into the table of sockets
 * it serves there. The middleware is handed no server either, but every plain request it sees
 * carries it, as `request.socket.server`. So the first request that passes mounts the line on that
 * server, and the line hands every other upgrade (/hot, /message, /events, the debugger) to Metro's
 * own listeners, untouched. A WebSocket that arrives before any plain request finds no line: the
 * command line asks once over plain HTTP first, at the line's own path, which this answers.
 *
 * The WebSocketServer is the `ws` Metro itself loads. The SDK does not depend on `ws`, and this
 * file is bundled, so it is required at run time from Metro's own folder in the project. It is
 * required on the first request, never as the config loads: loading a config must never fail on it.
 *
 * @param {string} projectRoot
 * @param {object} opts the options applySherloTransforms was given
 * @returns {{ middleware: Function }}
 */
function mountTheLineOnTheBundler(projectRoot, opts) {
  var mountedOn = null;
  var line = null;
  var followedWatcher = null;
  var latestFailure = null;

  /**
   * Tells the line of each file Metro's file watcher reports changed (named under the project
   * root, never its contents), so a scene capture's log feed can say what the bundler saw. Metro
   * hands a middleware enhancer its server, and the server hands over the watcher. What Metro
   * sends the app over /hot, a full reload among it, never reaches this file: Metro owns that
   * socket, and the line takes only its own path.
   */
  function followMetro(metroServer) {
    var watcher = fileWatcherOfMetro(metroServer);
    if (!watcher || watcher === followedWatcher) return;
    followedWatcher = watcher;
    watcher.on('change', function (change) {
      if (line === null) return;
      line.filesChanged(
        pathsOfChange(change).map(function (changed) {
          return path.isAbsolute(changed) ? path.relative(projectRoot, changed) : changed;
        })
      );
    });
  }

  function mountOn(httpServer) {
    if (!httpServer || httpServer === mountedOn) return;
    mountedOn = httpServer;

    var WebSocketServer;
    try {
      WebSocketServer = webSocketServerOfMetro(projectRoot);
    } catch (error) {
      console.warn(
        '@sherlo/react-native-storybook: Sherlo could not load the WebSocket server of this ' +
          "project's Metro, so `sherlo open` and `sherlo capture` cannot reach the app. " +
          (error && error.message)
      );
      return;
    }

    line = sherloLine.attach(httpServer, WebSocketServer, {
      storyFileChangedSince: function (time) {
        return aStoryOrSceneFileChangedSince(projectRoot, opts, time);
      },
      warn: function (message) {
        console.warn('@sherlo/react-native-storybook: ' + message);
      },
    });
    if (latestFailure !== null) line.bundleDoesNotBuild(latestFailure);
  }

  function middleware(request, response, next) {
    mountOn(request.socket && request.socket.server);

    if (pathOfRequest(request.url) !== sherloLine.LINE_PATH) return next();

    var body = JSON.stringify({ protocolVersion: sherloLine.PROTOCOL_VERSION });
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    });
    response.end(body);
  }

  /**
   * Metro's reporter, wrapped so the line hears how each build ended (./bundleBuildFailure). The
   * latest failure is kept for a line that is not mounted yet, and told to it the moment it is.
   */
  function watchReporter(reporter) {
    return watchBuildErrors(reporter, projectRoot, {
      failed: function (failure) {
        latestFailure = failure;
        if (line !== null) line.bundleDoesNotBuild(failure);
      },
      built: function () {
        latestFailure = null;
        if (line !== null) line.bundleBuilt();
      },
    });
  }

  return { middleware: middleware, followMetro: followMetro, watchReporter: watchReporter };
}

/** `ws`'s WebSocketServer, as the project's Metro loads it. ws 7 calls it `Server`. */
function webSocketServerOfMetro(projectRoot) {
  var requireFromProject = require('module').createRequire(path.join(projectRoot, 'package.json'));
  var metroManifest = requireFromProject.resolve('metro/package.json');
  var ws = require('module').createRequire(metroManifest)('ws');
  return ws.WebSocketServer || ws.Server;
}

/** The path part of a request url, without the query a bundler request may carry. */
function pathOfRequest(url) {
  if (typeof url !== 'string') return '';
  var queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

/**
 * Applies Sherlo Metro transforms to an already-configured Metro config object.
 *
 * Takes the result of withStorybook() + opts and returns the Sherlo-augmented config.
 * Installs the resolver redirect, polyfill injection, and storybook-wrapper.js generation.
 *
 * When opts.enabled === false, prepends a JS polyfill that sets global.__sherloStorybookDisabledFlag.
 * src/index.ts reads this flag at SDK-import time and emits the WITHSTORYBOOK_DISABLED protocol marker.
 * ERROR_STORYBOOK_DISABLED is detected via runner-side inference from the protocol log.
 *
 * @param {object} result - The Metro config returned by withStorybook()
 * @param {object} [opts] - The same opts passed to withStorybook (e.g. { enabled, configPath })
 * @param {object} [incoming] - the app's own Metro config, as withStorybook was given it: its
 *   babelTransformerPath, when it has one, is the transformer every unchanged file is handed to
 * @returns {object} Sherlo-augmented Metro config
 */
function applySherloTransforms(result, opts, incoming) {
  var projectRoot = projectRootOf(result);
  var cacheDir = sherloCacheFolder(projectRoot);
  var wrapperPath = path.join(cacheDir, 'storybook-wrapper.js');

  // Creates cacheDir too.
  generateWrapper(wrapperPath, readFileTitles(projectRoot, opts));

  // ---- Module Mocking (SHERLO-1734 Phase 2) ----
  // Installed for every project, with no option to name: the scan reads the modules the
  // project's stories declare, one shim is emitted per module, and the resolver redirects
  // those imports to their shims. A project that declares none gets no shim, no resolver
  // redirect and no mocks directory, so it pays nothing - and the `./mocking` runtime stays
  // unreachable from its bundle. This is INDEPENDENT of `opts.enabled`, which gates the
  // storybook-disabled polyfill path below and must not influence mocking either way.
  var mockSetup = mockShims.setupMocks({
    projectRoot: projectRoot,
    cacheDir: cacheDir,
    mockModules: opts && opts.mockModules,
    metroConfig: result,
  });
  var mocksDir = mockSetup.mocksDir;
  var mockedPathToShim = mockSetup.mockedPathToShim;

  // True when a module path lives inside the emitted mocks directory. Requests
  // originating from a shim must NEVER be redirected back into a shim, otherwise
  // the shim's own require(real) would loop onto itself.
  function isShimPath(absPath) {
    return mockShims.isInsideFolder(absPath, mocksDir);
  }

  var delegateResolve = resolveThroughConfig(result);

  function resolveRequest(context, moduleName, platform) {
    if (context.originModulePath === wrapperPath) {
      return delegateResolve(context, moduleName, platform);
    }

    if (moduleName === '@storybook/react-native') {
      return { type: 'sourceFile', filePath: wrapperPath };
    }

    var resolution = delegateResolve(context, moduleName, platform);

    // Delegate-first mock redirect: once the real request has resolved, redirect
    // to the shim when the resolved absolute path belongs to a mocked module and
    // the importer is not itself a shim (MK-01..04, MK-08).
    if (
      mockedPathToShim.size > 0 &&
      resolution &&
      resolution.type === 'sourceFile' &&
      resolution.filePath &&
      !isShimPath(context.originModulePath)
    ) {
      var shimPath = mockShims.shimForRequest(mockSetup, moduleName, resolution.filePath);
      if (shimPath && shimPath !== resolution.filePath) {
        return { type: 'sourceFile', filePath: shimPath };
      }
    }

    return resolution;
  }

  var polyfillPath = path.join(__dirname, 'polyfill.js');
  var sherloPolyfills =
    opts && opts.enabled === false
      ? [writeDisabledFlagPolyfill(cacheDir)] // minimal only
      : [polyfillPath]; // full polyfill for enabled: true
  // What the mock scan saw, for the run-time check that fails a story whose mock did not take
  // effect (src/mocking/declaredImports.ts).
  if (!(opts && opts.enabled === false) && mockSetup.declaredImportsPolyfill) {
    sherloPolyfills.unshift(mockSetup.declaredImportsPolyfill);
  }

  var existingGetPolyfills =
    result && result.serializer && typeof result.serializer.getPolyfills === 'function'
      ? result.serializer.getPolyfills
      : null;

  function getPolyfills(ctx) {
    var base = existingGetPolyfills ? existingGetPolyfills(ctx) : [];
    return base.concat(sherloPolyfills);
  }

  // ---- Diff Scope module manifest sidecar ----
  // The manifest is emitted on the test:bundled bundling path ONLY: the CLI sets
  // SHERLO_MODULE_MANIFEST to the platform it bundles in the bundler subprocess it spawns, scoping
  // emission to that one child process so every normal build / every other user is
  // unaffected. On Expo's cloud nothing sets that variable, so a project that holds Sherlo's
  // hand-over file (written by `sherlo test` in EAS mode, uploaded with the project) switches it
  // on too. INDEPENDENT of opts.enabled.
  var manifestSwitch = process.env.SHERLO_MODULE_MANIFEST;
  var bundledPlatform = PHONE_PLATFORMS.indexOf(manifestSwitch) >= 0 ? manifestSwitch : null;
  var moduleManifestEnabled =
    manifestSwitch === '1' ||
    bundledPlatform !== null ||
    fs.existsSync(handOverFilePath(projectRoot));

  // Off the bundling path the manifest is never emitted, so there is nothing for
  // the serializer wrapper to do. Skip installing it entirely - Sherlo does not
  // touch the user's result.serializer.customSerializer slot and never forces
  // Metro's default serializer to load. We only wrap (or install) a serializer
  // when moduleManifestEnabled is true and we can safely delegate to something:
  // the user's existing customSerializer if present, else Metro's default; if
  // that also fails to load we skip the wrapper rather than risk corrupting the
  // bundle (bail-open).
  var sherloCustomSerializer = null;
  // A project that mocks a bare package needs the wrapper too: the end of the bundle is where a
  // mock that no import reached gets reported.
  // The list of the app's own modules a capture watches (stillReal.js): only a served bundle has it.
  var stillRealList =
    opts && opts.enabled === false
      ? null
      : stillReal.listForServedBundles(projectRoot, mockSetup.mockedModuleKeys);
  if (moduleManifestEnabled || mockSetup.bareKeyShims.size > 0 || stillRealList) {
    var existingCustomSerializer =
      result && result.serializer && typeof result.serializer.customSerializer === 'function'
        ? result.serializer.customSerializer
        : null;
    var delegateSerializer = existingCustomSerializer || getMetroDefaultSerializer();

    if (delegateSerializer) {
      sherloCustomSerializer = function sherloSerializer(entryPoint, preModules, graph, options) {
        // Emit the manifest as a pure side-effect; never affects bundle output.
        if (moduleManifestEnabled && graphOfTheBundledPlatform(graph, bundledPlatform)) {
          var serializerProjectRoot = (options && options.projectRoot) || projectRoot;
          emitModuleManifestSidecar(graph, serializerProjectRoot, cacheDir, entryPoint);
        }
        mockShims.warnUnreachedMocks(mockSetup);
        // Delegate to the original serializer and return its output unchanged.
        return delegateSerializer(entryPoint, preModules, graph, options);
      };
      if (stillRealList) sherloCustomSerializer = stillRealList.wrap(sherloCustomSerializer);
    }
  }

  // ---- Sherlo's address on the bundler ----
  // One WebSocket address, /sherlo/line (sherloLine.js): the app's connection to the bundler, and
  // the road `sherlo open` and `sherlo capture` reach a running app down. It is mounted
  // unconditionally: with no Sherlo app attached it simply has nobody to answer, and a developer
  // never adds anything for it to be there.
  var bundlerLine = mountTheLineOnTheBundler(projectRoot, opts);

  var existingEnhanceMiddleware =
    result && result.server && typeof result.server.enhanceMiddleware === 'function'
      ? result.server.enhanceMiddleware
      : null;

  function enhanceMiddleware(metroMiddleware, metroServer) {
    bundlerLine.followMetro(metroServer);
    var enhanced = existingEnhanceMiddleware
      ? existingEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return function sherloMiddleware(request, response, next) {
      if (stillRealList) stillRealList.bundlerServes();
      // Sherlo's address first, everything else untouched behind it.
      return bundlerLine.middleware(request, response, function () {
        return enhanced(request, response, next);
      });
    };
  }

  var baseResult = result || {};

  var serializer = Object.assign({}, baseResult.serializer, {
    getPolyfills: getPolyfills,
  });
  if (sherloCustomSerializer) {
    serializer.customSerializer = sherloCustomSerializer;
  }

  // Metro's reporter, when the config has one, goes on as it was, and the line hears each build's end.
  var watchedReporter = bundlerLine.watchReporter(baseResult.reporter);

  return Object.assign({}, baseResult, watchedReporter ? { reporter: watchedReporter } : {}, {
    // unstable_allowRequireContext: sb8/sb9 withStorybook(enabled:false) omits this flag, but
    // storybook.requires.ts still uses require.context(). Without this, Metro 0.81.x embeds a
    // throwing stub for r.context, crashing the app before any Sherlo error handling fires.
    // babelTransformerPath: the project's own transformer, behind one that hands each story file's
    // mocks the module they import (mockSpecifierTransformer.js). The app's own config names that
    // transformer when it has one, so a wrapper in between that set its own (an svg one lost) does
    // not drop it.
    transformer: Object.assign({}, baseResult.transformer, {
      unstable_allowRequireContext: true,
      babelTransformerPath: writeMockSpecifierTransformer(
        incoming && incoming.transformer && incoming.transformer.babelTransformerPath
          ? incoming
          : baseResult
      ),
    }),
    resolver: Object.assign({}, baseResult.resolver, {
      resolveRequest: resolveRequest,
    }),
    server: Object.assign({}, baseResult.server, {
      enhanceMiddleware: enhanceMiddleware,
    }),
    serializer: serializer,
  });
}

/**
 * Each story file's title by its import path, from the project's generated requires file; empty
 * when the project has none yet.
 */
function readFileTitles(projectRoot, opts) {
  var requiresPath = findStorybookRequires(projectRoot, opts);
  return requiresPath ? storyTitleReader.readTitlesByImportPath(requiresPath) : {};
}

/** The project's generated storybook.requires file, or null when it has none yet. */
function findStorybookRequires(projectRoot, opts) {
  var configDir = resolveConfigDir(projectRoot, opts);
  if (!configDir) return null;
  for (var i = 0; i < STORYBOOK_REQUIRES_BASENAMES.length; i++) {
    var requiresPath = path.join(configDir, STORYBOOK_REQUIRES_BASENAMES[i]);
    if (fs.existsSync(requiresPath)) return requiresPath;
  }
  return null;
}

/**
 * The first story or scene file the bundle loads that was modified after `time` (milliseconds
 * since 1970), named under the project root; false when none was. The story files are the ones the
 * title record walks, and only when the project has a Storybook; the scene files are the project's
 * own, always. Both are read when asked and statted when asked.
 */
function aStoryOrSceneFileChangedSince(projectRoot, opts, time) {
  var requiresPath = findStorybookRequires(projectRoot, opts);
  var storyFiles = requiresPath ? storyTitleReader.readStoryFilePaths(requiresPath) : [];
  var changed = storyFiles.concat(findSceneFiles(projectRoot)).filter(function (file) {
    try {
      return fs.statSync(file).mtimeMs > time;
    } catch (_) {
      // A file the disk no longer has is not a change the app could have loaded.
      return false;
    }
  })[0];
  return changed === undefined ? false : path.relative(projectRoot, changed);
}

/**
 * Generates the storybook-wrapper.js file.
 *
 * The wrapper redirects @storybook/react-native imports through Sherlo's patched start().
 * ERROR_STORYBOOK_DISABLED is detected via runner-side inference: when opts.enabled === false,
 * applySherloTransforms prepends storybook-disabled-flag.js (sets global.__sherloStorybookDisabledFlag)
 * to the polyfill list; src/index.ts reads the flag and emits the WITHSTORYBOOK_DISABLED marker.
 *
 * @param {string} wrapperPath
 * @param {Record<string, string>} [fileTitles] each story file's title by its import path, handed
 *   to the app so a story file that throws as it loads can still be matched to its story ids
 */
function generateWrapper(wrapperPath, fileTitles) {
  var cacheDir = path.dirname(wrapperPath);
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  var content =
    "'use strict';\n" +
    '\n' +
    "var real = require('@storybook/react-native');\n" +
    '\n' +
    '// Re-export everything from the real module.\n' +
    '// IMPORTANT: sherlo must NOT be required here at the top level.\n' +
    '// @sherlo/react-native-storybook transitively re-requires @storybook/react-native\n' +
    '// (this wrapper); requiring sherlo lazily inside patchedStart breaks the\n' +
    '// circular-dep partial-init scenario that would otherwise expose empty exports.\n' +
    'Object.keys(real).forEach(function (key) {\n' +
    "  if (key === 'start' || key === 'updateView') return; // overridden below\n" +
    '  Object.defineProperty(exports, key, {\n' +
    '    enumerable: true,\n' +
    '    get: function () { return real[key]; },\n' +
    '  });\n' +
    '});\n' +
    '\n' +
    '// The version of @storybook/react-native this bundle was built with, for the errors of\n' +
    "// Sherlo's reads of Storybook's own fields.\n" +
    'var STORYBOOK_VERSION = ' +
    JSON.stringify(installedStorybookVersion(wrapperPath)) +
    ';\n' +
    '\n' +
    "// Each story file's title by its import path, read when the bundle was built.\n" +
    'var FILE_TITLES = ' +
    JSON.stringify(fileTitles || {}) +
    ';\n' +
    '\n' +
    "// Patched start(): keeps what Storybook is handed, adds Sherlo's annotation last, and\n" +
    '// wraps view.getStorybookUI to route through sherlo getStorybook\n' +
    'exports.start = function patchedStart(config) {\n' +
    '  // Storybook is disabled when withStorybook({ enabled: false }) is set -\n' +
    '  // in that case real.start is not a function (sb8/sb9 make @storybook/react-native\n' +
    '  // an empty module; sb10 replaces .rnstorybook/index with a stub instead).\n' +
    '  // Return a stub view with getStorybookUI so .rnstorybook/index.tsx does not crash\n' +
    '  // when it calls view.getStorybookUI({...}) at module-evaluation time.\n' +
    "  if (typeof real.start !== 'function') {\n" +
    '    return { getStorybookUI: function () { return function SherloDisabledUI() { return null; }; } };\n' +
    '  }\n' +
    '\n' +
    '  // Lazy-require sherlo AFTER the re-exports above are already set up.\n' +
    '  // This breaks the circular dependency (see comment above).\n' +
    "  var sherlosStorybook = require('@sherlo/react-native-storybook/dist/getStorybook/index.js');\n" +
    '  var getStorybook = sherlosStorybook.default;\n' +
    "  var addStorybookToDevMenu = require('@sherlo/react-native-storybook/dist/addStorybookToDevMenu.js').default;\n" +
    '\n' +
    '  // Keep the story entries and the annotations Storybook is handed, as plain facts for the\n' +
    "  // SDK and its core, and hand Storybook the same, with Sherlo's own annotation last.\n" +
    '  sherlosStorybook.recordWhatStartWasHanded(config, real.prepareStories, FILE_TITLES);\n' +
    '  var view = real.start(\n' +
    '    Object.assign({}, config, {\n' +
    '      annotations: (config.annotations || []).concat([sherlosStorybook.sherloAnnotation]),\n' +
    '    })\n' +
    '  );\n' +
    '  sherlosStorybook.keepStartedStorybook(view, STORYBOOK_VERSION);\n' +
    '\n' +
    '  try {\n' +
    '    addStorybookToDevMenu();\n' +
    '  } catch (e) {\n' +
    "    console.error('[sherlo withStorybook] addStorybookToDevMenu failed:', e);\n" +
    '  }\n' +
    '\n' +
    '  view.__sherloOriginalGetStorybookUI = view.getStorybookUI.bind(view);\n' +
    '  view.getStorybookUI = function (params) {\n' +
    '    // Pass {} when params is undefined so Storybook always receives an object\n' +
    '    // and applies its own defaults (theme, etc.) rather than propagating\n' +
    '    // undefined into getStorybookUI which can strip those defaults.\n' +
    '    return getStorybook(view, params != null ? params : {});\n' +
    '  };\n' +
    '\n' +
    '  // STORYBOOK_LOADED is intentionally NOT emitted here.\n' +
    '  // Emitting it synchronously inside patchedStart() fires before any React\n' +
    '  // render has committed, so the runner would see STORYBOOK_LOADED and then\n' +
    '  // a crash mid-render, mis-classifying the failure scenario.\n' +
    '  // The signal is now emitted from a useEffect inside getStorybook.tsx after\n' +
    '  // the first render commits.\n' +
    '\n' +
    '  return view;\n' +
    '};\n' +
    '\n' +
    '// Patched updateView(): what the generated requires file calls instead of start() on a hot\n' +
    "// update. Storybook swaps in the annotations it is handed, so Sherlo's goes last again, and the\n" +
    '// facts are recorded afresh from the new stories.\n' +
    'exports.updateView = function patchedUpdateView(view, annotations, storyEntries, options) {\n' +
    "  if (typeof real.updateView !== 'function') return;\n" +
    "  var sherlosStorybook = require('@sherlo/react-native-storybook/dist/getStorybook/index.js');\n" +
    '  sherlosStorybook.recordWhatStartWasHanded(\n' +
    '    { annotations: annotations, storyEntries: storyEntries, options: options },\n' +
    '    real.prepareStories,\n' +
    '    FILE_TITLES\n' +
    '  );\n' +
    '  return real.updateView(\n' +
    '    view,\n' +
    '    (annotations || []).concat([sherlosStorybook.sherloAnnotation]),\n' +
    '    storyEntries,\n' +
    '    options\n' +
    '  );\n' +
    '};\n';

  fs.writeFileSync(wrapperPath, content, 'utf8');
}

/**
 * The version of @storybook/react-native the wrapper at `wrapperPath` requires, or 'unknown'. Its
 * package.json is not among the files the package exports, so it is found by walking up from the
 * file the package's own name resolves to. Resolved through createRequire, not a literal
 * require.resolve, for the reason ensureStorybookRequires.js gives: the published build is bundled.
 *
 * @param {string} wrapperPath
 * @returns {string}
 */
function installedStorybookVersion(wrapperPath) {
  try {
    var folder = path.dirname(
      require('module').createRequire(wrapperPath).resolve('@storybook/react-native')
    );
    while (folder !== path.dirname(folder)) {
      var manifestPath = path.join(folder, 'package.json');
      if (fs.existsSync(manifestPath)) {
        var manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        if (manifest.name === '@storybook/react-native') return String(manifest.version);
      }
      folder = path.dirname(folder);
    }
  } catch (_) {
    // No Storybook to be found from here: the errors say its version is unknown.
  }
  return 'unknown';
}

module.exports = applySherloTransforms;
module.exports.applySherloTransforms = applySherloTransforms;
module.exports.generateWrapper = generateWrapper;
module.exports.aStoryOrSceneFileChangedSince = aStoryOrSceneFileChangedSince;
module.exports.resolveThroughConfig = resolveThroughConfig;
module.exports.isInsideFolder = mockShims.isInsideFolder;
module.exports.writeDisabledFlagPolyfill = writeDisabledFlagPolyfill;
// Exported for SHERLO-1890 spike unit tests (module manifest sidecar).
module.exports.emitModuleManifestSidecar = emitModuleManifestSidecar;
module.exports.hashModuleOutput = hashModuleOutput;
module.exports.stableStringify = stableStringify;
