# Diseño: Pestaña de búsqueda con UI nativa de Orca y selector de tipos

Fecha: 2026-12-10. Parte del spec #1 (`gh issue view 1`), sobre la rama `integracion/spec-1-buscar-en-archivos`.

Maqueta de referencia: opción A con el selector de tipos dentro del campo (`.superpowers/brainstorm/*/content/layout-a-v4.html`, no versionada). Este documento manda sobre la maqueta: la maqueta muestra resaltado de sintaxis en la Vista previa, que queda fuera (ver No objetivos).

## Por qué

Probada en el Orca real, la pestaña funciona pero no parece un buscador. Cada Coincidencia es una línea monoespaciada a todo el ancho, sin icono ni agrupación. Las tres zonas (campo, lista y Vista previa) no se distinguen, y el conjunto parece un archivo de texto. Quien la usa quiere que se sienta parte de Orca, igual que el panel de `worktree-git-orca`. La Máscara de archivos también es incómoda: está escondida tras un chevron y obliga a escribir globs.

## Objetivos

1. La pestaña usa el lenguaje visual de `worktree-git-orca` (`C:\Proyectos\worktree-git-orca\plugin\panel\index.html`):
   - tokens `--orca-*`, nunca colores propios salvo los de tipo de archivo;
   - tipografía sans de Orca para la interfaz, y la del editor solo para código;
   - filas de 24 px del explorador, botones fantasma con iconos lucide;
   - menús emergentes como el menú contextual de Orca, tooltips en píldora;
   - animaciones cortas con salida suave (`cubic-bezier(.16,1,.3,1)`, 120–160 ms);
   - tema claro y oscuro.
2. Los resultados se agrupan por archivo en un árbol, como el explorador de Orca:
   - **Fila de archivo:** chevron, icono de color según el tipo, nombre, carpeta en gris y contador de Coincidencias.
   - **Filas de Coincidencia** debajo: número de línea en gris y la línea en monoespaciada con la Coincidencia resaltada.
3. El campo de búsqueda lleva dentro, en este orden: lupa, texto, interruptores **Aa / ab / .\*** (Cc, W y regex), un separador y, al final, el **selector de tipos**.
4. El selector de tipos reemplaza a la casilla, el campo y el chevron de la Máscara de archivos actual. Tiene tres mejoras sobre PyCharm:
   - **Varios tipos a la vez**, marcados con casillas.
   - **Tipos detectados en el workspace**: primero las extensiones que existen, con su número de archivos.
   - **Conteo de Coincidencias por tipo** para la Consulta actual. Al marcar un tipo, la lista se filtra al instante.
5. Debajo del campo, una fila de estado con el total («20 coincidencias en 6 archivos», «1000+») y los botones Expandir todo y Contraer todo.
6. La Vista previa tiene una cabecera propia:
   - icono y nombre del archivo, carpeta y «línea N»;
   - un botón «Abrir» que hace lo mismo que Enter;
   - separada de la lista por un borde, con el fondo del editor (`--orca-background`) frente al de la superficie (`--orca-card`).

## No objetivos

- Resaltado de sintaxis completo en la Vista previa: sigue en monoespaciada con la Coincidencia resaltada y los enlaces de Ctrl+clic, como dice el spec.
- Alcances «Directorio» o «Módulo» de PyCharm. Reemplazar texto.
- Ocultar la barra de ruta que Orca dibuja encima del custom editor: es de Orca. Si el builder encuentra cómo hacerlo, bien; si no, se deja.
- Limpiar la carpeta `.file-search/` o usar el `rg.exe` que ya trae Orca: van en tickets aparte.
- Mover el foco del teclado al campo sin un clic, o cerrar la pestaña con Esc: Orca no lo permite (verificado en vivo, `docs/orca-plugin/api.md`).

## Anti-objetivos (aunque funcione, sería un fracaso)

- Que se vea como una página web metida en Orca: colores fijos, fuentes propias, sombras o radios distintos a los de Orca.
- Que el selector de tipos obligue a saber globs para el caso común. Los globs quedan solo en «Personalizada…».
- Que un conteo o un filtro muestre menos resultados de los que hay sin avisarlo (ver Truncado).
- Animaciones que retrasen la respuesta al teclado. Ninguna animación bloquea la selección ni la Vista previa.

## Restricciones

- No hay DOM en los tests (`orca/testing` en Node). Toda la lógica nueva va en módulos puros de `plugin/src/shared/` con tests `*.test.ts` hermanos; el frame solo dibuja.
- La respuesta de un handler cabe en 1 MiB, y el límite por defecto de `search` sigue en 1000.
- Frames: solo los 22 tokens `--orca-*` documentados en `docs/orca-plugin/api.md` §4. Nunca se declaran: solo se leen, con fallback.
- Ningún `innerHTML` con contenido de archivos ni de búsqueda (CODING_STANDARDS.md).
- Atajos: antes de asignar uno nuevo, comprobar los bindings de Orca (api.md, sección de teclado).
- Commits sin atribución a Claude (AGENTS.md). `npm run check` en verde.

## Enfoques considerados

| Enfoque | Qué es | Contra |
| --- | --- | --- |
| **A. Árbol por archivo, Vista previa abajo** (elegido) | Como el explorador y Source Control de Orca | Una fila más por archivo |
| B. Lista plana estilo PyCharm, pulida | Una Coincidencia por fila, archivo a la derecha, tipos como chips | Se parece menos a Orca y repite nombres de archivo |
| C. Árbol a la izquierda, Vista previa a la derecha | Vista previa alta | Las líneas se recortan; aprieta en pestañas estrechas |

Quien la usa eligió la A, con el selector de tipos al final del campo en vez de en una segunda fila. Para los conteos por tipo hay dos formas:

- **Filtrar en ripgrep:** exacto, pero sin conteos por tipo.
- **Filtrar en la pestaña sobre la búsqueda sin máscara** (elegido, con la regla de Truncado): da conteos instantáneos.

## Cómo funciona (decidido)

### Grupos de tipos

Un módulo puro, `shared/file-types`, define los grupos conocidos, cada uno con id, nombre, extensiones, icono lucide y color:

| Grupo | Extensiones |
| --- | --- |
| Python | `py`, `pyi` |
| HTML | `html`, `htm` (también las plantillas de Django) |
| JavaScript / TS | `js`, `mjs`, `cjs`, `jsx`, `ts`, `tsx` |
| CSS | `css`, `scss`, `sass`, `less` |
| JSON | `json` |
| Markdown | `md` |
| Texto y config | `txt`, `yml`, `yaml`, `ini`, `toml`, `cfg`, `conf`, `env` |
| SQL | `sql` |

- Una extensión que no está en ningún grupo aparece tal cual («`.vue`»), con un icono genérico.
- El mismo módulo resuelve el icono y el color de cualquier ruta. Lo usan las filas de archivo, la cabecera de la Vista previa y el selector.
- Colores de tipo: los habituales de cada lenguaje, con variante para el tema claro, como las variables `--st-*` de `worktree-git-orca`.

### Tipos detectados en el workspace

- Nuevo handler del worker, `fileTypes`. Lista los archivos con `rg --files`, con las mismas reglas que `search`: respeta `.gitignore`, `--hidden` sin `.git` y excluye la carpeta del Documento de búsqueda. Devuelve cuántos archivos hay por extensión.
- La pestaña lo pide al abrirse y lo guarda en memoria mientras está abierta. Se vuelve a pedir con cada Ctrl+Shift+F.
- Respuesta esperada: unos cientos de ms en un repo como `epunemi`. No bloquea: hasta que llega, el menú muestra los grupos conocidos sin cantidades.

### Menú del selector

Se abre alineado al borde derecho del campo y contiene, en este orden:

1. **Todos los archivos.** Quita los tipos marcados.
2. **Tipos del workspace**, ordenados por número de archivos, con un máximo de 10 visibles y «Más tipos…» que despliega el resto. Cada uno lleva casilla, icono, nombre, extensiones en gris y, a la derecha, el conteo:
   - con una Consulta: Coincidencias de ese tipo (p. ej. «20»);
   - sin Consulta: número de archivos.
   - Un tipo con 0 Coincidencias en la búsqueda actual se ve atenuado, pero sigue siendo seleccionable.
3. **Excluir:** «Archivos minificados» (`!*.min.*`), marcado por defecto.
4. **Recientes:** las últimas 5 máscaras personalizadas.
5. **Personalizada…:** un campo dentro del menú para globs como los de ahora, con comas y `!`. Se suma a los tipos marcados.

- Marcar un tipo no cierra el menú; Esc o un clic fuera lo cierran.
- Teclado: flechas para moverse, Espacio o Enter para marcar.

### El botón del selector

- **Sin filtro:** muestra «Todos».
- **Con tipos:** muestra el icono del primero, su extensión principal y «+N» si hay más.
- **Solo con Personalizada:** el texto recortado.
- Su tooltip lista el filtro completo.

### Filtrar y contar

- `search` corre sin los tipos marcados, solo con los modos, «Excluir minificados» y «Personalizada…». Así la pestaña tiene la base para contar por tipo.
- La pestaña filtra esa base por los tipos marcados sin volver a buscar. Un módulo puro, `shared/type-filter`, agrupa las Coincidencias por grupo y filtra por la selección.

### Truncado (para no mentir)

- Si la base llega truncada (`truncated: true`, «1000+»), los conteos del menú se muestran como mínimos («≥ 20»).
- Con un tipo marcado, la pestaña lanza además una búsqueda con esos tipos pasados a ripgrep (como la máscara de hoy) y muestra ese resultado, que sí es completo hasta su propio límite.
- La regla queda: base completa, se filtra en la pestaña; base truncada con tipos marcados, se pregunta a ripgrep.

### Reglas de combinación (decisiones mías tras la revisión)

- **Personalizada se une a los tipos.** Sus globs positivos cuentan como un tipo más marcado: Python + `*.vue` muestra los dos. Sus globs negativos (`!tests/*`) siempre restringen.
  - La base de `search` lleva solo los modos y los globs negativos («Excluir minificados» y los `!` de Personalizada).
  - Los tipos marcados y los globs positivos de Personalizada se filtran en la pestaña.
  - `shared/type-filter` recibe ambos.
- **Truncado:**
  - Cuando la base vuelve truncada y hay algún filtro positivo, la pestaña lanza una segunda búsqueda con ese filtro pasado a ripgrep. Las dos comparten la cancelación de `live-search`: una tecla nueva cancela ambas.
  - Mientras tanto, la lista muestra la base filtrada con «Buscando…».
  - En el menú, los tipos marcados muestran el conteo exacto de la segunda búsqueda; los demás, «≥ N» de la base. La fila de estado muestra el total de lo que se ve.
  - Sin truncado no hay segunda búsqueda.
- **Velocidad (revisión del 2026-12-10, rama `perf/velocidad`):**
  - Con un filtro positivo activo, la búsqueda exacta va primero y es la lista; la base corre después, con límite 200 (`FILTERED_BASE_LIMIT`), solo para contar el menú («≥ N» si se corta). Motivo: en epunemi (18 303 archivos) una Consulta rara tarda ~210 ms con los tipos y ~650 ms sin ellos; lanzar la base completa primero (o a la vez) retrasaba la lista sin cambiar lo que se ve.
  - Si la base vuelve completa, se muestra filtrada (igual a la exacta) y la exacta en curso se cancela. Quitar todos los tipos con una base cortada en 200 lanza una búsqueda nueva sin límite, sin esperar.
  - Sin filtro positivo todo sigue igual: la base es la lista; marcar un tipo la refiltra y, si venía truncada, lanza la exacta.
  - Primeras coincidencias antes: la búsqueda que da la lista pide `partialId` y el worker envía con `orca.panels.post('search.partial', …)` lo encontrado hasta ese momento (a las 50 coincidencias, o a los 100 ms con alguna; luego cada 250 ms, hasta 200). La pestaña las pinta como mínimo («16+») con «Buscando…» y la respuesta completa las sustituye sin perder la selección. «class Profesor» en epunemi: primeras filas a ~110 ms en vez de ~600 ms.
  - Espera tras teclear: 80 ms (antes 150).
  - Conteo de tipos (`fileTypes`): se pide después de que la primera búsqueda pinte, y el worker lo guarda 10 s por workspace.
- **Archivos sin extensión:**
  - Un archivo de punto conocido (`.env`, `.env.*`, `.editorconfig`) va a «Texto y config».
  - `Dockerfile` y `Makefile` forman cada uno su propio tipo, con el nombre del archivo.
  - El resto sin extensión no aparece en el selector, pero sí en «Todos los archivos».
- **Migración:**
  - Si la máscara vieja estaba activada, su texto pasa a «Personalizada…».
  - Si estaba desactivada, su texto solo pasa a Recientes y no filtra.
  - El Documento de búsqueda deja de llevar `mask`: todo el filtro vive en `orca.storage`. `readSearchDocument` ignora el campo viejo.

### Persistencia

- **Global, no por workspace** (decidido por quien la usa): los tipos marcados valen en todos los workspaces, como en PyCharm.
  - Para que una lista vacía nunca confunda, mientras haya un filtro activo el botón del selector se queda resaltado con el color primario.
  - La fila de estado añade «Filtrado por: Python, HTML». Si un tipo marcado no existe en el workspace, se lee «Filtrado por: Python (sin archivos aquí)».

Se guarda en `orca.storage`:

- los tipos marcados (por id de grupo o extensión);
- «Excluir minificados»;
- el texto de «Personalizada…»;
- los recientes.

Las claves viejas `mask` y `maskRecents` se migran una vez: su texto pasa a «Personalizada…» y luego se borran.

### Árbol de resultados

Un módulo puro, `shared/results-tree`:

- Agrupa las Coincidencias por archivo, en orden de ruta.
- Guarda qué archivos están contraídos.
- Aplana el árbol en filas visibles.
- Resuelve el teclado:
  - ↑/↓ recorren las filas visibles, de archivo y de Coincidencia.
  - → expande o baja a la primera Coincidencia; ← contrae o sube al archivo.
  - Enter en una Coincidencia la abre; Enter en una fila de archivo expande o contrae.
- Al llegar resultados nuevos todos los archivos se expanden y se selecciona la primera Coincidencia.
- Expandir todo y Contraer todo actúan sobre todos los archivos.

Con más de 50 archivos en el resultado, los archivos empiezan contraídos salvo el primero; es una decisión mía para que la lista no sea una pared.

### Vista previa

- Seleccionar una fila de archivo muestra su primera Coincidencia.
- El botón «Abrir» y el doble clic abren con `open`, como ahora.
- Ctrl+clic sigue igual.

### Movimiento

- Las filas nuevas entran con fade y 4 px de desplazamiento, escalonadas 12 ms y con un máximo de 20 filas animadas.
- El chevron gira, y contraer o expandir anima la altura de las filas hijas.
- Los menús entran con escala .96 → 1.
- «Buscando…» lleva un spinner pequeño en la fila de estado.
- `prefers-reduced-motion` desactiva todo esto.

### Nombre de la pestaña

El Documento de búsqueda pasa a llamarse `Buscar en archivos.orcasearch`, para que la pestaña diga eso. Si Orca muestra el nombre sin la extensión, mejor; si no, se acepta.

## Qué queda al builder

- Qué iconos lucide usar por grupo (copiados con su licencia ISC, como `editor/icons.ts`) y los valores exactos de los colores de tipo.
- Cómo partir el frame en módulos: por ejemplo un `type-picker.ts` que reemplace a `mask.ts` y un `results-tree.ts` que reemplace a `results-list.ts`.
- Cómo animar la altura al contraer (grid-rows o max-height) y el umbral exacto de filas animadas.
- Si «Más tipos…» se despliega en el mismo menú o en un submenú, siguiendo `worktree-git-orca/plugin/panel/menu.ts`.
- Actualizar `docs/orca-plugin/manual-qa.md` y el GLOSSARY si aparecen términos nuevos («Tipo de archivo», «Selector de tipos»).
