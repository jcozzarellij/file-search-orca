# Live verification in Orca

The plugin folder `plugin/` loads into the running Orca as the dev plugin `local.file-search` (custom editor `search`, suffix `.orcasearch`).

`orca` is not on the PATH on Windows. Its CLI is `%LOCALAPPDATA%\Programs\orca\resources\bin\orca.cmd`: add that folder to PATH for the shell that runs `npm run check` (the scripts call `orca plugin ...`).

## Load and reload

- First load, or a manifest change that adds capabilities or changes commands: `orca plugin dev reload plugin --json` prints the grants and an `approveFlag` (`--approve ap1-…`). Approving grants access to the user's Orca: show the user the grants and get a yes before running it with `--approve`.
- Code edits need no approval: `orca plugin dev reload plugin --json` answers `"approval": "already-approved"`.
- `orca plugin dev unload plugin` removes it.

## What an agent checks alone

| Goal | Command |
| --- | --- |
| Open a search document in a tab | `orca file open <path to a .orcasearch inside the workspace> --worktree path:<workspace root> --focus` |
| Look at it | `orca plugin shot local.file-search --json`, then Read the PNG at `path` (`errors` lists what the frame logged) |
| Call a worker handler against the real host | `orca plugin dev request plugin ping --data '{}' --json` |
| Read logs | `orca plugin logs local.file-search --json` |

Only `console.warn`/`console.error` from the frame reach the logs (`console.log` does not). To trace something live, add `console.warn('[tag] …')`, reload, have the user act, read the logs, then remove the trace.

## What needs the user

Mouse and keyboard input into the tab (clicks, Ctrl+hover, Ctrl+click, arrows), the Ctrl+Shift+F shortcut, theme switching, and restarting Orca. Hand the user the matching items of `manual-qa.md` as a checklist.

## Install from a Git URL

`npm run release` (from a clean `main`) publishes `plugin/` as the `dist` branch. In Orca: Añadir plugin → Desde una URL de Git → `https://github.com/jcozzarellij/file-search-orca/tree/dist`.
