# Manual QA checklist for the search tab

Run in the real Orca on a throwaway workspace. Items marked ⏳ were never verified. Each ticket adds its section as it lands; this is the skeleton.

## Install (#2)
- [ ] `npm run release` publishes `dist`; "Añadir plugin → Desde una URL de Git" installs it and Orca lists `File Search` with its grants.
- [ ] ⏳ A `.orcasearch` file inside the workspace opens in the plugin's tab and the tab shows the workspace name.

## Open and close
- [ ] ⏳ Ctrl+Shift+F opens the "Buscar" tab; pressed again it focuses the same tab.
- [ ] ⏳ The query field has focus, with the previous text selected.
- [ ] ⏳ Esc and the tab's × close it. If the plugin fails, Orca's own search opens.

## Query and modes
- [ ] ⏳ Results update while typing; a search in progress is cancelled by further typing.
- [ ] ⏳ Cc, W and .* behave as in PyCharm; an invalid regex shows a message; modes are remembered.

## File mask
- [ ] ⏳ Checkbox, comma lists, `!` exclusions and the dropdown with frequent and recent masks.

## Results and preview
- [ ] ⏳ Header counts ("N coincidencias en M archivos", "1000+"), highlighted match, path and line on the right.
- [ ] ⏳ Arrows, click, double click and Enter (opens the file at the line and column), "Buscando…" and "Sin coincidencias" states.
- [ ] ⏳ Preview: line numbers, centered highlighted line, scroll for more context, Orca's editor font.

## Ctrl+click
- [ ] ⏳ Ctrl + hover underlines template, static and Python symbols; Ctrl+click opens the target; several targets show a list; no target shows a notice.

## Environment
- [ ] ⏳ Same behaviour in a linked worktree, the main checkout and a non-git folder workspace; a WSL or SSH workspace shows a notice.
- [ ] ⏳ The search document never shows in results or in `git status`.

## Theme
- [ ] ⏳ Light and dark themes: colours, dropdowns, dialogs, toasts, tooltips.
