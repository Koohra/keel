# Tasks — KEEL-76

Requirements: requirements.md · Design: design.md
Approved by Miguel on 2026-12-01

<!-- frozen after approval: start -->
## T1 — Walking skeleton: checkCommand por trecho com o leitor compartilhado
Covers: R1 (AC-1.1, AC-1.2, AC-1.3, AC-1.4), R2 (AC-2.1), R5 (AC-5.1)
Files: `scripts/shell.mjs`, `scripts/keel-state.mjs`, `scripts/codex-reviewer.mjs`, `test/pre-tool-use.test.mjs`, `CHANGELOG.md`
New structure: `scripts/shell.mjs` (module)
Test first: `checkCommand blocks a state.json write in any segment` — encadeado com `git`, comentário com `keel-state.mjs`, `keel-state.mjs` como argumento ou noutro trecho (`;`, `||`, `|`) e `bash -c`, `Out-File` com `\` e maiúscula, `&>`, `>|` e `node -e` bloqueiam; `keel-state.mjs next 2>&1`, `cat`, `git checkout`/`git restore` do `state.json` passam; os casos do revisor do Codex seguem iguais
Verification: `npm test`; `node scripts/arch-check.mjs`
Done when: os testes passam, o arch-check sai com 0 e o `codex-reviewer.mjs` não tem mais leitor próprio
Depends on: —

## T2 — Hook bloqueia escrita de código pelo terminal fora da implementação
Covers: R3 (AC-3.1, AC-3.2), R4 (AC-4.1, AC-4.2, AC-4.3)
Files: `scripts/hooks/pre-tool-use.mjs`, `scripts/keel-state.mjs`, `scripts/shell.mjs`, `test/pre-tool-use.test.mjs`, `CHANGELOG.md`
New structure: none
Test first: `hook blocks shell writes to project code outside implementation` — numa história em `tasks`, os comandos de AC-3.1 saem com 2 e `phase tasks`, os de AC-4.1 saem com 0; com `state.json` ilegível noutra história, `echo x > src/app.js` sai com 2; em `implementation` e sem história na branch, `echo x > src/app.js` sai com 0
Verification: `npm test`; `node scripts/arch-check.mjs`
Done when: os testes passam e o arch-check sai com 0
Depends on: T1
<!-- frozen after approval: end -->

## Progress
### T1
Status: done (12579fe)
RED evidence: `npm test` exited with 1 at 2026-12-01T02:24:31.361Z
GREEN evidence: `npm test` exited with 0 at 2026-12-01T02:34:54.778Z
Checks: Architecture `node scripts/arch-check.mjs` exited with 0; Tests `npm test` exited with 0
Review: findings (isolated reviewer); F1 fixed (heredoc sem aspas lê `$(...)` e crase como comando; aritmética `$(( ))`/`(( ))` não abre heredoc); F2 fixed (palavras reservadas, prefixos com opções, `-lc`, `--eval=`, `Tee-Object`); F3 fixed (casos no teste); F4 fixed (`writeTargets` devolve `{ path }` ou `{ path: null, code }`, como o design); F5 fixed em parte (heredoc, operador, programa e código inline em funções; o laço do leitor fica num lugar só) [source: design.md "Contracts and data"]
### T2
Status: done (ff5c1b5)
RED evidence: `npm test` exited with 1 at 2026-12-01T10:51:09.731Z
GREEN evidence: `npm test` exited with 0 at 2026-12-01T11:20:59.805Z
Checks: Architecture `node scripts/arch-check.mjs` exited with 0; Tests `npm test` exited with 0
Review: ok (isolated reviewer)

## Implementation notes
- Texto passado por pipe ou heredoc para um shell (`echo '...' | sh`, `bash <<'EOF'`) não é lido como comando; o `checkCommand` antigo também deixava passar (review da T1).
- T2: o caso de `state.json` ilegível do teste passou a rodar numa branch sem história, porque o `findActiveStory` decide pela história da branch quando ela é legível; mudança aprovada por Miguel em 2026-12-01.
- `git apply`, `patch < p.diff`, `rsync` e `cp -t dir arquivo` escapam ou dão o alvo errado (review da T2; fora da gramática do design).

## Story review
Review: (filled in the closing)

## Convergence (filled at the end, checked by script)
| Rule | Evidence | Outcome |
|---|---|---|
