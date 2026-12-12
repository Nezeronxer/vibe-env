# Contributing

Thanks for looking. Keep changes small and tested.

## Set up

Requirements: stable Rust (cargo 1.96 or newer), git, and on Linux the Tauri 2 libraries listed in the
README. No Node toolchain: `ui/` is plain HTML/CSS/JS without a bundler.

```sh
cargo test -p nightshift-core     # core tests
cargo build -p nightshift-app     # the window app (also validates app/tauri.conf.json)
node scripts/ui-selftest.js       # UI logic checks, no window needed
cd app && cargo tauri dev         # run the app
```

## Desktop regression checks

Run `node scripts/check-version.js v2.0.1` to validate the proposed tag and all package versions.
Run `node scripts/change-filter.test.js` for file matching and `node scripts/icons.test.js` for desktop icons.
To refresh the native icons after editing `ui/icons/nightshift.svg`, run `sh scripts/build-icons.sh`
with `rsvg-convert` and Tauri CLI 2 available. Set `TAURI_CLI` to the CLI executable if needed.
On macOS or Linux, `sh scripts/install-test.sh` exercises package selection offline.
With Playwright installed outside the project, point `NS_PLAYWRIGHT` to its module directory and run
`node scripts/quick-start.test.js`. Set `NS_ENGINE=webkit` to repeat with WebKit. Chromium is the default.
Set `NS_EXECUTABLE` for a custom test engine path. The suite uses a local mock and an ephemeral loopback port.
It covers creating and importing projects, choosing an agent, setup recovery, keyboard focus, per-project drafts,
small windows, retrying an agent launch, project pins, task templates, diff tools and update notifications.
The longer `scripts/ui-selftest.js` suite also runs rendered checks
when `NS_PLAYWRIGHT` is set.

## Rules

- `core` is a library without Tauri. Do not add dependencies without a reason in the PR text.
- External processes go through `std::process::Command`; no `sh -c` with pasted data.
- Identifiers and comments are English. Strings for people live in the dictionaries
  `ui/i18n.js` and `ui/i18n-v2.js` (ru and en); core reports short English keys, the UI translates.
- No secrets, no personal data, no telemetry, no own server endpoints.
- A new agent environment is an adapter in `core/src/agent/`; mark every flag you could not run
  yourself as unverified (see how existing adapters do it).
- Vendor logos: add the file to `ui/icons/` and its source and terms to `docs/icons-sources.md`.
  SVG must have no scripts, no external links, no `foreignObject`.

## Pull requests

One topic per PR, tests for new logic, `cargo test --workspace` green. By contributing you agree your
work is released under the MIT license (see `LICENSE`).

## Release checklist

- Check the installer metadata, README files, changelog, license, [security notes](docs/security.md) and [icon sources](docs/icons-sources.md). Review changes for credentials and personal information.
- Run the CI workflow on Windows, macOS and Linux. Match the Git tag to the version in the application and both Cargo packages.
- Inspect the draft created by the release workflow. Check each architecture, the Windows installation test and the Linux launch tests.
- Verify the installer hashes in SHA256SUMS before publishing the draft. Check that the installer can select and verify the published files.
