<!-- scenes web -->

# Change a screen from comments

When the person wants the app itself changed from what the reviewers wrote:

1. Run `npx sherlo view --branch dev --json` and read the comments on the newest test of `dev` (name the branch the project merges into).
2. Offer the person two or three design options and let them pick.
3. Run `npx sherlo open --scene <id>` in the background, since it runs until you stop it, and make the change while they watch.
4. Stop the `open` command with Ctrl-C or a plain `kill`, never `kill -9`, so it can put things back as they were. Then capture the scene again, and push when they ask. The Sherlo workflow tests the main branch and pull requests that are not drafts; for any other push run `npx sherlo test`.
5. Run `npx sherlo view --branch <your branch> --wait`. It picks the newest test once, at the start, so check that it is the one of your push.
6. Hand over the link. The person approves; you do not.

If the change adds or removes a look, read "When the code changes" in references/what-to-test.md.
<!-- /scenes web -->
<!-- scenes -->

Edits to the screen reload in place; after an edit to a mock or a scene, stop `open` and run it again. On the page a person opened, they press Start again instead.
<!-- /scenes -->
<!-- web -->

For step 3 to follow edits of the app, start the project's dev server and name its address in `sherlo.config.json` as `web.devServer`, beside `web.site`. When its hot reload socket is on another port, name that too, as `web.hotReload` (`ws://...`). Without it the scene opens on the built site: build again after each change.
<!-- /web -->
