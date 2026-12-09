// RFC 4180 CSV codec (atom-core task 3.6; realises Property 8).
// Round-trip total over tables with >= 1 row and >= 1 field per row.

function encodeField(f: string): string {
  return /[",\r\n]/.test(f) ? '"' + f.replace(/"/g, '""') + '"' : f;
}

export function csvEncodeRow(fields: readonly string[]): string {
  return fields.map(encodeField).join(",");
}

export function csvEncode(rows: readonly (readonly string[])[]): string {
  return rows.map(csvEncodeRow).join("\r\n");
}

export function csvParse(text: string): string[][] {
  // An empty document denotes a single empty field (the inverse of csvEncode([[""]])).
  if (text === "") return [[""]];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ",") { row.push(field); field = ""; i++; continue; }
    if (c === "\r" && text[i + 1] === "\n") {
      row.push(field); rows.push(row); row = []; field = ""; i += 2; continue;
    }
    if (c === "\n" || c === "\r") {
      row.push(field); rows.push(row); row = []; field = ""; i++; continue;
    }
    field += c; i++;
  }
  row.push(field); rows.push(row);
  return rows;
}