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

## T3 — Leitor acha comando dentro de aritmética e respeita aspas no corpo de heredoc
Covers: R1 (AC-1.3), R3 (AC-3.1)
Files: `scripts/shell.mjs`, `test/pre-tool-use.test.mjs`
New structure: none
Test first: `checkCommand finds commands inside arithmetic and quoted parentheses` — `(( x = $(echo {} > keel/features/X/state.json) ))`, `echo $((0$(rm keel/features/X/state.json)))` e `cat <<EOF` com `$(echo ")"; rm keel/features/X/state.json)` no corpo bloqueiam; `echo $((1<<2))` continua sem heredoc
Verification: `npm test`; `node scripts/arch-check.mjs`
Done when: os testes passam e o arch-check sai com 0
Depends on: T1

## T4 — Leitor acha o programa depois de prefixo com opção, de opção global do git e dentro de função
Covers: R1 (AC-1.3), R3 (AC-3.1)
Files: `scripts/shell.mjs`, `test/pre-tool-use.test.mjs`, `docs/specification.md`
New structure: none
Test first: `checkCommand reads prefixes, git global options and function bodies` — `command -p rm keel/features/X/state.json`, `time -p rm keel/features/X/state.json`, `git -C . rm keel/features/X/state.json`, `git -c a=b rm keel/features/X/state.json`, `f() { rm keel/features/X/state.json; }; f` e `function f { cp /tmp/s keel/features/X/state.json; }` bloqueiam
Verification: `npm test`; `node scripts/arch-check.mjs`
Done when: os testes passam, o arch-check sai com 0 e `docs/specification.md` descreve o bloqueio por trecho sem a exceção de `git` e `keel-state.mjs`
Depends on: T3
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

### T3
Status: done (5c527e7)
RED evidence: `npm test` exited with 1 at 2026-12-01T13:51:50.227Z
GREEN evidence: `npm test` exited with 0 at 2026-12-01T13:57:44.245Z
Checks: Architecture `node scripts/arch-check.mjs` exited with 0; Tests `npm test` exited with 0
Review: findings (isolated reviewer); F1 fixed (aritmética só quando fecha com `))`; `((cmd) )` e `$((cmd) …)` voltam a ser subshell lido); F2 fixed (`closingParen` pula comentário); F3 fixed (o teste do shift usa uma escrita na linha seguinte, que precisa bloquear); F4 kept [source: T2 `hook blocks shell writes to project code outside implementation`, mesmo `writeTargets` que o `checkCommand` usa]

### T4
Status: done (f8e61f8)
RED evidence: `npm test` exited with 1 at 2026-12-01T14:15:38.885Z
GREEN evidence: `npm test` exited with 0 at 2026-12-01T14:21:35.887Z
Checks: Architecture `node scripts/arch-check.mjs` exited with 0; Tests `npm test` exited with 0
Review: findings (isolated reviewer); F1 fixed (`env -S` lido como comando; `exec -a` e `time -o`/`-f` levam valor); F2 fixed (`function f { rm src/a.js; }` e `git -C . rm src/a.js` no teste do hook na fase tasks); F3 fixed (um `else if` por linha, `gitArgs` uma vez, salto do `()` em bloco)

## Implementation notes
- Texto passado por pipe ou heredoc para um shell (`echo '...' | sh`, `bash <<'EOF'`) não é lido como comando; o `checkCommand` antigo também deixava passar (review da T1).
- T2: o caso de `state.json` ilegível do teste passou a rodar numa branch sem história, porque o `findActiveStory` decide pela história da branch quando ela é legível; mudança aprovada por Miguel em 2026-12-01.
- `git apply`, `patch < p.diff`, `rsync` e `cp -t dir arquivo` escapam ou dão o alvo errado (review da T2; fora da gramática do design).

## Story review
Review: findings (isolated reviewer); F1 kept [source: dev on 2026-12-01, pendência no PR: `cp`/`install` com origem `state.json` e destino em pasta]; F2 kept [source: dev on 2026-12-01, pendência no PR: redirecionamento para `$(...)`]; F3 kept [source: dev on 2026-12-01, pendência no PR: `\` no nome do programa]; F4 kept [source: dev on 2026-12-01, pendência no PR: `timeout`, `busybox`, aliases do PowerShell e `cmd /c`]; F5 kept [source: keel/product.md#engineering-principles, princípio 7: segunda ocorrência]
- Revisões anteriores: a primeira virou a T3 (aritmética e aspas no heredoc); a segunda virou a T4 (prefixos, opção global do git, função, especificação). Miguel decidiu em 2026-12-01 que o que a revisão seguinte achasse viraria pendência no PR, sem T5.

## Convergence (filled at the end, checked by script)
| Rule | Evidence | Outcome |
|---|---|---|
| R1 | T1 `checkCommand blocks a state.json write in any segment` (12579fe); T3 `checkCommand finds commands inside arithmetic and quoted parentheses` (5c527e7); T4 `checkCommand reads prefixes, git global options and function bodies` (f8e61f8) | met |
| R2 | T1 `checkCommand blocks a state.json write in any segment` (12579fe) | met |
| R3 | T2 `hook blocks shell writes to project code outside implementation` (ff5c1b5); T3 `checkCommand finds commands inside arithmetic and quoted parentheses` (5c527e7); T4 `checkCommand reads prefixes, git global options and function bodies` (f8e61f8) | met |
| R4 | T2 `hook blocks shell writes to project code outside implementation` (ff5c1b5) | met |
| R5 | T1 `checkCommand blocks a state.json write in any segment` (12579fe) | met |
