# Encelium CLI

Open PowerShell or Windows Terminal at the repository root and run:

```powershell
.\encelium.cmd
```

The launcher builds the CLI on first use. If this is a fresh checkout, run `npm.cmd ci` first to install the workspace dependencies. The CLI requires Node 22 or newer.

The launcher opens a full-screen terminal workspace in the current project. Type a request or try `Explain @README`, select the file, then press Enter to send. On your first request, the gateway asks for your invite code in a hidden field. Use `/ask` for a conversation without project tools. Use `/work "C:\path\to\project"` to work in another folder.

| While working | Control |
| --- | --- |
| Find an action by name | Ctrl+P, or type `/` |
| Search saved conversations | Ctrl+O |
| Insert a project file path | Type `@`, narrow the list, then Tab or Enter |
| Read a file inside the terminal | `/files`, then choose a file |
| Run a local project check | `/check`, choose a package.json script, inspect the command and confirm |
| Write a multiline request | Alt+Enter or Ctrl+J, or paste from the clipboard in a terminal with bracketed paste |
| Send a follow-up after the current turn | Type during the response and press Enter. Up on an empty composer takes it back for editing. |
| Interrupt a request or dismiss a picker | Esc |
| Read earlier messages or page through a diff | PgUp and PgDn |
| Switch providers or models | `/provider` or `/models` |
| Leave the workspace | `/quit` |

Proposed edits open in a line-by-line review. Use the arrow keys to choose **Apply this change** and press Enter, or return to the conversation with the draft intact. `/review` reopens it. `/rewind` lets you inspect and restore the last applied batch. A pending review holds a queued follow-up in the composer for you.

After applying an edit, `/check` can run the project's npm test, typecheck, lint or check script. Output streams in the terminal. Esc interrupts the script. Select **Use output in next message** to put the result in your composer for editing before you send it.

To build and start directly on any supported Node environment:

```sh
npm run build -w @encelium/cli
node apps/cli/dist/encelium.mjs
```

The same entry point supports scripts and an offline `demo` mode. To make the `encelium` command available from other folders, install the built workspace with `npm install --global ./apps/cli`.

```sh
encelium ask "What does this error mean?"
encelium work --folder . --session receipts "Draft a CSV from these receipts"
encelium work --session receipts
encelium sessions
```

For scripts, set `ENCELIUM_INVITE_CODE` to use the Encelium gateway. For another model, use `--base-url` and `--model`, and set `ENCELIUM_API_KEY` when needed. Add `--provider anthropic` for Anthropic-compatible endpoints. Inside the workspace, use `/provider`, `/models`, `/model ID`, and `/connect` to change connections. The workspace keeps credentials entered with `/connect` in memory. Saved sessions contain the chat and file drafts under `~/.encelium-cli`, or under `ENCELIUM_CLI_HOME` if set.

The steam glyph changes between Thinking and Doing. Wide terminals show the session, model endpoint and current plan beside the conversation. Narrow terminals use the same composer and show plan updates in the transcript. `NO_COLOR` turns off color and animation. `--plain` uses the inline interface and native scrollback. `--lang ar` requests Arabic replies.

In a local interactive terminal, sending a request or running an approved project check also shows the desktop app’s animated vapor icon above the lower-right edge of your work area. It lets clicks through, leaves keyboard focus in your terminal, and disappears while you answer a question or review files. The full chat app can stay closed. Run `encelium demo` to preview the animation offline. Use `--no-desktop-indicator` to keep the vapor in the terminal. Plain mode, redirected output, and SSH sessions skip the desktop window. The indicator uses the optional Electron runtime included with a normal installation.

Work supports project file reads and reviewed text edits. `/status` shows model, token usage and model time for this visit to the session. `/discard` clears an unapplied draft. In the inline interface, enter file numbers to inspect a diff and type `apply` or `rewind` to confirm.

In the inline interface, use `/paste` for multiline requests and enter `/send` on its own line when ready. Ctrl+C cancels the current request or edit prompt.

When redirected, plain stdout contains the final answer. With `--json`, stdout contains one JSON event per line, including the final `result` and any `review-ready` event. Status and interactive prompts are separate. Exit code `3` indicates that the model needs an answer or a draft needs review. Reopen a saved draft from an interactive terminal. Ctrl+C stops a script run with exit code `130`.
