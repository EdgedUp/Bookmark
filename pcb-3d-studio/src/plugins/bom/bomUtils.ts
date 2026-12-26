/**
 * Pure BOM RefDes range expansion helper (kept separate from `bomExtractor.ts`
 * so `teamcenterBom.ts` does not pull `read-excel-file` into the initial chunk).
 */
export function expandRefDesList(raw: string): string[] {
  const out: string[] = [];
  const tokens = String(raw || '')
    .replace(/\s*[-–]\s*/g, '-')
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const rangeMatch = /^([A-Za-z_]+)(\d+)\s*[-–]\s*(?:([A-Za-z_]+))?(\d+)$/.exec(token);
    if (rangeMatch) {
      const prefix = rangeMatch[1];
      const prefixEnd = rangeMatch[3];
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[4]);
      if (
        (!prefixEnd || prefixEnd.toUpperCase() === prefix.toUpperCase()) &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        end >= start &&
        end - start <= 500
      ) {
        const pad = rangeMatch[2].length;
        for (let n = start; n <= end; n++) {
          const numStr = rangeMatch[2].startsWith('0') ? String(n).padStart(pad, '0') : String(n);
          out.push(`${prefix}${numStr}`);
        }
        continue;
      }
    }
    out.push(token);
  }
  return out;
}
