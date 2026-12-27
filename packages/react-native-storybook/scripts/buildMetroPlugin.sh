#!/usr/bin/env bash
# Builds the bundler plugin the package publishes: metro/withStorybook.js and every metro/ file it
# requires become one minified file, and metro/polyfill.js - which Metro pastes into the app bundle
# as a bare script, where no module or require exists - is minified on its own as a plain script. The readable sources in metro/ are never published.
# Packages that live in the customer's own project stay external: they are resolved there at run time.
set -euo pipefail
cd "$(dirname "$0")/.."

# The folder to build into, emptied first; a test builds into a folder of its own.
OUTPUT_DIR=${1:-dist-metro}
WORK_DIR=$(mktemp -d)
trap 'rm -rf "$WORK_DIR"' EXIT

rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR"

NCC=$(node -p "require.resolve('@vercel/ncc/dist/ncc/cli.js')")
PIDS=()

# One file of metro/ and all it requires, built into one minified file of the same name. The builds
# run side by side.
bundle() {
  local name=$1
  shift
  {
    node "$NCC" build "metro/$name.js" --minify --out "$WORK_DIR/$name" "$@"
    mv "$WORK_DIR/$name/index.js" "$OUTPUT_DIR/$name.js"
  } &
  PIDS+=($!)
}

bundle withStorybook \
  --external @storybook/react-native/metro/withStorybook \
  --external @storybook/react-native/withStorybook \
  --external @babel/parser \
  --external metro-babel-transformer/node_modules/@babel/parser \
  --external metro/package.json \
  --external metro/private/DeltaBundler/Serializers/baseJSBundle \
  --external metro/private/lib/bundleToString \
  --external metro/src/DeltaBundler/Serializers/baseJSBundle \
  --external metro/src/lib/bundleToString

# The story transformer is loaded on its own by each of Metro's transform workers, from the
# transformer withStorybook writes into the project's cache (metro/mockSpecifierTransformer.js).
bundle mockSpecifierTransformer \
  --external @babel/parser \
  --external metro-babel-transformer/node_modules/@babel/parser

# The setup check is also loaded on its own by `sherlo init`, from the SDK installed in the project.
bundle detectStorybookSetup \
  --external @babel/parser \
  --external metro-babel-transformer/node_modules/@babel/parser

# The build setting's parser is also loaded on its own by the native build: the package's
# react-native.config.js requires dist-metro/sherloBuild.js with plain Node.
bundle sherloBuild

# The Xcode project reader is loaded on its own by the same react-native.config.js, to find the app
# target's configurations.
bundle xcodeProject

# The line's server half is also loaded on its own, by a program that mounts it on a server of its
# own (metro/sherloLine.d.ts types it).
bundle sherloLine

# The polyfill is only minified, never wrapped as a module. toplevel stays off so its writes to
# global names keep those names. terser is one of this package's own devDependencies.
node "$(node -p "require.resolve('terser/bin/terser')")" metro/polyfill.js --compress toplevel=false --mangle toplevel=false \
  --output "$OUTPUT_DIR/polyfill.js" &
PIDS+=($!)

# Each build answers for itself: one that failed stops the script here.
for pid in "${PIDS[@]}"; do
  wait "$pid"
done
