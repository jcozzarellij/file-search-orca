# Buscar en archivos estilo PyCharm para Orca

Plugin de uso personal que abre, en una pestaña del editor de Orca, una búsqueda de texto en todo el workspace al estilo del "Find in Files" de PyCharm.

## Lenguaje

**Workspace**:
Un worktree de git o una carpeta de proyecto abierta en Orca; es la unidad sobre la que busca la pestaña. Siempre se busca en el workspace enfocado.
_Avoid_: Proyecto, repo (cuando se habla de la unidad de la búsqueda)

**Pestaña de búsqueda**:
La pestaña del editor de Orca (un custom editor) que dibuja toda la interfaz: consulta, modos, selector de tipos, árbol de coincidencias y vista previa. Hay una por workspace.
_Avoid_: Modal, ventana de búsqueda, panel

**Consulta**:
El texto que se escribe en el campo de búsqueda. Es literal salvo que el modo `.*` esté activo.
_Avoid_: Query, patrón (salvo al hablar de regex)

**Modos**:
Los tres interruptores de la consulta, dentro del campo: **Aa** (Cc, distinguir mayúsculas), **ab** (W, palabra completa) y **.\*** (expresión regular). Se recuerdan entre búsquedas.
_Avoid_: Opciones, flags

**Tipo de archivo**:
Un grupo de extensiones con nombre, icono y color (Python = `py`, `pyi`; HTML; JavaScript / TS…), una extensión sin grupo (`.vue`) o un nombre de archivo propio (`Dockerfile`, `Makefile`). Da el icono y el color de cada archivo en la pestaña.
_Avoid_: Extensión (cuando se habla del grupo), lenguaje

**Selector de tipos**:
El botón al final del campo de búsqueda y su menú, que limitan en qué archivos se buscan las coincidencias: varios tipos de archivo marcados a la vez, con sus conteos en el workspace, «Excluir minificados» y «Personalizada…». Lo elegido es global (vale en todos los workspaces) y el botón queda resaltado mientras filtra.
_Avoid_: Filtro, máscara (salvo para «Personalizada…»)

**Máscara de archivos** («Personalizada…»):
Lista de globs separados por comas (`*.py, urls.py`, con `!` para excluir) que se escribe en «Personalizada…» del selector de tipos. Sus globs positivos se suman a los tipos marcados; los `!` siempre restringen. Las últimas cinco quedan en «Recientes».
_Avoid_: Filtro, File mask (en la interfaz en español)

**Coincidencia**:
Una línea de un archivo donde aparece la consulta, con su ruta relativa al workspace, línea, columna y los rangos resaltados. La búsqueda se detiene en un límite (por defecto 1000).
_Avoid_: Resultado, hit, match (en la interfaz)

**Vista previa**:
El contenido del archivo alrededor de la coincidencia seleccionada, con números de línea y la coincidencia resaltada y centrada. Es de solo lectura.
_Avoid_: Preview, visor

**Destino**:
El lugar al que lleva un Ctrl+clic en la vista previa: un archivo y una línea, hallado a partir de una ruta de template o estáticos o de un símbolo de Python. Puede haber varios.
_Avoid_: Target, enlace, definición
Excepción: el handler `resolveTarget` conserva su nombre, que fija el spec (#1), y con él los identificadores que derivan de ese handler (`Target`, `targets.ts`, `TARGETS_LIMIT`); la interfaz y los comentarios dicen Destino.

**Documento de búsqueda**:
El archivo `.orcasearch` que el worker escribe en el workspace (dentro de `.git/` o en una carpeta oculta excluida) y que Orca abre en la pestaña de búsqueda. Lleva solo el estado inicial; nunca aparece en los resultados ni en `git status`.
_Avoid_: Archivo temporal, documento de estado
