# browse for Zen

A privileged Zen extension (`api.js` runs with the browser's own permissions) that lets browse drive Zen over WebDriver BiDi. It patches Firefox and Zen internals, so a Zen update can break it.

To read those internals, unzip them from `/Applications/Twilight.app/Contents/Resources`: `chrome/remote/*` in `omni.ja`, `modules/zen/*` in `browser/omni.ja`.

## Testing

Test in a copy of Zen, with its own profile, port and relay. Running `/Applications/Twilight.app/Contents/MacOS/zen` can start its updater.

- App: `cp -cR /Applications/Twilight.app <tmp>/ZenTest.app`, kept whole (deleting anything breaks its signature). Run its `zen` with `--no-remote --headless --profile <tmp>/profile` and no URL, which would open a little window.
- Profile: `containers.json` from the real one, the extension zipped as `extensions/browse-zen@josuegalre.xpi`, and in `user.js` `xpinstall.signatures.required` false, `extensions.experiments.enabled` true, `extensions.autoDisableScopes` 0, `extensions.startupScanScopes` 15.
- Port: the real Zen holds 9222. In the copy of `api.js`, set `PORT` to 9333 and patch `HttpServer.prototype._start` to turn 9222 into 9333. Change `SPACE_PORT` too.
- Relay: set `OPENCODE_BROWSER_HOME` and `OPENCODE_BROWSER_PORT` for both Zen and `browse`.
- Output: `Cu.printStderr`. A syntax error or a wrong module path in `api.js` shows up nowhere: run `node --check` first.

Cases that have broken before:

- Updating from the previous version once agents have used tabs: the old connection takes some 20 seconds to close.
- An agent's tab in a Space that isn't on screen.
- In a background tab, fill a field and click another. Check that `blur` and `change` fire once each. browse 0.5.4 handles focus over BiDi.
- `newWindow` from a background Space, then `windowOf` and a tab in the same group. Check all three share a window and the Space's container. Repeat with `OPENCODE_BROWSER_AGENT_WINDOW=separate` on the relay and no `newWindow`.
- Restarting Zen, and restarting the relay.

## Gotchas

- `gBrowser.tabs` only has the Space on screen. `gZenWorkspaces.allStoredTabs` has them all.
- Window numbers in `browse tabs` are local to each browser. To compare windows across Spaces, check Zen's window IDs and the tabs' `browsingContext.originAttributes.userContextId`.
- A session whose container is `null` reaches every container.
- RemoteAgent quits Zen when its port is taken.

## Releasing

1. Raise `version` in `manifest.json`.
2. `zip -qrFS browse-zen.xpi *.js *.css *.html *.json icons`
3. Commit, push, and `gh release create v<version> browse-zen.xpi`.
4. The user installs it: `about:addons`, gear menu, *Install Add-on From File*.
