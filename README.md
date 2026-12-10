# file-search-orca

Plugin de [Orca](https://github.com/stablyai/orca) de uso personal: buscar en archivos al estilo del "Find in Files" de PyCharm, en una pestaña del editor (Ctrl+Shift+F), con máscaras de archivos, vista previa y Ctrl+clic hacia templates y símbolos de Python. La búsqueda la hace ripgrep, incluido en el plugin.

Spec y tickets: issue #1 y sus sub-issues en GitHub.

## Instalación

1. En Orca: Añadir plugin → Desde una URL de Git.
2. Pega `https://github.com/jcozzarellij/file-search-orca/tree/dist`.
3. Revisa los permisos que pide Orca (leer workspaces, abrir archivos, ajustes y almacenamiento propios) y acepta.

La rama `dist` contiene solo la carpeta `plugin/`, porque Orca instala desde un repo cuya raíz tiene `orca-plugin.json`.

## Desarrollo

Requisitos: Node 24 y Orca instalado (su CLI valida, genera tipos y ejecuta los tests).

```sh
npm install
git config core.hooksPath .githooks   # una vez por clon: el pre-commit ejecuta npm run check
npm run check                         # check:spawn + typecheck + validate + test
```

En Windows `orca` no está en el PATH: añade `%LOCALAPPDATA%\Programs\orca\resources\bin` al PATH del shell.

| Script | Qué hace |
| --- | --- |
| `npm run types` | Genera los tipos de Orca en `plugin/.orca/types/` |
| `npm run typecheck` | Tipos + `tsc -p plugin` |
| `npm run check:spawn` | Falla si algo fuera de `plugin/src/process.ts` importa `child_process` (CI solo corre este) |
| `npm run validate` | Valida el manifest |
| `npm test` | Tests del plugin (`orca plugin test`) |
| `npm run check` | Todo lo anterior |
| `npm run release` | Publica `plugin/` en la rama `dist` con `git subtree split` (desde `main` limpia) |

El plugin vive en `plugin/` y no tiene build ni dependencias; las herramientas (TypeScript, `@types/node`) están en la raíz.

## Documentación

- `docs/orca-plugin/api.md`: API de Orca, gotchas de Windows.
- `docs/orca-plugin/testing.md`: cómo se prueba.
- `docs/orca-plugin/dev-loop.md`: verificación en vivo en Orca.
- `docs/orca-plugin/manual-qa.md`: checklist de QA manual.
- `GLOSSARY.md`, `CODING_STANDARDS.md`, `AGENTS.md`.

## Licencias de terceros

Los iconos de `plugin/editor/icons.ts` son de [Lucide](https://lucide.dev/license) (ISC).

`plugin/bin/rg.exe` es [ripgrep](https://github.com/BurntSushi/ripgrep) 15.0.0 para Windows x64 (con PCRE2), copiado del que trae Orca; licencia MIT o Unlicense, a elección. Sus avisos (ripgrep, PCRE2, sljit y crates de Rust) están en `plugin/bin/licenses/`.
