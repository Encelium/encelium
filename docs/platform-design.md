# Encelium on macOS, Linux, and the command line

Design the three experiences together around two actions. **Ask a question** gives an answer in chat. **Work in a folder** starts with a named project and ends with something the person can open, review, or export. Keep Encelus as the default model and put custom providers behind the same optional setting.

## Shared design

- Reuse the React renderer, themes, Arabic layout, model settings, the project panel, and review UI on both desktops. Share the model adapters and task events with the CLI.
- Draw the same three screens for each desktop before porting. Show Home with a recent project, a task waiting for a decision, and the completed files. Include compact and Arabic layouts. Use the receipt walkthrough as the common test project.
- Put folder selection, credentials, application paths, system menus, and shell handling behind platform adapters. Keep path checks at the tool boundary and give each platform an enforceable project boundary before enabling public folder work. Check symlinks, path case, cancellation, and review of multiple files on each platform.
- Use a separate profile on each machine. Treat shared chat history or settings across machines as a future product decision.

## macOS

The desktop preview builds on macOS with Node 24. From the repository root, run `npm ci` and then `npm run dist:mac -w @encelium/desktop`. The native packaging step produces `apps/desktop/release/Encelium-<version>-macOS-universal.dmg` for Apple silicon and Intel, with an Applications shortcut. The preview uses an ad-hoc signature for team testing. Public distribution still requires Developer ID signing and notarization.

The Mac preview stages project edits for review and supports chat, attachments and file previews. Windows PowerShell execution is unavailable. The macOS preview workflow mounts the finished disk image, verifies its signature and architecture, and launches the packaged window with a temporary profile.

- Start with an Apple silicon preview. Put the native traffic lights at top left, integrate the system menu, and use Command shortcuts such as ⌘N for a new chat and ⌘, for Settings. Keep the project sidebar and use Finder for opening folders and results.
- Prototype an app in a DMG and test a first launch and an upgrade from a signed build. Use Keychain-backed credential storage, Developer ID signing, and notarization for external distribution. [Apple notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution) · [Electron credential storage](https://www.electronjs.org/docs/latest/api/safe-storage)

## Linux

- Start with Ubuntu 24.04 LTS on GNOME, and cover both Wayland and X11 in the smoke test. Follow the system theme by default for a new Linux profile. Test fractional scaling, shortcuts, paste and drag, Arabic font fallback, and reopening the correct project in the file manager.
- Prototype a `.deb` package with a launcher entry and an application icon. Verify installs and upgrades from a fresh VM. Store saved credentials only when a supported keyring is available. Offer session-only credentials when it is unavailable. [Desktop Entry Specification](https://specifications.freedesktop.org/desktop-entry/latest/) · [Electron credential storage](https://www.electronjs.org/docs/latest/api/safe-storage)

## Command line

- Start with `encelium ask "How should I organize these receipts?"` for text-only answers and `encelium work --folder .` for interactive project sessions. Print the selected project before work starts. End by listing output paths and any decisions still open.
- Keep one-shot output pipe-friendly. Write answers to stdout and progress to stderr, support plain text and a documented JSON event mode, and stop cleanly on Ctrl+C. Exit with a clear status if a run requires input with no terminal attached. Keep action confirmation in interactive sessions.
- Design short help and empty states; support UTF-8 input and output, with plain unboxed results for terminals that handle mixed Arabic and Latin differently.

## Order and acceptance

1. Approve the macOS and Linux screen designs and the CLI transcript for the same sample project.
2. Isolate platform dependencies. Prove that chat mode offers no tools and that project mode has explicit folder selection and a verified boundary.
3. Build the macOS preview, then validate the Linux desktop paths and package. Build the CLI text-only path against the same provider and event interfaces, then add interactive folder work once the shared review and permission flow passes.
4. Promote each platform only after testing install, credential storage, connection, task resumption, review, output, cancellation, and uninstall on a fresh environment. Keep the website entries marked **Coming soon** until a usable build is published.
