import { CONCEPT_GROUPS, CONCEPTS } from '../model/defaults'
import type { ConceptGroup, ConceptSpec } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { startDiagram } from './builder'
import { background, layerTint } from './palette'

/**
 * The shape pack: every concept of the software-factory pack on one sheet, section by section, each section
 * under its name. No connectors and no data flow: it is a catalogue, not a diagram.
 *
 * It is the place to look at a shape theme and to compare themes: switch the theme and the whole sheet changes.
 * It is laid out from the concept catalogue itself, so a concept added to the pack turns up here without
 * anyone touching this file.
 *
 * The sheet is three wide columns of sections, filled top to bottom in the order of the concept library and
 * balanced so the columns end at about the same height. Every concept sits in the middle of a cell that has
 * room for the widest basic shape and, below a piece of artwork, for a caption of two or three lines.
 */

/** The general-purpose vocabularies come after the factory pack in the library and are not part of it. */
const NOT_THE_PACK: readonly ConceptGroup[] = ['Flow', 'Architecture']

/** Sections of the software-factory pack, in the order of the concept library. */
export const FACTORY_SECTIONS: readonly ConceptGroup[] = CONCEPT_GROUPS.filter((group) => !NOT_THE_PACK.includes(group))

/** The concepts of one section, in the order of the concept library. */
export function conceptsOf(section: ConceptGroup): ConceptSpec[] {
  return CONCEPTS.filter((concept) => concept.group === section)
}

/** Cells of the grid. The widest basic shape is 190 across, the deepest 130; artwork has a caption underneath. */
const CELL = { width: 220, depth: 200 } as const
/** Concepts in one row of a section. */
const PER_ROW = 5
/** Sections stand side by side in this many columns, with a gutter between them. */
const COLUMNS = 3
const GUTTER = 100
/** From the middle of a section's heading to the middle of its first row, and from its last row to the next heading. */
const HEADING_TO_ROW = 140
const ROW_TO_HEADING = 200

const HEADING_FONT = 40
/** Width of a heading's text, per character, as a fraction of its font size: generous, so it never wraps. */
const HEADING_CHAR = 0.62

/** A zone is as large as what it holds; here it holds nothing, so it is cut down to the size of a cell. */
const ZONE_SIZE = { width: 180, depth: 120 } as const

interface Section {
  name: ConceptGroup
  concepts: ConceptSpec[]
  rows: number
  /** From the middle of the heading to the middle of the next section's heading. */
  height: number
}

const keyOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

/** A whole number of grid squares (20 units), so that whatever is offset by it stays on the grid. */
const onGrid = (value: number) => Math.round(value / 20) * 20

export function factoryPack(theme?: string): ArchDocument {
  const d = startDiagram('Shape pack', { background: background('blueprint'), shapeTheme: theme })
  d.layer('pack', { name: 'Software factory pack', color: layerTint('blue') })

  const sections: Section[] = FACTORY_SECTIONS.map((name) => {
    const concepts = conceptsOf(name)
    const rows = Math.ceil(concepts.length / PER_ROW)
    return { name, concepts, rows, height: HEADING_TO_ROW + (rows - 1) * CELL.depth + ROW_TO_HEADING }
  }).filter((section) => section.concepts.length > 0)

  // Fill the columns in order, moving on when a section would take a column further past its share than short of it.
  const share = sections.reduce((sum, section) => sum + section.height, 0) / COLUMNS
  const columns: Section[][] = [[]]
  let filled = 0
  for (const section of sections) {
    if (columns.length < COLUMNS && filled > 0 && filled + section.height / 2 > share) {
      columns.push([])
      filled = 0
    }
    columns[columns.length - 1].push(section)
    filled += section.height
  }

  // Centre the sheet on the origin. The last row of the tallest column has captions under it, not a heading.
  const columnPitch = PER_ROW * CELL.width + GUTTER
  const width = (columns.length - 1) * columnPitch + (PER_ROW - 1) * CELL.width
  const tallest = Math.max(...columns.map((column) => column.reduce((sum, section) => sum + section.height, 0)))
  const left = onGrid(-width / 2)
  const top = onGrid(-(tallest - ROW_TO_HEADING) / 2)

  columns.forEach((column, c) => {
    const x0 = left + c * columnPitch
    let z = top
    for (const section of column) {
      // The heading starts where the first cell starts. Text is centred in its shape, so the shape is made as
      // wide as its words: a whole number of grid squares more than a cell, which keeps its centre on the grid.
      const words = section.name.length * HEADING_FONT * HEADING_CHAR
      const headingWidth = CELL.width + 40 * Math.max(0, Math.ceil((words - CELL.width) / 40))
      d.shape('pack', `heading_${keyOf(section.name)}`, {
        kind: 'text',
        label: section.name,
        at: [x0 - CELL.width / 2 + headingWidth / 2, z],
        size: { width: headingWidth, depth: 60 },
        style: { fontSize: HEADING_FONT },
      })
      section.concepts.forEach((concept, i) => {
        d.shape('pack', keyOf(concept.id), {
          concept: concept.id,
          at: [x0 + (i % PER_ROW) * CELL.width, z + HEADING_TO_ROW + Math.floor(i / PER_ROW) * CELL.depth],
          ...(concept.kind === 'zone' ? { size: ZONE_SIZE } : {}),
        })
      })
      z += section.height
    }
  })

  return d.build()
}
