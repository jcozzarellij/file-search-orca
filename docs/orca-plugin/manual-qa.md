# Manual QA checklist for the search tab

Run in the real Orca on a throwaway workspace. Items marked ⏳ were never verified. Each ticket adds its section as it lands; this is the skeleton.

## Install (#2)
- [ ] `npm run release` publishes `dist`; "Añadir plugin → Desde una URL de Git" installs it and Orca lists `File Search` with its grants.
- [ ] ⏳ A `.orcasearch` file inside the workspace opens in the plugin's tab and the tab shows the workspace name.

## Open and close (#3)
- [ ] ⏳ Approving the plugin lists "Runs "Buscar en archivos" instead of Orca's own sidebar.search.toggle".
- [ ] ⏳ Ctrl+Shift+F opens the "Buscar en archivos" tab (`Buscar en archivos.orcasearch`) in under 2 s (with `editor.open`, well under 300 ms), from a terminal, a file editor and the tab itself; with the tab open in the background, Ctrl+Shift+F brings it to the front (`editor.open` activates it, as a click in the explorer does).
- [ ] ⏳ The consulta field has focus, with the previous text selected; type, close, Ctrl+Shift+F again: the text is back, selected.
- [ ] ⏳ Pressed again with the tab open, it focuses the same tab (no second tab) and selects the field again, keeping the consulta typed since and its coincidencias (nothing is cleared or searched again).
- [ ] ⏳ After Ctrl+Shift+F the field shows the previous consulta selected, but the keys reach it only after a click in the tab: Orca focuses the tab, not the frame inside it, and a frame cannot take the keyboard focus by itself (`window.focus()` + `input.focus()` leave `document.hasFocus()` false; verified live).
- [ ] Esc closes only the menus of the tab (history, selector de tipos, Destinos); no Orca API closes an editor tab, so Ctrl+W or the tab's × close it (verified live).
- [ ] ⏳ A workspace that still has the old `Buscar.orcasearch` next to it: the first Ctrl+Shift+F keeps its modes (Aa / ab / .*) in `Buscar en archivos.orcasearch` and the old file is gone.
- [ ] ⏳ Main checkout: the document is in `.git/file-search/`. Linked worktree and folder inside a repo: in `.file-search/`, and `git status` stays clean. Folder with no repo: `.file-search/`.
- [ ] ⏳ A WSL or SSH workspace shows a notice and opens no tab.
- [ ] ⏳ When the command fails (e.g. temporarily make `editor.open` fail in a dev copy by passing a bad `workspaceId`), Ctrl+Shift+F opens Orca's own Search.
- [ ] ⏳ The plugin's page in Orca switches the replacement off: Ctrl+Shift+F opens Orca's own Search again; switching it back on restores the tab.

## Literal search and list (#4)
- [ ] ⏳ The empty field shows "Buscar en <workspace>"; an empty consulta leaves the list empty, with no message.
- [ ] ⏳ Typing `profesor/` in a big workspace: results update while typing (short wait), the status says "Buscando…" and then "N coincidencias en M archivos".
- [ ] ⏳ Typing fast never leaves an older answer on screen, and Task Manager shows no `rg.exe` left running after typing stops.
- [ ] ⏳ A consulta with more than 1000 coincidencias (e.g. `import`) shows "1000+ coincidencias en …" and Orca stays responsive.
- [ ] ⏳ A consulta with no coincidencias shows "Sin coincidencias".
- [ ] ⏳ Coincidencia rows: line number in grey, then the line without its indentation in the editor's font, every hit highlighted (readable in light and dark); a minified file shows a trimmed line with `…`.
- [ ] ⏳ Files in `.gitignore` (`node_modules`, `venv`), binaries, anything under `.git` and the search document never appear; hidden files that git tracks (`.github/workflows/*.yml`, `.env.example`) do; paths with spaces, tildes and ñ show right.

## Query and modes
- [ ] ⏳ A search in progress is cancelled by further typing.
- [ ] ⏳ Aa (Cc), ab (W) and .* buttons inside the field (pressed = active) behave as in PyCharm: `Profesor` vs `profesor`, `profesor` not finding `profesores`, `render\(.*listado`; without .* `a.b(` is literal.
- [ ] ⏳ An invalid regex (`f(` with .*) shows "Expresión regular inválida «f(»: …" in red instead of an empty list.
- [ ] ⏳ Modes survive closing and reopening the tab and restarting Orca.
- [ ] ⏳ The plain arrows in the field move the selected coincidencia (as in PyCharm). **Alt+↓** opens the history of consultas under the field (most recent first, no repeats; it survives a restart); ↑/↓ move in it, Enter or a click searches that consulta (no file opens), Esc or Alt+↑ closes only the history, typing closes it.

## Selector de tipos
- [ ] ⏳ At the end of the field, after a separator: «Todos» without a filter; with types, the first type's icon and extension and «+N»; only Personalizada, its text cut with `…`. With any filter the button stays in the primary colour, also after closing the tab or in another workspace (the filter is global). Its tooltip lists the whole filter.
- [ ] ⏳ The menu's «Todos los archivos» reads «sin filtro» on its right; nothing else in the menu says «sin filtro».
- [ ] ⏳ A click opens the menu aligned with the field's right edge, with a short scale-in; it fits the frame (scrolls when the tab is short, opens above when there is no room below). Esc, a click outside or the button close it, and the focus goes back to the field.
- [ ] ⏳ The menu, in order: Todos los archivos, the workspace's tipos de archivo by number of files (at most 10 and «Más tipos…», which shows the rest in place), Excluir: Archivos minificados (checked by default), Recientes (if any) and Personalizada… with its field inside the menu.
- [ ] ⏳ Counts: with a consulta, coincidencias of each type («20»); types with 0 dimmed but checkable; with a truncated search («1000+»), «≥ N» and never dimmed (also «≥ 0»); without a consulta, the number of files. Before `fileTypes` answers, the 8 known groups show without numbers.
- [ ] ⏳ Checking a type filters the list at once without closing the menu (no new search when the base was complete); with a truncated base a second search runs and the status shows «Buscando…» meanwhile; checking several types shows them all.
- [ ] ⏳ Keyboard in the menu: ↑/↓ move (skipping titles), Space or Enter check, Enter on Personalizada focuses its field; in the field ↑/↓ leave it, Enter keeps the text in Recientes. Enter in the menu never opens a coincidencia.
- [ ] ⏳ Personalizada accepts the old masks (`*.py, urls.py`, `!tests/*`): positive globs add to the types, `!` globs always restrict. A recent puts its text back (clicking the active one clears it).
- [ ] ⏳ The old máscara migrates once: if it was on, its text appears in Personalizada (in Recientes when a selection was already stored); if off, only in Recientes. Types, Excluir minificados, Personalizada and Recientes survive closing the tab and restarting Orca.
- [ ] ⏳ The status line reads «Filtrado por: Python, HTML» while a filter is active; a checked type with no files in this workspace reads «Python (sin archivos aquí)» (never in a workspace with more than 500 tipos de archivo, where `fileTypes` cuts its list).
- [ ] ⏳ The selection is global: with search tabs open in two workspaces, check a type in one; the other shows it on getting the focus back (or at once if `orca.storage` reports the change) and on Ctrl+Shift+F.
- [ ] ⏳ A filter that hides every coincidencia found leaves the list with «El filtro oculta las N coincidencias de esta búsqueda» and «Quitar filtro», which goes back to Todos los archivos and shows them.
- [ ] ⏳ Checking or unchecking a type keeps collapsed files collapsed and the selected coincidencia selected while it is still shown.
- [ ] ⏳ The types match their special files in any case: `dockerfile`, `Dockerfile.dev` (Dockerfile), `makefile` (Makefile), `.ENV`, `.EditorConfig` (Texto y config).

## Results tree and preview
- [ ] ⏳ Status line under the field: «20 coincidencias en 6 archivos» (numbers in bold, «1000+»), a small spinner with «Buscando…», «Sin coincidencias», errors in red; Expandir todo / Contraer todo on the right (disabled without results; while «Buscando…» they stay on if the old rows are still shown).
- [ ] ⏳ Coincidencias grouped by file like Orca's explorer: 24 px rows, chevron, icon in the tipo de archivo's colour (Python blue, HTML orange…, readable in light and dark), name, folder in grey and a count pill. More than 50 files: all collapsed but the first.
- [ ] ⏳ The chevron turns and the file's rows slide in or out; new rows fade in staggered (at most 20); with «Reducir movimiento» in Windows nothing animates: no rows in or out, and the «Buscando…» spinner stands still. Typing never waits on an animation.
- [ ] ⏳ Keyboard: ↑/↓ walk file and coincidencia rows (also from the field); in the list → expands or goes to the first coincidencia, ← collapses or goes up to the file; in the field → and ← do the same only with the cursor at the end (→) or the start (←) of the text and nothing selected, otherwise they move the cursor; Enter opens a coincidencia, or expands/collapses a file. Click selects, a click on the chevron toggles, double click opens (or toggles a file).
- [ ] ⏳ Expandir todo / Contraer todo act on every file; collapsing hands the selection to the file row.
- [ ] ⏳ Vista previa header: the file's icon, name, «carpeta · línea N» and «Abrir», which opens like Enter and is never covered by Orca's floating button (bottom right). The hits of the coincidencia are highlighted inside its line, also after moving to another line or file, and Ctrl+click still works on that line. Selecting a file row shows its first coincidencia. The Vista previa has the editor's background, darker or lighter than the list's surface.

## Ctrl+click
- [ ] ⏳ Ctrl + hover underlines template, static and Python symbols; Ctrl+click opens the target; several targets show a list; no target shows a notice.

## Environment
- [ ] ⏳ Same behaviour in a linked worktree, the main checkout and a non-git folder workspace; a WSL or SSH workspace shows a notice.
- [ ] ⏳ The search document never shows in results or in `git status`.

## Theme
- [ ] ⏳ Light and dark themes: colours, menus (selector de tipos, history, Destinos), notices, tooltips (a pill below the control, never cut by the frame edge).

## Vista previa (#9)
- [ ] ⏳ Debajo de la lista aparece la vista previa del archivo de la coincidencia seleccionada, con nombre y carpeta arriba; sigue a clic y flechas.
- [ ] ⏳ La línea de la coincidencia está resaltada y centrada, con números de línea y la fuente del editor de Orca.
- [ ] ⏳ Al desplazarse arriba o abajo se cargan más líneas sin saltos; en el principio y el final del archivo no pide más.
- [ ] ⏳ Doble clic en una línea abre el archivo en esa línea.
- [ ] ⏳ Se ve bien en los temas claro y oscuro; un archivo binario o muy grande muestra un aviso; sin resultados, la zona se oculta.
- [ ] ⏳ Colores de sintaxis como el editor de Orca con el tema actual en un `.py` (docstring, decoradores, parámetros), un template Django (`{% %}`, `{{ }}`, `{# #}`, `<script>`), un `.js`/`.tsx`, un `.scss` y un `.json`; una ventana que empieza dentro de un docstring largo lo colorea como cadena. Al cambiar de tema en Orca (instalado de plugin y uno integrado) los colores cambian sin recargar. La Coincidencia y el subrayado de Ctrl+clic se ven por encima de los colores. `orca plugin logs` no muestra `themeColors failed`.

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
