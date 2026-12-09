// Manifest YAML codec (atom-core task 3.4; Req 21.17/21.20/21.22, 20.5; Properties 6, 7).
// Every string value is emitted quoted; projector_code is always a quoted string;
// reading rejects an unquoted projector_code naming the file and 1-based line.

export class ManifestError extends Error {
  readonly file: string;
  readonly line: number;
  constructor(file: string, line: number, message: string) {
    super(message);
    this.name = "ManifestError";
    this.file = file;
    this.line = line;
  }
}

type Scalar = string | number | boolean;
export type Node = Scalar | Node[] | { [k: string]: Node };

const quote = (s: string): string => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const emitScalar = (v: Scalar, forceQuote: boolean): string =>
  typeof v === "string" ? quote(v) : forceQuote ? quote(String(v)) : String(v);

function emit(obj: { [k: string]: Node }, indent: number): string {
  const pad = " ".repeat(indent);
  let out = "";
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v)) {
      if (v.length === 0) { out += pad + k + ": []\n"; continue; }
      out += pad + k + ":\n";
      for (const item of v) out += pad + "  - " + emitScalar(item as Scalar, false) + "\n";
    } else if (v !== null && typeof v === "object") {
      out += pad + k + ":\n" + emit(v as { [k: string]: Node }, indent + 2);
    } else {
      out += pad + k + ": " + emitScalar(v as Scalar, k === "projector_code") + "\n";
    }
  }
  return out;
}

export function writeManifest(obj: { [k: string]: Node }): string {
  return emit(obj, 0);
}

function unquote(token: string): string {
  const inner = token.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "\\" && i + 1 < inner.length) { out += inner[i + 1]; i++; }
    else out += inner[i];
  }
  return out;
}

function parseScalarToken(token: string, file: string, line: number, key: string | null): Scalar {
  const t = token.trim();
  const quoted = t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"';
  if (key === "projector_code" && !quoted) {
    throw new ManifestError(file, line, "projector_code must be a quoted string");
  }
  if (quoted) return unquote(t);
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d+\.\d+$/.test(t)) return parseFloat(t);
  return t;
}

export function readManifest(text: string, file: string): { [k: string]: Node } {
  const lines = text.split("\n");
  let i = 0;
  function parseBlock(indent: number): Node {
    const obj: { [k: string]: Node } = {};
    let arr: Node[] | null = null;
    while (i < lines.length) {
      const raw = lines[i];
      if (raw.trim() === "") { i++; continue; }
      const ind = (raw.match(/^ */) as RegExpMatchArray)[0].length;
      if (ind < indent) break;
      if (ind > indent) throw new ManifestError(file, i + 1, "unexpected indentation");
      const content = raw.slice(indent);
      if (content.startsWith("- ")) {
        (arr ??= []).push(parseScalarToken(content.slice(2), file, i + 1, null));
        i++;
        continue;
      }
      const m = content.match(/^([A-Za-z0-9_]+):(?:[ ]+(.*))?$/);
      if (!m) throw new ManifestError(file, i + 1, "malformed line");
      const key = m[1];
      const rest = m[2];
      if (rest === undefined) { i++; obj[key] = parseBlock(indent + 2); }
      else if (rest === "[]") { obj[key] = []; i++; }
      else { obj[key] = parseScalarToken(rest, file, i + 1, key); i++; }
    }
    return arr !== null ? arr : obj;
  }
  return parseBlock(0) as { [k: string]: Node };
}