# Manual QA checklist for the search tab

Run in the real Orca on a throwaway workspace. Items marked ⏳ were never verified. Each ticket adds its section as it lands; this is the skeleton.

## Install (#2)
- [ ] `npm run release` publishes `dist`; "Añadir plugin → Desde una URL de Git" installs it and Orca lists `File Search` with its grants.
- [ ] ⏳ A `.orcasearch` file inside the workspace opens in the plugin's tab and the tab shows the workspace name.

## Open and close (#3)
- [ ] ⏳ Approving the plugin lists "Runs "Buscar en archivos" instead of Orca's own sidebar.search.toggle".
- [ ] ⏳ Ctrl+Shift+F opens the "Buscar en archivos" tab (`Buscar en archivos.orcasearch`) in under 2 s, from a terminal, a file editor and the tab itself.
- [ ] ⏳ The consulta field has focus, with the previous text selected; type, close, Ctrl+Shift+F again: the text is back, selected.
- [ ] ⏳ Pressed again with the tab open, it focuses the same tab (no second tab) and selects the field again, keeping the consulta typed since and its coincidencias (nothing is cleared or searched again).
- [ ] ⏳ After Ctrl+Shift+F the field shows the previous consulta selected, but the keys reach it only after a click in the tab: Orca focuses the tab, not the frame inside it, and a frame cannot take the keyboard focus by itself (`window.focus()` + `input.focus()` leave `document.hasFocus()` false; verified live).
- [ ] Esc closes only the menus of the tab (history, máscaras, Destinos); no Orca API closes an editor tab, so Ctrl+W or the tab's × close it (verified live).
- [ ] ⏳ Main checkout: the document is in `.git/file-search/`. Linked worktree and folder inside a repo: in `.file-search/`, and `git status` stays clean. Folder with no repo: `.file-search/`.
- [ ] ⏳ A WSL or SSH workspace shows a notice and opens no tab.
- [ ] ⏳ When the command fails (e.g. temporarily make `orca file open` fail in a dev copy by passing a bad `--worktree`), Ctrl+Shift+F opens Orca's own Search.
- [ ] ⏳ The plugin's page in Orca switches the replacement off: Ctrl+Shift+F opens Orca's own Search again; switching it back on restores the tab.

## Literal search and list (#4)
- [ ] ⏳ The empty field shows "Buscar en <workspace>"; an empty consulta leaves the list empty, with no message.
- [ ] ⏳ Typing `profesor/` in a big workspace: results update while typing (short wait), the status says "Buscando…" and then "N coincidencias en M archivos".
- [ ] ⏳ Typing fast never leaves an older answer on screen, and Task Manager shows no `rg.exe` left running after typing stops.
- [ ] ⏳ A consulta with more than 1000 coincidencias (e.g. `import`) shows "1000+ coincidencias en …" and Orca stays responsive.
- [ ] ⏳ A consulta with no coincidencias shows "Sin coincidencias".
- [ ] ⏳ Rows: the line without its indentation, every hit highlighted (readable in light and dark), and on the right folder, file name and `:line`; a minified file shows a trimmed line with `…`.
- [ ] ⏳ Files in `.gitignore` (`node_modules`, `venv`), binaries, anything under `.git` and the search document never appear; hidden files that git tracks (`.github/workflows/*.yml`, `.env.example`) do; paths with spaces, tildes and ñ show right.

## Query and modes
- [ ] ⏳ A search in progress is cancelled by further typing.
- [ ] ⏳ Cc, W and .* buttons (pressed = active) behave as in PyCharm: `Profesor` vs `profesor`, `profesor` not finding `profesores`, `render\(.*listado`; without .* `a.b(` is literal.
- [ ] ⏳ An invalid regex (`f(` with .*) shows "Expresión regular inválida «f(»: …" in red instead of an empty list.
- [ ] ⏳ Modes survive closing and reopening the tab and restarting Orca.
- [ ] ⏳ The plain arrows in the field move the selected coincidencia (as in PyCharm). **Alt+↓** opens the history of consultas under the field (most recent first, no repeats; it survives a restart); ↑/↓ move in it, Enter or a click searches that consulta (no file opens), Esc or Alt+↑ closes only the history, typing closes it.

## File mask (#7)
- [ ] ⏳ Checkbox, comma lists, `!` exclusions and the dropdown with frequent and recent masks.
- [ ] ⏳ The dropdown picks a mask with one click (turns the checkbox on and searches); Esc with the menu open closes only the menu, also when it was opened with the chevron or with the checkbox off (field disabled).
- [ ] ⏳ Checkbox, mask text and recents are remembered after closing and reopening the tab and after restarting Orca.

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
- [ ] ⏳ Light and dark themes: colours, dropdowns (máscaras, history, Destinos), notices, tooltips (a pill below the control, never cut by the frame edge).

## Vista previa (#9)
- [ ] ⏳ Debajo de la lista aparece la vista previa del archivo de la coincidencia seleccionada, con nombre y carpeta arriba; sigue a clic y flechas.
- [ ] ⏳ La línea de la coincidencia está resaltada y centrada, con números de línea y la fuente del editor de Orca.
- [ ] ⏳ Al desplazarse arriba o abajo se cargan más líneas sin saltos; en el principio y el final del archivo no pide más.
- [ ] ⏳ Doble clic en una línea abre el archivo en esa línea.
- [ ] ⏳ Se ve bien en los temas claro y oscuro; un archivo binario o muy grande muestra un aviso; sin resultados, la zona se oculta.

## Ctrl+clic en rutas (#10)
- [ ] ⏳ Con Ctrl pulsado, al pasar el ratón por `'docencia/listado.html'`, `{% static 'css/app.css' %}` o `"/config/settings.py"` en la vista previa, la ruta (sin comillas) se subraya y el cursor es una mano; al soltar Ctrl el subrayado desaparece. Pulsar Ctrl con el ratón quieto también subraya.
- [ ] ⏳ Ctrl+clic sobre un template, un estático o una ruta desde la raíz abre el archivo en una pestaña de Orca.
- [ ] ⏳ Una ruta con varios Destinos (`base.html` en varias carpetas `templates/`) muestra una lista pequeña junto al puntero con archivo, `:línea` y carpeta; flechas y Enter o clic abren uno; Esc o un clic fuera cierran solo la lista (la pestaña sigue abierta). La lista cabe en la pestaña cerca de los bordes.
- [ ] ⏳ Una ruta entre comillas con espacios (`'mis docs/año 1.html'`) se subraya entera y abre su archivo. «No se encontró ningún Destino para «…»», que desaparece solo.
- [ ] ⏳ Doble clic sin Ctrl sigue abriendo la línea; Ctrl+doble clic no abre la línea además del Destino.
- [ ] ⏳ El subrayado y la lista se leen bien en los temas claro y oscuro.

## Ctrl+clic en símbolos de Python (#11)
- [ ] ⏳ Con Ctrl pulsado, un símbolo de Python (`ProfesorView`, `paginador`) en la vista previa de un `.py` se subraya; Ctrl+clic sobre una clase importada (`from docencia.views import ProfesorView`) abre `docencia/views.py` con el cursor en la línea (y columna) del `class ProfesorView`.
- [ ] ⏳ En la vista previa de un archivo que no es `.py` (un template `.html`, un `.js`), Ctrl + hover no subraya identificadores: solo rutas entre comillas. uno no importado se busca en todos los `.py`: varios Destinos muestran la lista, ninguno muestra el aviso.
