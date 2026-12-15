/**
 * A restyle of a whole drawing by rules, as a plain list of operations: a near black background with another
 * shape theme, then one rule each for every connector, every zone, every plain box, note and text, and every
 * icon. `src/samples/factory/restyle.test.ts` lays it on every example and holds that no run and no finding of
 * the check changes; the last row then lays a look on the whole drawing. A new field of the look of a drawing
 * adds its rule here.
 */
export const RESTYLE: readonly unknown[] = [
  { op: 'setSettings', background: '#070b12', shapeTheme: 'slate' },
  { op: 'updateWhere', connectors: {}, set: { style: { color: '#5eead4', width: 3, dash: 'dashed', opacity: 0.8 } }, everywhere: true },
  { op: 'updateWhere', shapes: { kind: 'zone' }, set: { style: { fill: '#22d3ee', stroke: '#5eead4', opacity: 0.3 } }, everywhere: true },
  { op: 'updateWhere', shapes: { kind: ['box', 'roundedBox', 'note', 'text'] }, set: { style: { fill: '#0b1220', textColor: '#e2e8f0' } }, everywhere: true },
  { op: 'updateWhere', shapes: {}, set: { style: { iconMode: 'mono' } }, everywhere: true },
  { op: 'setSettings', palette: 'neon' },
]

/** Where each rule of `RESTYLE` stands, for a test that reads the answer of one rule. */
export const RESTYLE_AT = { settings: 0, connectors: 1, zones: 2 } as const
