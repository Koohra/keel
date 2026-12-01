// Reads a terminal command the way the Keel guards need it: in segments of words and redirections,
// and the files each segment writes. Not a full shell parser: the grammar is in
// keel/features/KEEL-76-harden-pretooluse-guard/design.md ("Contracts and data").

const segment = () => ({ words: [], redirects: [] });

// Index of the ) that closes the ( at start, counting nested parentheses outside quotes and comments;
// the end of the text if none.
function closingParen(text, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (quote === "'") { if (char === "'") quote = null; continue; }
    if (char === '\\') { i += 1; continue; }
    if (quote === '"') { if (char === '"') quote = null; continue; }
    if (char === "'" || char === '"') quote = char;
    else if (char === '#' && /[\s(]/.test(text[i - 1] ?? ' ')) i = text.indexOf('\n', i) === -1 ? text.length : text.indexOf('\n', i);
    else if (char === '(') depth += 1;
    else if (char === ')' && (depth -= 1) === 0) return i;
  }
  return text.length;
}

// Commands inside $(...) and backticks of a text bash expands (an unquoted heredoc body).
function substitutions(text) {
  const found = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '$' && text[i + 1] === '(' && text[i + 2] !== '(') {
      const end = closingParen(text, i + 1);
      found.push(text.slice(i + 2, end));
      i = end;
    } else if (text[i] === '`') {
      const end = text.indexOf('`', i + 1) === -1 ? text.length : text.indexOf('`', i + 1);
      found.push(text.slice(i + 1, end));
      i = end;
    }
  }
  return found;
}

// Redirection operator at i (> >> >| >& < << <<- <<< <> <&).
function redirectOp(text, i) {
  if (text[i] === '>') return ['>>', '>|', '>&'].find((op) => text.startsWith(op, i)) ?? '>';
  return ['<<<', '<<-', '<<', '<>', '<&'].find((op) => text.startsWith(op, i)) ?? '<';
}

// Segments (split by &&, ||, ;, |, |&, &, newline, parentheses, $(...) and backticks) with their
// words and redirections. unsafe: background &, subshell, substitution or an unclosed quote.
// The text inside a substitution becomes its own segment and leaves `$` in the outer word.
export function parseShell(command) {
  const text = String(command ?? '');
  const segments = [segment()];
  const stack = [];
  let current = segments[0];
  let word = null;
  let quoted = false;
  let quote = null;
  let pending = null;
  let heredocs = [];
  let unsafe = false;
  const endWord = () => {
    if (word === null) return;
    if (pending) {
      current.redirects.push({ op: pending, target: word });
      if (pending === '<<' || pending === '<<-') heredocs.push({ delimiter: word, strip: pending === '<<-', expands: !quoted });
      pending = null;
    } else current.words.push(word);
    word = null;
    quoted = false;
  };
  const startSegment = () => {
    current = segment();
    segments.push(current);
  };
  const split = () => {
    endWord();
    pending = null;
    startSegment();
  };
  // $(, backtick, <( >( and a ( inside a word keep the outer word; a ( at the start of a word is a subshell.
  const open = (close, substitution) => {
    unsafe = true;
    if (!substitution) endWord();
    pending = null;
    stack.push({ current, word: substitution ? word : null, quote, close, substitution });
    startSegment();
    word = null;
    quote = null;
  };
  const closeLevel = () => {
    endWord();
    pending = null;
    const level = stack.pop();
    quote = level.quote;
    if (level.substitution) {
      current = level.current;
      word = `${level.word ?? ''}$`;
    } else startSegment();
  };
  // Commands of the $(...) and backticks in a text bash expands become segments of their own.
  const addSubstitutions = (expanded) => {
    for (const inner of substitutions(expanded)) {
      unsafe = true;
      segments.push(...parseShell(inner).segments);
    }
  };
  // Heredoc bodies are data, but an unquoted delimiter lets bash run their $(...) and backticks.
  const readHeredocs = (start) => {
    let i = start;
    for (const { delimiter, strip, expands } of heredocs) {
      const body = [];
      while (i < text.length) {
        const end = text.indexOf('\n', i) === -1 ? text.length : text.indexOf('\n', i);
        const line = text.slice(i, end).replace(/\r$/, '');
        i = end + 1;
        if ((strip ? line.replace(/^\t+/, '') : line) === delimiter) break;
        body.push(line);
      }
      if (expands) addSubstitutions(body.join('\n'));
    }
    heredocs = [];
    return i - 1;
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (quote === "'") {
      if (char === "'") quote = null; else word += char;
      continue;
    }
    if (char === '`') {
      if (stack.at(-1)?.close === '`') closeLevel(); else open('`', true);
      continue;
    }
    // Arithmetic $(( )) and (( )), only when the inner ( closes right before the outer ): its << is a shift,
    // not a heredoc, but bash runs the $(...) inside it. ((cmd) ) is a nested subshell, read as usual.
    const arithmetic = (char === '$' && next === '(' && text[i + 2] === '(') || (char === '(' && next === '(' && word === null && !quote);
    const start = char === '$' ? i + 1 : i;
    const end = arithmetic ? closingParen(text, start) : -1;
    if (arithmetic && closingParen(text, start + 1) === end - 1) {
      addSubstitutions(text.slice(start, end));
      word = `${word ?? ''}$`;
      i = end;
      continue;
    }
    if (char === '$' && next === '(') { i += 1; open(')', true); continue; }
    if (quote === '"') {
      if (char === '"') quote = null;
      else if (char === '\\' && i + 1 < text.length) word += text[(i += 1)];
      else word += char;
      continue;
    }
    if (char === "'" || char === '"') { quote = char; quoted = true; word ??= ''; continue; }
    // \ escapes a space or a shell character; before anything else it stays, as in a Windows path.
    if (char === '\\' && i + 1 < text.length) {
      i += 1;
      if (text[i] !== '\n') word = (word ?? '') + (/[\s;&|<>()$`"'#\\]/.test(text[i]) ? '' : '\\') + text[i];
      quoted = true;
      continue;
    }
    if (char === '#' && word === null) {
      while (i + 1 < text.length && text[i + 1] !== '\n') i += 1;
      continue;
    }
    // name() starts a function definition: its body is read as commands.
    if (char === '(' && /^\(\s*\)/.test(text.slice(i))) {
      i = text.indexOf(')', i);
      split();
      continue;
    }
    if (char === '(') { open(')', word !== null); continue; }
    if (char === ')') {
      if (stack.at(-1)?.close === ')') closeLevel(); else split();
      continue;
    }
    if (char === '>' || char === '<') {
      if (word !== null && /^\d+$/.test(word) && !pending) word = null; else endWord();
      const op = redirectOp(text, i);
      i += op.length - 1;
      if (text[i + 1] === '(') { i += 1; open(')', true); continue; }
      pending = op;
      continue;
    }
    if (char === '&') {
      endWord();
      if (next === '>') {
        pending = text[i + 2] === '>' ? '&>>' : '&>';
        i += pending.length - 1;
        continue;
      }
      if (next === '&') i += 1; else unsafe = true;
      split();
      continue;
    }
    if (char === '|') {
      if (next === '|' || next === '&') i += 1;
      split();
      continue;
    }
    if (char === ';') { split(); continue; }
    if (char === '\n') {
      endWord();
      if (heredocs.length) i = readHeredocs(i + 1);
      split();
      continue;
    }
    if (/\s/.test(char)) { endWord(); continue; }
    word = (word ?? '') + char;
  }
  if (quote || stack.length) unsafe = true;
  endWord();
  if (heredocs.length) readHeredocs(text.length);
  return { segments, unsafe };
}

const SINKS = new Set(['/dev/null', '/dev/stdout', '/dev/stderr', 'nul', '$null']);
// Words before the program: reserved words of compound commands and programs that run the next word.
const RESERVED = new Set(['if', 'then', 'else', 'elif', 'while', 'until', 'do', '!', '{', '}']);
// Prefixes and their options that take a value. env -S holds the command itself: segmentTargets reads it.
const PREFIX_VALUES = {
  sudo: ['-u', '-g', '-C', '-p', '-h', '-D'], env: ['-u', '-C', '-S', '--split-string'], nice: ['-n'],
  exec: ['-a'], time: ['-o', '-f'], command: [], nohup: [],
};
const GIT_VALUES = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path']);
const ALL_ARGS = new Set([
  'tee', 'rm', 'rmdir', 'unlink', 'touch', 'truncate', 'mkdir', 'mv', 'tee-object',
  'set-content', 'add-content', 'out-file', 'new-item', 'remove-item', 'move-item', 'clear-content',
]);
const LAST_ARG = new Set(['cp', 'install', 'ln', 'copy-item']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'pwsh', 'powershell']);
const INTERPRETERS = new Set(['node', 'python', 'python3', 'py', 'ruby', 'perl', 'php', 'deno', 'bun']);
const CODE_OPTION = /^(-[a-z]*[epc]|--eval|--print)(=|$)/i;
const WRITE_API = /writeFile|appendFile|createWriteStream|copyFile|rename|unlink|\brm(Sync|dir)?\b|mkdir|\bopen\s*\([^)]*,\s*['"][wax+>]|write_text|write_bytes|Set-Content|Out-File|truncate/i;

const isOption = (word) => word.startsWith('-');

// Index of the program: after assignments, reserved words, `function <name>` and prefixes with their options.
function programIndex(words) {
  let i = 0;
  let prefix = null;
  while (i < words.length) {
    if (/^[A-Za-z_]\w*=/.test(words[i]) || RESERVED.has(words[i])) i += 1;
    else if (words[i] === 'function') i += 2;
    else if (Object.hasOwn(PREFIX_VALUES, words[i])) {
      prefix = words[i];
      i += 1;
    } else if (prefix && isOption(words[i])) i += PREFIX_VALUES[prefix].includes(words[i]) ? 2 : 1;
    else break;
  }
  return i;
}

// git subcommand and its arguments, after global options such as -C <path> and -c <name=value>.
function gitArgs(args) {
  let i = 0;
  while (i < args.length && isOption(args[i])) i += GIT_VALUES.has(args[i]) ? 2 : 1;
  return args.slice(i);
}

// sed -i and perl -i: the files, without the script (the first word, or the value of -e/-f).
function inPlaceFiles(args) {
  const files = [];
  let script = false;
  for (let i = 0; i < args.length; i += 1) {
    if (['-e', '-f', '--expression', '--file'].includes(args[i])) { script = true; i += 1; continue; }
    if (!isOption(args[i])) files.push(args[i]);
  }
  return script ? files : files.slice(1);
}

// Code given by option: -c '...', -lc '...', -Command '...', --eval=... ; null without one.
function inlineCode(args, option) {
  const index = args.findIndex((arg) => option.test(arg));
  if (index === -1) return null;
  const glued = /=(.*)$/s.exec(args[index]);
  return glued ? glued[1] : args[index + 1] ?? null;
}

// Files a segment writes to: { path } as typed, or { path: null, code } when the file is in code.
function segmentTargets({ words, redirects }) {
  const targets = redirects
    .filter(({ op, target }) => op.includes('>') && !(op === '>&' && /^(\d+|-)$/.test(target)))
    .map(({ target }) => target)
    .filter((target) => !SINKS.has(target.toLowerCase()));
  const start = programIndex(words);
  const program = (words[start] ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
  const args = words.slice(start + 1);
  const plain = args.filter((arg) => !isOption(arg));
  const found = [];
  const split = words.findIndex((word, i) => ['-S', '--split-string'].includes(word) && words.slice(0, i).includes('env'));
  if (split !== -1) found.push(...writeTargets(words[split + 1] ?? ''));
  if (ALL_ARGS.has(program)) targets.push(...plain);
  else if (LAST_ARG.has(program) && plain.length) targets.push(plain.at(-1));
  else if (program === 'dd') targets.push(...args.filter((arg) => arg.startsWith('of=')).map((arg) => arg.slice(3)));
  else if (program === 'git') {
    const [subcommand, ...rest] = gitArgs(args);
    if (['rm', 'mv'].includes(subcommand)) targets.push(...rest.filter((arg) => !isOption(arg)));
  }
  else if ((program === 'sed' || program === 'perl') && args.some((arg) => /^-[a-zA-Z]*i/.test(arg) || arg.startsWith('--in-place'))) {
    targets.push(...inPlaceFiles(args));
  } else if (program === 'eval') found.push(...writeTargets(args.join(' ')));
  else if (SHELLS.has(program)) {
    const code = inlineCode(args, /^(-[a-z]*c[a-z]*|-command)$/i);
    if (code !== null) found.push(...writeTargets(code));
  } else if (INTERPRETERS.has(program)) {
    const code = inlineCode(args, CODE_OPTION);
    if (code && WRITE_API.test(code)) found.push({ path: null, code });
  }
  return [...targets.map((target) => (/^[$%~]/.test(target) ? { path: null, code: target } : { path: target.replace(/\\/g, '/') })), ...found];
}

// Files the command writes: { path } with / for \, or { path: null, code } when the hook cannot tell
// the file (code of an interpreter, or a path that starts with $, % or ~, kept in code).
export function writeTargets(command) {
  return parseShell(command).segments.flatMap(segmentTargets);
}
