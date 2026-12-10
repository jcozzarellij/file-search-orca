# AGENTS.md

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `jcozzarellij/file-search-orca`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Plugin de Orca (`plugin/`)

API, gotchas de Windows y atajos reservados por Orca: `docs/orca-plugin/api.md`. Tests: `docs/orca-plugin/testing.md`. Verificar en el Orca real: `docs/orca-plugin/dev-loop.md`; checklist manual: `docs/orca-plugin/manual-qa.md`. Estándares de código: `CODING_STANDARDS.md`.

Gate de cada cambio: `npm run check` (lo ejecuta el hook `.githooks/pre-commit`; actívalo una vez por clon con `git config core.hooksPath .githooks`). Los scripts llaman a `orca`, que en Windows no está en el PATH: añade `%LOCALAPPDATA%\Programs\orca\resources\bin` al PATH del shell. Toda CLI externa (orca, ripgrep) se inicia con `processExecutor()` de `plugin/src/process.ts`; `npm run check:spawn` lo exige.

## Commits y PRs

Los mensajes de commit y las descripciones de PR terminan en el propio mensaje: sin `Co-Authored-By`, "Generated with Claude" ni ninguna otra autoría o coautoría de Claude/Anthropic.
