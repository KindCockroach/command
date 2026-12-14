/** A search that is only card numbers ("1519", "#1519, 1524 1530") → those numbers, else null. */
export function cardNumbers(q: string): number[] | null {
  const parts = q.split(/[\s,;]+/).filter(Boolean)
  if (!parts.length || !parts.every(p => /^#?\d+$/.test(p))) return null
  return Array.from(new Set(parts.map(p => Number(p.replace('#', '')))))
}
