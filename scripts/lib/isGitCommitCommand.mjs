// Pure: shell command string -> true iff some segment invokes `git commit`.
// Segments are split on &&, ||, ;, |, a lone & and newlines (outside quotes).

const SEPARATORS = new Set([';', '|', '&', '\n', '\r']);
const OPTIONS_WITH_VALUE = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--exec-path',
  '--super-prefix',
  '--config-env',
]);

const SUDO_OPTIONS_WITH_VALUE = new Set(['-u', '-g', '-h', '-p', '-C', '-D', '-r', '-t', '-U']);

/** Split into segments of tokens, honoring simple single/double quotes. */
function tokenize(input) {
  const segments = [];
  let tokens = [];
  let cur = '';
  let has = false;
  let quote = null;

  const endToken = () => {
    if (has) tokens.push(cur);
    cur = '';
    has = false;
  };
  const endSegment = () => {
    endToken();
    if (tokens.length) segments.push(tokens);
    tokens = [];
  };

  for (const ch of input) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
    } else if (SEPARATORS.has(ch)) {
      endSegment();
    } else if (/\s/.test(ch)) {
      endToken();
    } else {
      cur += ch;
      has = true;
    }
  }
  endSegment();
  return segments;
}

function isGitToken(token) {
  const base = token.split(/[\\/]/).pop().toLowerCase();
  return base === 'git' || base === 'git.exe';
}

function segmentIsGitCommit(tokens) {
  let i = 0;
  // Prefixes: env assignments, sudo (with its flags), command, env.
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t) || t === 'command' || t === 'env') {
      i++;
    } else if (t === 'sudo') {
      i++;
      while (i < tokens.length && tokens[i].startsWith('-')) {
        i += SUDO_OPTIONS_WITH_VALUE.has(tokens[i]) ? 2 : 1;
      }
    } else {
      break;
    }
  }
  if (i >= tokens.length || !isGitToken(tokens[i])) return false;
  i++;
  while (i < tokens.length) {
    const t = tokens[i];
    if (!t.startsWith('-')) return t === 'commit';
    i += OPTIONS_WITH_VALUE.has(t) ? 2 : 1;
  }
  return false;
}

export function isGitCommitCommand(commandString) {
  if (typeof commandString !== 'string') return false;
  return tokenize(commandString).some(segmentIsGitCommit);
}
