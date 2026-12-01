# KEEL-76 — Guard do PreToolUse contra bypass do state.json e edição de código via shell

Source: https://github.com/Koohra/keel/issues/76 · Folder: keel/features/KEEL-76-harden-pretooluse-guard/ · Level: with-design
Status: confirmed by Miguel on 2026-12-01

<!-- frozen after approval: start -->
## Original story
> ## Problem / Context
> Two bypasses weaken Keel's deterministic phase gates in `scripts/keel-state.mjs` (`checkCommand`) and `scripts/hooks/pre-tool-use.mjs`:
> 1. `checkCommand` returns `{ block: false }` if the shell string starts with `git ` or contains the substring `keel-state.mjs` anywhere. Chained commands like `git status && echo '{}' > keel/features/X/state.json` or comments like `echo '{}' > keel/features/X/state.json # keel-state.mjs` bypass the `state.json` write block.
> 2. `PreToolUse` only runs `checkEdit` (blocking project source edits outside `implementation`) on `editTargets(event)` (`Write`, `Edit`, `NotebookEdit`, `apply_patch`), leaving `Bash` file writes (e.g., `echo ... > src/app.js`, `sed -i`, `tee`) unblocked in pre-implementation phases.
>
> ## Goal
> Validate shell commands per segment (reusing a shared command tokenizer rather than whole-string substring checks) so `state.json` cannot be modified via command chaining/comments and project source files cannot be written via `Bash` outside the `implementation` phase.
>
> ## Out of Scope
> - Building a full OS-level sandbox or complete POSIX/PowerShell parser.
> - Blocking legitimate read-only or documentation commands in `triage`, `reading`, `requirements`, `design`, or `tasks` phases.
>
> ## Acceptance Criteria
> - [ ] Chained commands starting with `git` (e.g., `git status && echo '{}' > keel/features/X/state.json`) are blocked by `checkCommand`.
> - [ ] Commands mentioning `keel-state.mjs` in comments, arguments, or chained segments alongside a write to `state.json` are blocked; only direct, unchained invocations of `keel-state.mjs` (or explicit `git checkout`/`git restore` of `state.json`) are allowed.
> - [ ] Outside phases with `allowSourceEdits: true`, `PreToolUse` blocks `Bash` commands that redirect or write to project source paths (while still allowing writes inside `keel/` except `state.json`, and allowing read-only/test/inspection commands).
> - [ ] Shared shell segment tokenizer lives in `scripts/` (reusable by both `scripts/codex-reviewer.mjs` and `scripts/keel-state.mjs`) with zero circular dependencies (`node scripts/arch-check.mjs` passes).
> - [ ] Unit and hook tests in `test/keel-state.test.mjs` and `test/pre-tool-use.test.mjs` cover chaining (`&&`, `||`, `;`, `|`), comments, redirections, and legitimate commands on Linux and Windows.
>
> ## Affected Files / References
> - `scripts/keel-state.mjs` (`checkCommand`, `checkEdit`)
> - `scripts/hooks/pre-tool-use.mjs`
> - `scripts/codex-reviewer.mjs` (`segments`)
> - `test/keel-state.test.mjs`
> - `test/pre-tool-use.test.mjs`
>
> ## Notes for Implementation
> Because this touches a shared tokenizer/module boundary and security trade-offs (avoiding false positives on benign shell commands during `reading`/`requirements`), design the allowed segment grammar explicitly in `design.md` before coding.

## Goal
O hook PreToolUse passa a ler o comando de terminal por trecho (separado por `&&`, `||`, `;`, `|`, `&`, quebra de linha, subshell e substituição), e não pelo texto inteiro: um trecho que escreve o `state.json` é bloqueado mesmo encadeado com `git` ou com `keel-state.mjs` num comentário, e um trecho que escreve código do projeto é bloqueado fora da fase de implementação. Assim os portões do fluxo deixam de ser contornáveis pelo terminal. [source: issue #76; ADR-002]

## Out of scope
- Sandbox de sistema operacional ou parser completo de POSIX sh, bash ou PowerShell. [source: issue #76]
- Arquivos que um programa escreve por conta própria: scripts do npm, build, formatador com `--write`, `xargs`, `find -exec`, `git apply`, `git checkout`/`git restore` de código.
- Seguir `cd`/`pushd` dentro do comando para resolver caminhos.
- `git clean`, `git stash` e `git reset --hard` (pendência do review, fora desta história).
- Caminho do `state.json` montado em variável ou em código que não cita o nome (`p=...; echo x > $p`) na fase de implementação (pendência do review, fora desta história).
- Trocar o leitor de palavras do `isGitCommit` (`scripts/task-loop.mjs:314`) pelo módulo novo.

## Rules and acceptance criteria
R1. IF algum trecho de um comando de terminal escreve um arquivo chamado `state.json` (redirecionamento, programa que escreve, `git rm`/`git mv` ou código inline de interpretador) THEN THE hook PreToolUse SHALL bloquear o comando em qualquer fase, mesmo que outro trecho comece com `git` ou cite `keel-state.mjs`. [source: issue #76]
  - AC-1.1 GIVEN o comando `git status && echo '{}' > keel/features/X/state.json` WHEN o hook decide THEN bloqueia com o motivo que manda usar `keel-state.mjs`.
  - AC-1.2 GIVEN o comando `echo '{}' > keel/features/X/state.json # keel-state.mjs` WHEN o hook decide THEN bloqueia.
  - AC-1.3 GIVEN `cat scripts/keel-state.mjs; echo {} > keel/features/X/state.json`, `node scripts/keel-state.mjs next || cp /tmp/s keel/features/X/state.json`, `echo keel-state.mjs | tee keel/features/X/state.json` ou `bash -c 'echo {} > keel/features/X/state.json'` WHEN o hook decide THEN bloqueia.
  - AC-1.4 GIVEN `Out-File keel\features\X\STATE.JSON`, `echo {} &> keel/features/X/state.json`, `echo {} >| keel/features/X/state.json` ou `node -e "fs.writeFileSync('keel/features/X/state.json', x)"` WHEN o hook decide THEN bloqueia.
R2. THE hook PreToolUse SHALL permitir os comandos em que nenhum trecho escreve `state.json`. [source: issue #76; test/pre-tool-use.test.mjs:57]
  - AC-2.1 GIVEN `node scripts/keel-state.mjs next 2>&1`, `cat keel/features/X/state.json`, `git checkout -- keel/features/X/state.json` ou `git restore keel/features/X/state.json` WHEN o hook decide THEN permite.
R3. WHILE a história da branch está numa fase sem `allowSourceEdits`, IF um trecho de um comando de terminal escreve um arquivo do projeto fora de `keel/` (ou um arquivo que o hook não consegue identificar) THEN THE hook PreToolUse SHALL bloquear com o motivo que diz a fase atual. [source: issue #76; workflow/workflow.json]
  - AC-3.1 GIVEN uma história na fase `tasks` WHEN o comando é `echo x > src/app.js`, `sed -i 's/a/b/' src/app.js`, `cat a | tee src/app.js`, `cp /tmp/a src/app.js`, `git status; rm src/old.js`, `bash -c 'echo x > src/app.js'`, `Set-Content src/app.js x`, `touch src/a.js`, `git mv src/a.js src/b.js` ou `node -e "require('fs').writeFileSync('src/a.js', '')"` THEN o hook sai com 2 e diz `phase tasks`.
  - AC-3.2 GIVEN um `state.json` ilegível noutra pasta de história WHEN o comando é `echo x > src/app.js` THEN o hook sai com 2 e diz qual arquivo está ilegível.
R4. WHILE a história da branch está numa fase sem `allowSourceEdits` THE hook PreToolUse SHALL permitir os comandos de terminal que só leem, testam ou inspecionam, os que escrevem em `keel/` (exceto `state.json`), fora do projeto ou no descarte (`/dev/null`, `NUL`, `$null`), e, na fase de implementação, também os que escrevem código. [source: issue #76]
  - AC-4.1 GIVEN uma história na fase `tasks` WHEN o comando é `npm test 2>&1 | tail -20`, `git status && git log --oneline -5`, `rg -n foo src > /dev/null`, `npm test > NUL`, `npm test > $null`, `echo x > /tmp/out.txt`, `mkdir -p keel/features/X` ou `cat > keel/features/X/notes.md <<'EOF'` com um corpo que cita `> src/app.js` THEN o hook sai com 0.
  - AC-4.2 GIVEN uma história na fase `implementation` WHEN o comando é `echo x > src/app.js` THEN o hook sai com 0.
  - AC-4.3 GIVEN nenhuma história na branch WHEN o comando é `echo x > src/app.js` THEN o hook sai com 0.
R5. THE leitor de comandos de terminal SHALL ser um único módulo em `scripts/`, usado por `scripts/codex-reviewer.mjs` e por `scripts/keel-state.mjs`, sem ciclo entre módulos. [source: issue #76; keel/product.md#engineering-principles]
  - AC-5.1 GIVEN o módulo novo WHEN rodam `node scripts/arch-check.mjs` e os testes do revisor do Codex THEN o arch-check sai com 0 e os casos de `isReadOnlyCommand` dão o mesmo resultado de antes.

## Explicit obligations
- Edge cases: todo comando é lido em trechos, sem caso "ilegível": aspas sem fechar vão até o fim, e o texto de `$(...)`, crase, `(...)`, `bash -c`, `pwsh -Command` e `eval` vira trecho próprio; pelo terminal vale qualquer arquivo chamado `state.json`, como no `checkCommand` de hoje (`scripts/keel-state.mjs:259`); aspas simples e duplas guardam `>`, `;`, `|` e `#` como texto; `#` só começa comentário no início de uma palavra; corpo de heredoc é dado, não comando; `2>&1` e `>&2` não escrevem arquivo; `\` com quebra de linha continua o comando; caminho com `\` vale como `/`.
- Invariants (must never happen): escrita em `state.json` por terminal liberada porque o comando começa com `git` ou contém `keel-state.mjs` em qualquer lugar.
- Existing behavior that must not change: bloqueio de `state.json` e de código pelas ferramentas de edição (`scripts/keel-state.mjs:275`); portão do `git commit` na implementação (`scripts/hooks/pre-tool-use.mjs:42`); revisor do Codex só lê (`test/codex-reviewer.test.mjs:97`); sem história ativa, só o `state.json` é bloqueado (`scripts/keel-state.mjs:279`); `state.json` ilegível bloqueia só o que depende da fase (`scripts/hooks/pre-tool-use.mjs:63`).
- Errors and expected responses: nenhum além do bloqueio com motivo em R1 e R3.

## Questions and assumptions
- [ASSUMPTION] Fora da implementação, escrita cujo arquivo o hook não identifica (código inline de `node -e`/`python -c` com função de escrita, caminho que começa com variável como `$HOME/x` ou `%TEMP%\x`) é bloqueada como código do projeto; o falso positivo é aceito.
- [ASSUMPTION] O caminho é resolvido a partir da pasta do evento, sem seguir `cd`: `cd /tmp && echo x > out.txt` é bloqueado fora da implementação (falso positivo aceito; use o caminho completo).
- [ASSUMPTION] Fora da implementação, salvar saída de teste num arquivo do projeto (`npm test > out.txt`) é bloqueado; `/tmp`, pipe e `/dev/null` continuam livres.

## Conflicts found
- A issue diz "only direct, unchained invocations of `keel-state.mjs` are allowed"; o R2 permite `keel-state.mjs` encadeado com trechos que não escrevem `state.json` (por exemplo `node scripts/keel-state.mjs next 2>&1 | head`), porque o que se bloqueia é a escrita, por trecho. Decisão proposta: seguir o R2.
- A issue pede os testes de unidade em `test/keel-state.test.mjs`, mas os casos de `checkCommand` já ficam em `test/pre-tool-use.test.mjs:50`. Decisão proposta: continuar em `test/pre-tool-use.test.mjs`.

## Changes after confirmation
- not applicable
<!-- frozen after approval: end -->
