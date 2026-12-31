'use strict';

// Tells Storybook's default setup from its old one by reading the Storybook entry file (the
// index inside the Storybook config folder) and nothing else. No version number is read.
//
//   default setup: the entry file registers itself as the app's root, by calling
//                  registerRootComponent(...) or AppRegistry.registerComponent(...)
//   old setup:     the entry file only exports a component, and the app renders it
//
// The file is parsed and only real calls count, so the same words written inside a comment, a
// string or a template literal are ignored.

var path = require('path');
var resolveConfigDir = require('./ensureStorybookRequires').resolveConfigDir;
var getBabelParser = require('./babelParser');
var sourceFileCandidates = require('./sourceFiles').sourceFileCandidates;
var firstExistingSourceFile = require('./sourceFiles').firstExistingSourceFile;

// The Storybook entry file is `index` in the config folder, with a source extension, TypeScript
// first. findStorybookEntry reads the disk by this rule, and the module graph's side
// (applySherloTransforms.js) asks storybookEntryCandidates, by the same rule.
var STORYBOOK_ENTRY_EXTENSION_ORDER = 'typescript-first';

/**
 * The paths the Storybook entry file can have in a config folder, best first.
 *
 * @param {string} configFolder - absolute path to the Storybook config folder
 * @returns {string[]}
 */
function storybookEntryCandidates(configFolder) {
  return sourceFileCandidates(path.join(configFolder, 'index'), STORYBOOK_ENTRY_EXTENSION_ORDER);
}

/**
 * @param {string} projectRoot - absolute path to the project
 * @param {string} [configPath] - the Storybook config folder, relative to projectRoot or absolute;
 *   when omitted, the first default folder that exists
 * @returns {string|null} absolute path to the Storybook entry file, or null when there is none
 */
function findStorybookEntry(projectRoot, configPath) {
  var configFolder = resolveConfigDir(projectRoot, { configPath: configPath });
  if (!configFolder) return null;

  return firstExistingSourceFile(path.join(configFolder, 'index'), STORYBOOK_ENTRY_EXTENSION_ORDER);
}

// `registerRootComponent(...)`
function isRegisterRootComponentCall(callee) {
  return callee.type === 'Identifier' && callee.name === 'registerRootComponent';
}

// `AppRegistry.registerComponent(...)`
function isAppRegistryRegisterComponentCall(callee) {
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'AppRegistry' &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'registerComponent'
  );
}

function registersRootComponent(node) {
  if (
    node.type === 'CallExpression' &&
    (isRegisterRootComponentCall(node.callee) || isAppRegistryRegisterComponentCall(node.callee))
  ) {
    return true;
  }

  var keys = Object.keys(node);
  for (var i = 0; i < keys.length; i++) {
    var value = node[keys[i]];
    var children = Array.isArray(value) ? value : [value];
    for (var j = 0; j < children.length; j++) {
      var child = children[j];
      if (child && typeof child.type === 'string' && registersRootComponent(child)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * @param {string} storybookEntrySource - the text of the Storybook entry file
 * @returns {object|null} the file's parsed program, or null when it cannot be parsed
 */
function parseStorybookEntry(storybookEntrySource) {
  try {
    return getBabelParser().parse(storybookEntrySource, {
      sourceType: 'unambiguous',
      errorRecovery: true,
      plugins: ['typescript', 'jsx'],
    }).program;
  } catch {
    // Not parseable even with error recovery: the caller reads it as registering nothing.
    return null;
  }
}

/**
 * @param {string} storybookEntrySource - the text of the Storybook entry file
 * @returns {'default'|'old'}
 */
function detectStorybookSetup(storybookEntrySource) {
  var program = parseStorybookEntry(storybookEntrySource);
  return program && registersRootComponent(program) ? 'default' : 'old';
}

/**
 * The entry file's top-level statements that register the app's root, each a statement of its own
 * (setup's start-file step, cli commands/init/storybookAccess/writeStartFile, rewrites the one it
 * finds), and whether the file uses import statements.
 *
 * @param {string} storybookEntrySource - the text of the Storybook entry file
 * @returns {{registrations: {start: number, end: number}[], usesImports: boolean}|null} null when
 *   the file cannot be parsed
 */
function findRootRegistrations(storybookEntrySource) {
  var program = parseStorybookEntry(storybookEntrySource);
  if (!program) return null;
  return {
    registrations: program.body
      .filter(function (statement) {
        return statement.type === 'ExpressionStatement' && registersRootComponent(statement);
      })
      .map(function (statement) {
        return { start: statement.start, end: statement.end };
      }),
    usesImports: program.body.some(function (statement) {
      return statement.type === 'ImportDeclaration';
    }),
  };
}

var SDK_PACKAGE_NAME = '@sherlo/react-native-storybook';

// The strings written under a node, each as many times as it is written.
function stringsWrittenIn(node) {
  if (node.type === 'StringLiteral') return [node.value];
  var strings = [];
  Object.keys(node).forEach(function (key) {
    [].concat(node[key]).forEach(function (child) {
      if (child && typeof child.type === 'string') {
        strings = strings.concat(stringsWrittenIn(child));
      }
    });
  });
  return strings;
}

// `X` of a `require('X')` call, or null.
function requestOfRequire(node) {
  var isRequire =
    node &&
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'require' &&
    node.arguments.length === 1 &&
    node.arguments[0].type === 'StringLiteral';
  return isRequire ? node.arguments[0].value : null;
}

// Whether a `require()` or `import()` under a node names its file by anything but a plain string.
// Metro works out a template or a sum of strings too, so such a call may bring in any file.
function hasComputedRequest(node) {
  var isRequest =
    node.type === 'CallExpression' &&
    (node.callee.type === 'Import' ||
      (node.callee.type === 'Identifier' && node.callee.name === 'require'));
  if (isRequest && !(node.arguments[0] && node.arguments[0].type === 'StringLiteral')) return true;
  return Object.keys(node).some(function (key) {
    return [].concat(node[key]).some(function (child) {
      return child && typeof child.type === 'string' && hasComputedRequest(child);
    });
  });
}

// Whether a top-level statement brings the SDK's `isStorybookMode` in under its own name, by
// `import { isStorybookMode }` or `const { isStorybookMode } = require()`.
function bringsStorybookModeIn(statement) {
  if (statement.type === 'ImportDeclaration') {
    return (
      statement.source.value === SDK_PACKAGE_NAME &&
      statement.specifiers.some(function (specifier) {
        return (
          specifier.type === 'ImportSpecifier' &&
          specifier.imported.name === 'isStorybookMode' &&
          specifier.local.name === 'isStorybookMode'
        );
      })
    );
  }
  if (statement.type !== 'VariableDeclaration') return false;
  return statement.declarations.some(function (declaration) {
    return (
      requestOfRequire(declaration.init) === SDK_PACKAGE_NAME &&
      declaration.id.type === 'ObjectPattern' &&
      declaration.id.properties.some(function (property) {
        return (
          property.type === 'ObjectProperty' &&
          property.key.name === 'isStorybookMode' &&
          property.value.name === 'isStorybookMode'
        );
      })
    );
  });
}

/**
 * What the entry file requires only when the app is not in Storybook mode: the `require('X')`
 * statements in the `else` of a top-level `if (isStorybookMode)`, the branch setup writes
 * (cli render/startFileBranch). Stories are only ever shown in Storybook mode, so none runs them. A
 * request the file also writes anywhere else is left out, and so is everything in a file of any
 * other shape or with a request that is not a plain string.
 *
 * @param {string} storybookEntrySource - the text of the Storybook entry file
 * @returns {string[]} the requests as written
 */
function findRequestsOutsideStorybookMode(storybookEntrySource) {
  var program = parseStorybookEntry(storybookEntrySource);
  if (!program || !program.body.some(bringsStorybookModeIn)) return [];
  if (program.body.some(hasComputedRequest)) return [];

  var requests = [];
  program.body.forEach(function (statement) {
    if (
      statement.type !== 'IfStatement' ||
      statement.test.type !== 'Identifier' ||
      statement.test.name !== 'isStorybookMode' ||
      !statement.alternate ||
      statement.alternate.type !== 'BlockStatement'
    ) {
      return;
    }
    statement.alternate.body.forEach(function (inner) {
      var request = inner.type === 'ExpressionStatement' && requestOfRequire(inner.expression);
      if (request) requests.push(request);
    });
  });

  var written = stringsWrittenIn(program);
  return requests.filter(function (request) {
    return written.indexOf(request) === written.lastIndexOf(request);
  });
}

module.exports = {
  findRequestsOutsideStorybookMode: findRequestsOutsideStorybookMode,
  findStorybookEntry: findStorybookEntry,
  storybookEntryCandidates: storybookEntryCandidates,
  detectStorybookSetup: detectStorybookSetup,
  findRootRegistrations: findRootRegistrations,
};
