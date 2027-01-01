/** Crowded drawings of a made-up bicycle shop, for the rows on notes that try operations. */

/** Shelves in rows with thirty connectors between them, by chance but the same each time. */
export function shelves(seed: number): object[] {
  let at = seed
  const any = (count: number): number => {
    at = (at * 1103515245 + 12345) % 2147483648
    return Math.floor((at / 2147483648) * count)
  }
  const shapes = Array.from({ length: 24 }, (_, i) => ({ op: 'addShape', id: `s${i}`, kind: 'box', label: `Shelf ${i}`, position: { x: (i % 5) * 240 + 20 * any(4), z: Math.floor(i / 5) * 160 + 20 * any(3) }, size: { width: 120 + 20 * any(4), depth: 80 } }))
  const connectors = Array.from({ length: 30 }, (_, i) => {
    const from = any(24)
    return { op: 'connect', id: `c${i}`, from: `s${from}`, to: `s${(from + 1 + any(23)) % 24}` }
  })
  return [...shapes, ...connectors]
}
