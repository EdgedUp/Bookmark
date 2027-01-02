/**
 * Compact count formatting helper kept separate from the full
 * conversionDiagnostics module so eager UI chrome (TopToolbar) does
 * not pull diagnostics bundle logic into entry JS.
 */
export function formatCompactCount(value: number): string {
  if (value < 1000) return String(value);
  if (value < 10000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (value < 1000000) return `${Math.round(value / 1000)}k`;
  return `${(value / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
}
