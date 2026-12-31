<p align="center">
  <img src="icons/logo.svg" width="96" alt="">
</p>

<h1 align="center">browse for Zen</h1>

<p align="center">
  Let your AI agents use <a href="https://zen-browser.app">Zen</a>, one Space at a time, while you keep browsing.
</p>

<p align="center">
  <a href="https://github.com/JosueGalRe/browse-zen/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/JosueGalRe/browse-zen?label=release&color=f5a524"></a>
  <img alt="Zen Twilight" src="https://img.shields.io/badge/Zen-Twilight-f76f53">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=white">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-lightgrey">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.webp">
    <img src="docs/images/hero-light.webp" width="860" alt="Zen showing an article while agents work in two other tabs, marked with the browse logo: orange while working, blue while waiting for you. Next to it, the panel lists the agents' tabs, the Spaces they can use and two settings.">
  </picture>
</p>

[browse](https://github.com/anomalyco/browse) gives agents like OpenCode, Claude Code and Codex a real browser: your logins, your tabs, your extensions. This extension makes Zen one of the browsers they can use.

## What you get

- **They work behind you.** Agents open their own tabs in the background. Those stay awake, and your page stays where it is.
- **They can use a separate window.** Ask the agent to open its task in a new window. It keeps the accounts of the Space you chose.
- **A Space is a wall.** Agents only reach the Spaces you turn on, each with its own accounts. Several agents can work in different Spaces at once.
- **You can tell which tabs are theirs.** They carry the browse logo: orange while the agent works, blue when it waits for you, grey when idle.
- **You can take one back.** *Take back* in the panel takes a tab from the agent without closing it.
- **They call you when it's your turn.** For a login or a captcha you get a notification. Click it, do your part and press *Continue*.

## Which Space?

Name it when you ask:

| You say | The agent works in |
| --- | --- |
| *"In Zen, find me a flight to Lisbon"* | the Space with your `Personal` container, which is always on |
| *"In Zen Work, check my pull requests"* | the Space called Work, with the accounts of its own container |

## Install

You need macOS. Use browse 0.5.4 or later for background form input. Tested with Zen Twilight 1.29t and browse 0.5.4.

1. **Install browse**, which also adds it to your agents:

   ```sh
   curl -fsSL https://opencode.ai/browse/install | bash
   ```

2. **Let Zen install it.** In `about:config`, set `xpinstall.signatures.required` to `false` and `extensions.experiments.enabled` to `true`.
3. **Give your Space a container.** Add one called `Personal` in `about:preferences#containers`, then right-click the Space, choose *Set Profile* and pick it. Do the same for each Space you want agents to use, with any name.
4. **Install the extension.** Download `browse-zen.xpi` from the [latest release](https://github.com/JosueGalRe/browse-zen/releases/latest). In `about:addons`, open the gear menu and choose *Install Add-on From File*.

Then ask your agent: *"In Zen, open news.ycombinator.com and tell me the top story."*

## How it works

browse does the work: it's the program your agent talks to. You don't need its Chrome extension, and any agent that browse supports will do.

browse can also drive Zen on its own, through Firefox's remote control. This extension changes how that feels:

| | browse alone | With this extension |
| --- | --- | --- |
| To connect | Zen restarts | Nothing to restart |
| Agents reach | every container | only the Spaces you turn on |
| Tabs in the background | asleep | awake |
| When you switch Spaces | the agent loses its tab | it keeps working |

When an agent closes the last tab in its Space, browse may leave it on `about:blank` to keep the browser running. You can close the empty window.

## Before you install

> [!WARNING]
> While Zen is open, **any program on your computer can control the Spaces you turn on**, with the accounts signed in there. The ports have no password. They only listen on your computer, and web pages can't reach them.

It changes parts of Zen that aren't meant for extensions, so a Zen update can break it.

## License

[MIT](LICENSE). The logo is [browse's](https://github.com/anomalyco/browse), also [MIT](icons/LICENSE).

This is an unofficial project, not affiliated with OpenCode or Zen.
