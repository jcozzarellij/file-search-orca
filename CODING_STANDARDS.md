# Coding standards (read by the reviewer)

Mechanical rules live in `npm run check` (types, `check:spawn`, manifest, tests). These are the judgement calls a check cannot make. They come from bugs found only by hand in Orca (see `docs/orca-plugin/api.md`).

## Search tab (`plugin/editor/`)

- **Workspace-scoped state.** Anything that belongs to one workspace (query, selection, results) is keyed by workspace id; a late async result is written to the workspace that asked for it, not the one on screen.
- **Stable rows across events.** A click must not rebuild the DOM rows a following `dblclick` or focus depends on; update rows in place, or listen on the list container and resolve the row by `data-key`.
- **Fits the frame.** Dropdowns, lists of targets and dialogs stay fully inside the frame. Place them by their layout size (`offsetWidth`/`offsetHeight`): `getBoundingClientRect` reports the size mid entry animation, scaled down. A tooltip waits while a menu or dialog is open.
- **Shortcuts Orca does not own.** A new shortcut is checked against Orca's default bindings (see "Keyboard" in `docs/orca-plugin/api.md`) before assigning it.
- **No file content in `innerHTML`.** Search text, paths and previews are built from DOM nodes or `textContent`.

## Worker (`plugin/src/`)

- **Real process paths get a real test.** A handler that starts an external program has at least one test that runs the real executor (the real `rg.exe`, or a stand-in `.cmd` for the orca CLI on Windows), not only an injected fake. Reference: the `orca.cmd` test in `plugin/test/orca-cli.test.ts`.
- **Answers fit 1 MiB.** Trim long lines and cap the number of matches; a handler never returns an unbounded list.
- **Paths stay inside the workspace.** A handler that receives a path rejects one that resolves outside the workspace folder.
- **Expected failures are results.** No workspace, remote workspace, invalid regex or missing rg return `{ ok: false, error }`; only bugs throw.
- **Domain words.** Identifiers and UI use `GLOSSARY.md` terms (Pestaña de búsqueda, Consulta, Máscara de archivos, Coincidencia, Destino).
