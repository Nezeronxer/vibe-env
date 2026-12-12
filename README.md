# <img src="ui/icons/nightshift.svg" width="36" height="36" alt=""> Nightshift 2.0

[Русская версия](README.ru.md)

**Nightshift runs your coding agents on the desktop.** Open a project, describe a task in chat and review changes before merging them into the main branch.

[Download Nightshift](https://github.com/Nezeronxer/vibe-env/releases/latest) · [Release history](CHANGELOG.md) · [Install](#install) · [Build from source](#build-from-source)

## Quick start

1. Open Nightshift. Choose a folder, drop one into the window, select **Create project**, or choose **From GitHub**. A new project needs just a name. Nightshift creates a folder under `~/Projects`, a Git repository and its initial commit. Import requires GitHub CLI.
2. If no agent is ready, choose one and complete installation or sign-in in the terminal. Return to Nightshift and use **Check again** if needed. Your project stays selected.
3. Ask a question in chat, such as “How do I run this project?” Enter sends it and Shift+Enter adds a line. The examples insert text for you to edit.
4. For a separate session, choose **New agent**, check the project and describe your task. Your first launch with a project defaults to a separate Git copy. Working directly in the folder edits your files immediately. Nightshift remembers your choice after launch.
5. Click **Start** or press ⌘Enter on Mac or Ctrl+Enter on Windows and Linux. **Model and more actions** contains the advanced options. Esc keeps this project’s launch draft until the window closes.
6. Open **Changes** or click **Review changes** below the terminal output when the agent finishes. Check the edits and confirm the merge from the separate copy when ready. Jump to the next waiting agent with ⌘J on Mac or Ctrl+J on Windows and Linux. In the terminal on Windows and Linux use Ctrl+Shift+J.

![Choose a project and agent in Nightshift 2.0](docs/screenshots/2.0-start-en.png)

## What's new in 2.0.1

**Pinned projects.** Select the star next to a project to keep it at the top of the project menu and agent launcher. When you have four or more projects, search by name or path.

![Pinned projects and search](docs/screenshots/2.0-projects-en.png)

**Reusable tasks.** In **New agent**, type a task and choose **My tasks → Save template**. Each project can have up to 20 templates on this device. Select a template to append it to your draft, edit it and start the agent when ready. If you delete a template by accident, choose **Undo**.

The same list shows the last eight distinct tasks you launched in this project during the current window session. Reloading the window clears the recent list and keeps your saved templates.

![Templates in the agent launcher](docs/screenshots/2.0-templates-en.png)

**Updates.** Nightshift checks that an agent update is newer than the installed version. If you dismiss a Nightshift update, its release link stays available in **About**.

## What it looks like

The welcome screen, New agent, Changes, Swarm and GitHub import use demo data.
Other examples show the local `bukva` project.

**An agent finished a task in its own copy of the project.** On the left the agent feed with previews and states, on the
right its terminal: 37 tests pass, your folder untouched.

![An agent finished a task in its own copy](docs/screenshots/01-agent-in-project.png)

**New agent.** Choose your project and agent. Check where edits will go and expand model settings if needed.

![Start in a separate copy](docs/screenshots/2.0-launch-en.png)

**Review changes.** Select a file to see its edits. With multiple files in **Changes**, press ⌘F on Mac or Ctrl+F on Windows and Linux to search by path. Try `tests cursor`. Use the arrow keys to switch files and Esc to clear the search. Turn on line wrapping or copy the selected file's diff.

The filter only changes the view. **Merge into main** merges all edits from the separate copy after you confirm, including files hidden by the filter. The button uses your project's base branch name.

![Changed files and selected diff](docs/screenshots/2.0-changes-en.png)

**GitHub panel.** The project's branches with three agent merges and open pull requests next to the chat.

![Chat and the GitHub panel with branches](docs/screenshots/04-github-panel.png)

**A project from GitHub.** Sign in once through GitHub CLI, pick one of your repositories or paste any public one - it
becomes a project in `~/Projects`.

![The "Project from GitHub" dialog](docs/screenshots/05-from-github.png)

**Swarm.** Several agents on one task: a race of three variants, the reviewer picks the best, scores and tests shown.

![Swarm: a race of three variants](docs/screenshots/06-swarm.png)

**Catalog of skills, MCP servers and mods.** Description and license from the skill itself, installed into the agent you choose.

![Catalog: the pdf skill card](docs/screenshots/07-catalog.png)

## How chat tasks work

You can ask a question in chat or give the agent a coding task. These steps describe an automated chat task. With **New agent**, you work in the terminal and confirm the merge from the separate copy yourself.

1. **Ask.** In the chat of an environment you ask the model a question, or write "Do ..." and it becomes a task in the same feed.
2. **Plan.** A planner writes the plan, a critic attacks it (roles are separate runs of the same environment, each with its own model).
3. **Tests first.** A test author writes failing tests that define "done".
4. **Code.** The executor works in its own git copy (`ns/*` branch) until the tests pass.
5. **Gates and review.** Your project's checks run, then an independent reviewer reads the diff. Up to 3 review rounds.
6. **Merge.** One squashed commit goes into `main` (or a pull request, per project setting). A failed merge check is retried after a fresh rebase; a conflict goes to a dedicated integrator run.

You are called (system notification with a sound, a mark on the environment icon) in three cases: the agent needs
a decision only you can make, the task failed after all attempts, or it asks permission to push. Any finished
task can be undone with one button; one key freezes all agents. The "Quality" switch adds extra prompt-improving
and verification steps; "Swarm" puts several agents on one task (race, split into parts, or council; 2 to 5).

## How it differs

From a survey of 25 comparable products (2026-10-21, notes in the repository's research files):

- Most of them show diffs and wait for you. We did not find one on the desktop that chains tests, self-check,
  independent review and auto-merge before calling a human.
- A git worktree is not a sandbox. Nightshift turns the sandbox on by default where the CLI offers one
  (Claude Code) and tells you plainly which environments run without technical limits.
- Continuing after a usage-limit reset exists in Claude Code Desktop; the products we looked at do not switch
  to another model on a limit. Nightshift falls back to another model **of the same environment**.
- Local-first: data is plain files, no telemetry, no server of our own (as in Backlog.md and Paseo).
- Linux is a first-class target, which is a weak spot for most of them.

Ideas we took from others: git worktree per task (everyone), several CLIs behind adapters (Claude Squad,
Superset, Orca), `.worktreeinclude`-style copying of `.env` (Claude Code Desktop), one-command tasks from chat
(Emdash, Terragon), merge queue with a fresh agent for conflicts (Gas Town), limit reset time on screen (Orca).

## Supported environments

"Verified" means the flags and output formats were checked against the real CLI on a development machine.
"Documentation" means they were taken from the vendor's docs only and have not been run.

| Environment | Status | Sandbox and push block |
|---|---|---|
| Claude Code | verified | sandbox on, push / remote / sudo denied by flags |
| opencode | verified | none enforced by the app |
| Qwen Code | verified | none enforced by the app |
| Codex | documentation | none enforced by the app |
| Gemini CLI | documentation | none enforced by the app |
| Cursor | documentation (the binary name `agent` is not confirmed) | none enforced by the app |
| Your own command | n/a | none enforced by the app |

Environments without technical limits are held to their working copy by instructions only; the app warns
you once before the first task. Environments never mix: a reviewer, a fallback model and every swarm member
belong to the environment of the task.

Not confirmed even for the verified ones: usage limits are shown only for Claude Code (5-hour and weekly windows,
from the CLI's own events); for the others the app says "no data" rather than guessing. Read-only flags of
opencode and Qwen Code are unconfirmed, so read-only roles run in a throw-away copy. Model lists for Claude Code,
Gemini CLI and Qwen Code are a built-in hint list (from vendor docs, not checked against the CLIs) plus "custom model".

## Limits

- Per task and per day cost budgets (defaults: 5 and 40 USD, configurable). The task budget is passed to Claude Code as `--max-budget-usd`.
- On a usage limit the task waits for the reset or continues on the fallback model of the same environment.
- A night window setting (default 23:00-08:00) and a "While you were away" summary of what happened while you were gone.
- Parallel tasks: 3 by default.

## Moving your setup ("Kits")

Install the app and your own agent CLIs and they work with their own folders as before. To hand your setup
to another machine or person, export a **kit** (skills, rules, hooks, MCP servers, subagents) as a folder, a zip
or a git repository, and **Import** it on the other side.

- A kit installs only into its own environment (a Claude Code kit does not go into Codex).
- Secrets do not travel: you enter them yourself; they are stored in the system keyring.
- Hooks, MCP servers, skills with scripts and settings that run programs are installed **switched off**; you enable them one by one.
- A snapshot is taken before every install, so one click rolls it back.
- Cursor kit groups are unavailable until its layout is verified (skills of Codex, Gemini and Qwen, and Codex subagents, are flagged "layout not verified" too).

## Security

Details and the audit map: [`docs/security.md`](docs/security.md).

- Work happens in a separate git copy; the app never force-pushes, never `reset --hard`s your branches, deletes only `ns/*` branches, and updates your working copy only by fast-forward on a clean base branch.
- `.env*`, keys and `~/.ssh` are never committed.
- Text from tasks, files, diffs and foreign kits is passed to agents as marked data, not instructions.
- The app has no telemetry and no endpoint of its own. Outbound traffic: your agent CLIs, git/gh, and a kit download from a link you gave.
- Windows allow only the minimum Tauri capabilities and a CSP without external sources.
- Environments other than Claude Code run without technical restrictions (see above).

## Meet Clawd

Clawd was born as a pixel on the Claude Code splash screen - nine dots wide, five tall. By day he sat still while people typed. At night, when everyone went to bed, he noticed the terminals stayed on: agents kept working and nobody watched over them. So Clawd took the night shift. He runs between tabs, taps along with whoever is writing code, jumps when a task lands in main, and waves when it cannot go on without you. They say he has never slept on duty - only when you pause everything yourself.

He lives in the corner right of the tabs and does what the agents do: types during an edit, runs during a command, waves when a task needs you, jumps for two seconds when one lands in main. Click him to see what he is doing in words. Settings → Basics → Clawd: animated, still or hidden; `?fps=1` shows his frame counter. How he works: [docs/clawd.md](docs/clawd.md).

## Add your own environment

- **A custom command** (no code): add a custom environment in Settings. The command template gets the placeholders `{prompt}`, `{cwd}` and `{session}`; they reach the command as safe positional arguments, never pasted into a shell string. Output is text, exit code 0 means success; a limit message is looked for in the last 5 lines.
- **An adapter** (Rust): implement the `Adapter` trait in `core/src/agent/` next to the existing ones (Claude, Codex, Gemini, opencode, Cursor, Qwen) and add it to `adapters()`. Mark any flag you could not run yourself as unverified. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Install

Open the [latest release](https://github.com/Nezeronxer/vibe-env/releases/latest) and choose one installer for your system under **Assets**. Nightshift needs Git and at least one agent. It shows setup commands on first launch. GitHub import also needs GitHub CLI.

| System | File name ending | Install |
|---|---|---|
| Windows 10 and 11, x64 | `_x64-setup.exe` | Run the per-user installer. It downloads WebView2 if needed |
| macOS, Apple silicon and Intel | `_universal.dmg` | Drag Nightshift to Applications |
| Debian and Ubuntu | `_amd64.deb` or `_arm64.deb` | Open with the package installer or run `sudo apt install ./filename.deb` |
| Fedora and other RPM systems | `.x86_64.rpm` or `.aarch64.rpm` | Use your package manager, e.g. `sudo dnf install ./filename.rpm` on Fedora |
| Other Linux distributions | `_amd64.AppImage` or `_aarch64.AppImage` | Mark the file as executable and open it |

On Linux, use `uname -m` to check your architecture. For `x86_64`, choose `amd64` or `x86_64`. For `aarch64`, choose `arm64` or `aarch64`.

The Windows installer is unsigned. The macOS build is not notarized by Apple. Your system may show a warning. Verify the source of the download and compare its checksum with `SHA256SUMS`.

On macOS and Linux, the [installer script](scripts/install.sh) selects the **latest published** GitHub release and verifies its SHA‑256. Preview the selected file with `sh scripts/install.sh --dry-run`. For DEB and RPM, it saves the package to Downloads and prints the command for installation.

**Linux runtime libraries.** `.deb` and `.rpm` declare them. For the AppImage on a minimal system install
WebKitGTK 4.1 and an appindicator library:

| Distribution | Packages |
|---|---|
| Debian, Ubuntu | `libwebkit2gtk-4.1-0 libayatana-appindicator3-1` |
| Fedora | `webkit2gtk4.1 libappindicator-gtk3` |
| Arch | `webkit2gtk-4.1 libayatana-appindicator` (a PKGBUILD is in [`app/installer/aur/`](app/installer/aur/PKGBUILD)) |

You also need git, and the agent CLIs you want to use (Nightshift runs them, it does not ship them).

## Build from source

Requirements: stable Rust (cargo 1.96 or newer), git, the Tauri CLI (`cargo install tauri-cli --version "^2"`).
On Debian/Ubuntu also: `build-essential pkg-config libssl-dev libxdo-dev librsvg2-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev`.
To include notification audio in the AppImage, install `patchelf gstreamer1.0-plugins-base gstreamer1.0-plugins-good` on the build machine.

```sh
cargo test --workspace --locked    # macOS and Linux
cargo test -p nightshift-core --lib --test platform_smoke --locked  # Windows
cargo build -p nightshift-app --locked
cd app
cargo tauri dev                   # run in development
cargo tauri build                 # installers in target/release/bundle/
```

`ui/` is plain HTML, CSS and JavaScript with no bundler. Quick UI checks without a window: `node scripts/ui-selftest.js`.
See `.github/workflows/ci.yml` for tests across all three platforms. On a `v*` tag, `.github/workflows/release.yml` checks the version, builds installers and creates a draft release.
To sign macOS builds later, set the repository secrets named in `release.yml`.

## Not done yet, and out of scope

Not finished:

- Linux window tests use a virtual display. Tray and global shortcut behavior depends on your desktop environment.
- Chat reply queue and "waiting for limit" live in memory: after a restart use Retry. There is no model-fallback chain for a rejected model in chat.
- In a swarm a usage limit pauses the whole task, not one lane. Best-of-N for risky tasks is not built.
- Protection against sending the same chat message twice lives in memory: after a restart repeating it creates a second chat.
- On macOS a blocked-notifications warning rarely arrives.
- Codex, Gemini CLI and Cursor have never been run against this app (see the table above).
- The thinking level is set for Claude Code and Codex; opencode's depends on the model and cannot be set in its terminal.

Nightshift 2.0 runs on Windows, macOS and Linux. Each agent tab has a built-in terminal. Use the Changes panel to review diffs and open the project in your editor to make manual edits.

This version does not include mobile or web clients, containers, starting tasks from the command line, translating kits between environments, estimating undisclosed limits or Flatpak packages.

## Trademarks and licenses

Trademarks belong to their owners and are used only to identify compatible products.
Sources and terms of every logo: [`docs/icons-sources.md`](docs/icons-sources.md).

Released under the [MIT License](LICENSE). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md).
