# browse for Zen

Lets AI agents use [Zen](https://zen-browser.app) through [browse](https://github.com/anomalyco/browse), with your own accounts and without restarting the browser.

- **Background tabs.** Agents work in their own tabs, which stay awake while you use others.
- **Spaces.** Each Space with a container is a separate browser to browse, with its own accounts: `Zen Work` for a Space called Work. You turn each one on in the panel. The Space of the `Personal` container is always on.
- **Panel.** The toolbar button shows which tabs agents use. *Take back* takes one away without closing it.
- **Handoffs.** A notification when an agent needs you.

## Security

While Zen is open, any program on this computer can control the Spaces you turn on: the ports (9222, and 9300 plus the container's number) ask for no password. They only listen on this computer, and web pages can't reach them.

## Install

You need macOS, browse in `~/.local/bin`, and a container called `Personal`. Tested with Zen Twilight 1.26 and browse 0.3.1.

1. In `about:config`, set `xpinstall.signatures.required` to `false` and `extensions.experiments.enabled` to `true`.
2. Download `browse-zen.xpi` from [Releases](../../releases).
3. In `about:addons`, open the gear menu and choose *Install Add-on From File*.

After an update, agents can use Zen again in about 20 seconds.

The logo is [browse](https://github.com/anomalyco/browse)'s, under the MIT License.
