import type { Importer } from '../result'

/** What an Excalidraw file is told of the kinds that are left out of it: its own kind, and the shared kinds that mean something else in such a file. */
export const LEFT_OUT: NonNullable<Importer['leftOut']> = {
  drawings: { one: '1 line or drawing by hand', several: (n) => `${n} lines and drawings by hand` },
  looseConnectors: { one: '1 arrow that ends on no shape', several: (n) => `${n} arrows that end on no shape` },
  otherShapes: { one: '1 web embed, now a plain box', several: (n) => `${n} web embeds, now plain boxes` },
  styles: { one: '1 arrowhead of another kind, now a plain arrow', several: (n) => `${n} arrowheads of another kind, now plain arrows` },
  links: { one: '1 link', several: (n) => `${n} links` },
  merged: { one: '1 group inside a group, merged into it', several: (n) => `${n} groups inside groups, merged into them` },
}

/** The refusals of this reader's own, by their keys. */
export const REFUSALS = {
  library: { why: 'is a library of Excalidraw shapes, not a drawing' },
} as const satisfies NonNullable<Importer['refusals']>
