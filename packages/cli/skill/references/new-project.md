<!-- scenes web -->

# Start the scenes folder in a new project

1. Write `data/api.ts` from one request the app's own client sends, then `app.mocks.ts`.
2. Write `data/<thing>.mocks.ts` for the first screen, and its `<Screen>.scenes.ts` with one plain scene.
3. Make the typecheck read the folder, as below. A wrong field in fake data then shows before a capture.
4. Capture the scene. Put each request it names where "Where does a mock go?" in `SKILL.md` says.
5. Commit `.sherlo/scenes/` and `.sherlo/.gitignore`. Sherlo makes that file itself when a command runs, such as the capture in step 4; it keeps captures and other run output out of git. A `.sherlo` line in the project's own `.gitignore` hides the scenes, because git does not look inside an ignored folder: remove it.

## The typecheck

<!-- /scenes web -->
<!-- scenes -->

A typecheck skips dot folders unless told, so add `".sherlo/**/*.ts"` to `include` in `tsconfig.json`, and `".sherlo/**/*.tsx"` when a scenes file is a `.tsx`. If it has no `include`, list `"**/*"` before them, or only the scenes would be checked.
<!-- /scenes -->
<!-- web -->

A typecheck skips dot folders unless told, so add `".sherlo/**/*.ts"`, and `".sherlo/**/*.tsx"` for `.tsx` scenes, to `include` in the tsconfig that covers the app's source: `tsconfig.json`, or the file it names under `references` (such as `tsconfig.app.json`) when it only has `references`. Only when that file has neither `include` nor `files`, list `"**/*"` before it, or only the scenes would be checked.

## The built site

When `open` is a path, name the folder the site is built into in `sherlo.config.json`, relative to that file, and keep what else the file holds:

```json
{ "web": { "site": "dist" } }
```

For a Next.js export, set a fixed `generateBuildId` for the build you test: with a new id each time the whole site counts as changed, and every scene is drawn again.
<!-- /web -->
