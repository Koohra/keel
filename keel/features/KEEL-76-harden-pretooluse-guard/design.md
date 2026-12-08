# Design — KEEL-76

Requirements: requirements.md · Status: approved by Miguel on 2026-12-01

<!-- frozen after approval: start -->
Trigger: cross-cutting — segurança dos portões: o que a IA pode rodar no terminal em cada fase; e new structure — um leitor de comandos compartilhado em `scripts/`.

## Approach
Um módulo novo, `scripts/shell.mjs`, lê o comando em trechos com palavras e redirecionamentos (gramática abaixo) e diz que arquivos cada trecho escreve. O `checkCommand` deixa de olhar o texto inteiro: bloqueia se algum alvo de escrita se chama `state.json`, e as exceções por `git ` no início e por `keel-state.mjs` em qualquer lugar somem, porque o trecho que só chama o `keel-state.mjs` ou faz `git checkout`/`git restore` não escreve nada pela gramática (R1, R2). O hook passa os alvos de escrita do comando, resolvidos a partir da pasta do evento, pelo mesmo `checkEdit` das ferramentas de edição; alvo que não dá para identificar vale como código do projeto, e o caminho de hoje decide sem história ativa (libera) e com `state.json` ilegível (bloqueia código) (R3, R4). Sem raiz do projeto, só o `checkCommand` roda, como hoje. O `isReadOnlyCommand` do revisor do Codex passa a usar o mesmo leitor, com as mesmas recusas de hoje (R5).

## Code map
| Path | What changes | Reuse / do not touch |
|---|---|---|
| `scripts/shell.mjs` (novo) | `parseShell(command)` e `writeTargets(command)` | só `node:`; sem import de outro módulo de `scripts/` |
| `scripts/codex-reviewer.mjs:44` (`segments`), `:94` (`isReadOnlyCommand`) | `segments` sai; `isReadOnlyCommand` usa `parseShell` | `READERS`, `isReader`, `FIND_WRITERS`, `SED_PRINT` não mudam |
| `scripts/keel-state.mjs:259` (`SHELL_WRITE`), `:263` (`checkCommand`) | regex e exceções saem; decisão por `writeTargets` | mesmo motivo de bloqueio |
| `scripts/keel-state.mjs:269` (`isProjectSource`), `:275` (`checkEdit`) | caminho `null` (alvo desconhecido) vale como código do projeto | regra de `state.json` e de fase iguais |
| `scripts/hooks/pre-tool-use.mjs:54` | caminhos = alvos do `editTargets` + alvos de escrita do comando de terminal | ramo de `state.json` ilegível (`:63`), portão do `git commit` (`:42`) |
| `test/pre-tool-use.test.mjs:50`, `test/codex-reviewer.test.mjs` | casos novos de `checkCommand` e do hook; casos do revisor não mudam | `storyRepo`, `implementationState` |
| `CHANGELOG.md` | entrada da KEEL-76 | — |

## Contracts and data
Gramática dos trechos (o que o leitor entende; o resto é palavra comum):
- Palavra: texto sem espaço; aspas simples guardam tudo; aspas duplas e `\` escapam um caractere; `\` seguido de quebra de linha some; aspas sem fechar vão até o fim (`unsafe`).
- Comentário: `#` no início de uma palavra, fora de aspas, vai até a quebra de linha.
- Separadores de trecho: `&&`, `||`, `;`, `|`, `|&`, `&`, quebra de linha, `(`, `)`, `$(`, crase. `&` sozinho, parêntese, `$(` e crase marcam `unsafe` (fundo, subshell, substituição); o texto de dentro vira trecho próprio.
- Redirecionamento: `[n]>`, `>>`, `>|`, `&>`, `&>>`, `[n]>&m`, `<`, `<>`, `<<`, `<<-`, `<<<`; a palavra seguinte é o alvo. Escreve arquivo o operador com `>`, salvo `>&` para número ou `-` (cópia de descritor). `<<` e `<<-`: o alvo é o delimitador e as linhas até ele são dado, não comando.
- Alvos de escrita de um trecho, depois de pular `VAR=valor`, `sudo`, `env` e `command`:
  - redirecionamento que escreve, exceto `/dev/null`, `/dev/stdout`, `/dev/stderr`, `nul`, `$null`;
  - `tee`, `rm`, `rmdir`, `unlink`, `touch`, `truncate`, `mkdir`, `mv`, `Set-Content`, `Add-Content`, `Out-File`, `New-Item`, `Remove-Item`, `Move-Item`, `Clear-Content`: todo argumento que não começa com `-`;
  - `cp`, `install`, `ln`, `Copy-Item`: o último argumento que não começa com `-`; `dd`: o valor de `of=`;
  - `sed` e `perl` com `-i`: os argumentos que não começam com `-`, menos o script (o primeiro, sem `-e`; ou o valor de `-e`/`-f`);
  - `git rm`, `git mv`: os argumentos depois do subcomando;
  - `bash`, `sh`, `zsh`, `pwsh`, `powershell` com `-c`/`-Command`, e `eval`: os alvos do texto lido de novo pela mesma gramática;
  - `node`, `python`, `python3`, `py`, `ruby`, `perl`, `php`, `deno`, `bun` com `-e`/`-p`/`-c`/`--eval`: alvo desconhecido, se o código tem função de escrita (`writeFile`, `appendFile`, `createWriteStream`, `copyFile`, `rename`, `unlink`, `rm`, `mkdir`, `open(` com `w`/`a`, `write_text`, `Set-Content`, `Out-File`).
- Programa comparado pelo nome do arquivo, sem `.exe` e sem diferença de maiúscula.

`writeTargets(command)` devolve `[{ path }]`: `path` é o texto do alvo com `\` trocado por `/`, ou `null` quando desconhecido (código inline, ou alvo que começa com `$`, `%` ou `~`), com `code` (o código) quando vem de interpretador. `checkCommand` bloqueia alvo cujo nome é `state.json` (sem diferença de maiúscula) ou alvo `null` cujo código cita `state.json`. No hook, `path` vira caminho relativo à raiz (`relative(root, resolve(cwd, path))`) e passa pelo `checkEdit`; `null` também, valendo como código do projeto.

## New structure and rationale
| Element | Kind (interface, layer, mapper/DTO, module, helper, dependency) | Rationale (R#, 2nd implementation, external port, published boundary, 3rd occurrence) | Simpler alternative and why not |
|---|---|---|---|
| `scripts/shell.mjs` | module | R5; segunda e terceira leitura de comando (revisor do Codex, `checkCommand`, alvos do hook) | deixar o leitor no `codex-reviewer.mjs` e importá-lo do `keel-state.mjs`: o módulo do revisor gera TOML e não é lugar de regra do guard |

## Alternatives considered
| Option | For | Against | Why not |
|---|---|---|---|
| Lista de comandos permitidos fora da implementação (só leitura) | fecha mais portas | bloqueia `npm test`, scripts do Keel e tudo que a IA usa para ler e testar | a issue pede não bloquear comando legítimo nas fases antes da implementação |
| Regex melhorada no texto inteiro | mudança pequena | continua sem saber onde termina um trecho, nem o que é comentário ou heredoc | é a causa do bypass |
| Parser completo de POSIX/PowerShell | exato | muito código, fora do escopo da issue | gramática de trechos basta para os bypasses citados |

## Cross-cutting concerns
Security: fecha os dois bypasses da issue; escrita feita por programa que o comando roda (scripts, build, `xargs`, `find -exec`) continua fora (Out of scope) · Privacy: not applicable · Performance: uma passada pelo texto do comando por chamada · Observability: o motivo do bloqueio diz a fase ou manda usar o `keel-state.mjs` · Migration/rollback: nenhum dado muda; reverter é voltar os três arquivos

## Risks and pattern breaks
- Falso positivo fora da implementação (alvo desconhecido, `cd` não seguido, saída salva no projeto): aceito nas suposições do requirements.md; o motivo diz a fase, e a IA pode usar `/tmp` ou as ferramentas de edição para `keel/`.
- O revisor do Codex muda de leitor: os casos de `test/codex-reviewer.test.mjs` ficam iguais e cobrem as recusas.

## ADR candidate?
No — módulo interno de `scripts/` sem dependência nova; segue ADR-002 (hook bloqueia o que está fora da fase) e ADR-004.
<!-- frozen after approval: end -->
