# Buscar en archivos estilo PyCharm para Orca

Plugin de uso personal que abre, en una pestaña del editor de Orca, una búsqueda de texto en todo el workspace al estilo del "Find in Files" de PyCharm.

## Lenguaje

**Workspace**:
Un worktree de git o una carpeta de proyecto abierta en Orca; es la unidad sobre la que busca la pestaña. Siempre se busca en el workspace enfocado.
_Avoid_: Proyecto, repo (cuando se habla de la unidad de la búsqueda)

**Pestaña de búsqueda**:
La pestaña del editor de Orca (un custom editor) que dibuja toda la interfaz: consulta, modos, máscara, lista de coincidencias y vista previa. Hay una por workspace.
_Avoid_: Modal, ventana de búsqueda, panel

**Consulta**:
El texto que se escribe en el campo de búsqueda. Es literal salvo que el modo `.*` esté activo.
_Avoid_: Query, patrón (salvo al hablar de regex)

**Modos**:
Los tres interruptores de la consulta: **Cc** (distinguir mayúsculas), **W** (palabra completa) y **.\*** (expresión regular). Se recuerdan entre búsquedas.
_Avoid_: Opciones, flags

**Máscara de archivos**:
Lista de globs separados por comas (`*.py, urls.py`, con `!` para excluir) que limita en qué archivos se busca. Se activa con su casilla y se elige también de un desplegable de frecuentes y recientes.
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
