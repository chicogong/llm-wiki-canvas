export type CodeTokenKind = "plain" | "comment" | "string" | "keyword" | "number" | "property" | "punctuation";

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

const KEYWORDS = new Set([
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
  "def", "default", "delete", "do", "elif", "else", "enum", "export", "extends",
  "false", "finally", "for", "from", "function", "if", "import", "in", "interface",
  "let", "match", "new", "nil", "none", "null", "of", "pass", "private", "public",
  "readonly", "return", "self", "static", "struct", "super", "switch", "this",
  "throw", "true", "try", "type", "typeof", "undefined", "var", "void", "while", "yield",
]);

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$-]*)(?=\s*:)|\b([A-Za-z_$][\w$]*)\b|([{}[\]():;,=<>+\-*/|&!?]+)/g;

export function tokenizeCode(code: string, lang?: string): CodeToken[] {
  const normalizedLang = (lang ?? "").trim().toLowerCase();
  const hashComment = !normalizedLang || ["bash", "sh", "zsh", "shell", "py", "python", "yaml", "yml", "toml", "rb", "ruby"].includes(normalizedLang);
  const tokens: CodeToken[] = [];
  let last = 0;

  for (const match of code.matchAll(TOKEN_RE)) {
    const start = match.index ?? 0;
    if (start > last) {
      tokens.push({ kind: "plain", text: code.slice(last, start) });
    }
    const full = match[0];
    if (match[1]) {
      if (full.startsWith("#") && !hashComment) {
        tokens.push({ kind: "plain", text: full });
      } else {
        tokens.push({ kind: "comment", text: full });
      }
    } else if (match[2]) {
      tokens.push({ kind: "string", text: full });
    } else if (match[3]) {
      tokens.push({ kind: "number", text: full });
    } else if (match[4]) {
      tokens.push({ kind: KEYWORDS.has(match[4]) ? "keyword" : "property", text: full });
    } else if (match[5]) {
      tokens.push({ kind: KEYWORDS.has(match[5]) ? "keyword" : "plain", text: full });
    } else if (match[6]) {
      tokens.push({ kind: "punctuation", text: full });
    } else {
      tokens.push({ kind: "plain", text: full });
    }
    last = start + full.length;
  }

  if (last < code.length) {
    tokens.push({ kind: "plain", text: code.slice(last) });
  }
  return tokens;
}
