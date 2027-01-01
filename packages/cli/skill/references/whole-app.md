<!-- scenes web -->

# Cover a whole app

Only when the person asks for the whole app.

1. Write the coverage list first, `.sherlo/scenes/coverage.md`, with the six passes of references/what-to-test.md. Show it to the person: it is what "done" means.
2. Agree on the groups once, as references/groups.md says, before there are files to move.
3. Build `app.mocks.ts` first: what every screen asks for, and the signed-in person. A gap fixed there is fixed for every scene. Add a `data/` file when the first screen needs that kind of data. Give every feature that is off in this data a way to be on, such as a helper with comments or with a second role: what the data cannot show, no scene can.
4. Work through the list in the order of "When time or budget is short" in references/what-to-test.md, and capture each scene before writing the next. A mistake in shared data is then found once, not in every scene.

<!-- /scenes web -->
<!-- scenes -->

5. Check what is left: run `npx sherlo capture --all-scenes` and compare its scenes with `.sherlo/scenes/coverage.md`; every line needs a scene or a reason. Then run `npx sherlo suggest --all`. Beside every screen still without a test it prints what to fix in `coverage.md`, the fake data that is empty in every scene, and `Scenes the code ties to no screen`. A screen it still ranks may be in one of those scenes, reached by `play`: look at the picture before you write another.

<!-- /scenes -->
<!-- web -->

5. Check what is left: compare `npx sherlo capture --list` with `.sherlo/scenes/coverage.md`; every line needs a scene or a reason. Then run `npx sherlo capture --all-scenes`.

<!-- /web -->
