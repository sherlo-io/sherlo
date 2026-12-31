'use strict';

// ---------------------------------------------------------------------------
// A scene file's values, read while the bundle is made
// ---------------------------------------------------------------------------
//
// A scene file is only parsed, never run. What its source writes out as a literal is read here, so
// that the table every platform shares (./builtIn/scenes) refuses a wrong input before the app is
// built, never in the middle of a capture. Anything the team computes (a name, a call) is COMPUTED,
// which that table lets pass: it is left to the type checker.

var mockingHelpers = require('@sherlo-io/mocking/bundler/helpers');

var COMPUTED = require('./builtIn/scenes').COMPUTED;
var keyName = require('./givenReader').keyName;

/**
 * The value the source writes at `node`. An entry with no literal name and a spread are left out:
 * what they hold is not known.
 */
function writtenValueOf(node) {
  node = mockingHelpers.unwrapExpression(node);
  switch (node.type) {
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
      return node.value;
    case 'NullLiteral':
      return null;
    case 'ArrayExpression':
      return node.elements
        .filter(function (element) {
          return element && element.type !== 'SpreadElement';
        })
        .map(writtenValueOf);
    case 'ObjectExpression':
      return node.properties.reduce(function (value, prop) {
        var name = prop.type === 'ObjectProperty' ? keyName(prop) : null;
        if (name !== null) value[name] = writtenValueOf(prop.value);
        return value;
      }, {});
    default:
      return COMPUTED;
  }
}

module.exports = { writtenValueOf: writtenValueOf };
