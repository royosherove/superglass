import { legendsStanding } from '../../api/legendStanding'
import { coloursSaid } from '../../commands/defs/legendOfLines'
import { fillNamed, fillsInUse } from '../../look/fillsInUse'
import { PALETTE } from '../../model/defaults'
import type { ArchDocument, Color } from '../../model/types'

/** A row of the window: a fill, how it is seen on the stage, how many shapes wear it, and what it means. */
export interface ColourRow {
  colour: Color
  /** The name of a colour of the palette, else the colour as it is written. */
  name: string
  seen: Color
  count: number
  words: string
}

/**
 * The rows that the window opens with: what the legend that stands says, in its order, then every other fill in
 * use, the most worn first, with no words.
 */
export function colourRows(drawing: ArchDocument): ColourRow[] {
  const legend = new Set(legendsStanding(drawing).shapes)
  const fills = fillsInUse(Object.values(drawing.nodes).filter((node) => !legend.has(node.id)), drawing.settings)
  const said = coloursSaid(drawing)
  const known = new Set(said.map(({ colour }) => colour))
  const rows = [...said, ...fills.filter(({ colour }) => !known.has(colour)).map(({ colour }) => ({ colour, words: '' }))]
  return rows.map(({ colour, words }) => {
    const worn = fillNamed(fills, colour)
    return { colour, name: PALETTE.find((swatch) => swatch.color === colour)?.name ?? colour, seen: worn?.seen.line ?? worn?.seen.fill ?? colour, count: worn?.count ?? 0, words }
  })
}

/** Whether the legend that stands lists styles of connector. */
export const listsLines = (drawing: ArchDocument): boolean => legendsStanding(drawing).shapes.some((id) => id.includes('-sample-'))
