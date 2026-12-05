<div align="center">

<img src="apps/desktop/build/icon.png" width="72" height="72" alt="" />

# Encelium

An English and Arabic workspace for getting things done with files.
Use Encelus with an invite code, or connect your own model.

[Website](https://encelium.space) · [Releases](https://github.com/Encelium/encelium/releases) · [CLI guide](apps/cli/README.md) · [MIT license](LICENSE)

</div>

## Choose your workspace

| Platform | Get started |
| --- | --- |
| Windows 10 or 11, x64 | Open the [beta release](https://github.com/Encelium/encelium/releases/tag/v0.1.2), download `Encelium-Setup-0.1.2.exe`, and run it. The installer includes the runtime. |
| macOS preview | The same release includes a universal disk image for Apple silicon and Intel. The preview uses project review for file edits. |
| Terminal | Follow the [CLI guide](apps/cli/README.md) to start an interactive session, choose a folder, or try the offline demo. |

In the desktop app, enter your Encelus invite code in **Settings**, or choose your own provider under **Settings → Advanced**.

## A task from start to finish

<img src="apps/web/public/examples/receipts/review.webp" alt="Encelium reviewing changes to a receipt project before they are applied" width="800" />

In the [receipt walkthrough](apps/web/public/examples/receipts/), four sample receipts become a CSV and a short handoff. **Review changes** lets you inspect proposed text edits and choose which files to apply. **Rewind** restores file changes that Encelium recorded.

**Windows beta permissions.** Outside Review mode, file tools can reach beyond the selected project. Some commands can run with your Windows account without an individual confirmation, including during the opening turn. When configured, the gateway can supply startup instructions on that turn. Shell changes are outside Rewind’s coverage.

## Develop locally

Use Node.js 24 and npm from the repository root.

```sh
npm ci
npm run app
```

Run `npm run site` for the website and `npm run typecheck` to check the workspaces. On Windows, [Start Encelium (dev).cmd](<Start Encelium (dev).cmd>) launches the desktop development app.

## Repository guide

| Code | Purpose |
| --- | --- |
| [Desktop](apps/desktop/) · [CLI](apps/cli/) | Electron and terminal clients |
| [Agent core](packages/agent-core/) · [UI](packages/ui/) | Model adapters, task execution, and shared interface components |
| [Gateway](services/gateway/README.md) · [Auth simulator](services/auth-sim/README.md) | Model routing, invite codes, quotas, and local sign-in testing |
| [Website](apps/web/) · [Deployment guide](docs/website-deploy.md) | The bilingual product site and deployment instructions |

Maintainers can also find the [model integration checklist](docs/model-integration.md), [quota and login settings](docs/quota-and-login-handles.md), and [platform plans](docs/platform-design.md).

Contributions are welcome through [issues](https://github.com/Encelium/encelium/issues) and pull requests. Encelium is distributed under the [MIT license](LICENSE).
