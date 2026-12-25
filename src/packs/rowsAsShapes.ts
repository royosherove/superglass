import { inMarks } from '../extend/format'
import { cutTo } from '../model/line'
import type { Color } from '../model/types'
import { ROWS_FILE } from './serviceRows'
import type { PartRow, ServiceRow } from './serviceRows'
import { shapeOfSaid } from './shape'
import type { ShapeLists, ShapeSaid } from './shape'

/**
 * The rows of a pack's table as shapes. A row is said as the file of a shape would say it and passes the reader
 * of such a file (./shape), so a row is held to what a file is held to. What a row means and no file can say is
 * laid after the reader: the colour of its category, and the shape it runs as kept under `aws`.
 *
 * - A row may leave its hint empty and may bear a longer name than a file: the two leaves are handed to the
 *   reader here and nowhere else.
 * - A row that the reader refuses is left and said in one sentence, and the other rows stand. Nothing throws,
 *   and no shape is made up for a row that names none.
 * - This file loads nothing of the model's catalogue: the shapes a row can be like, the wording, the name of a
 *   part and the colours are handed in.
 */

/** The most characters of the name, the label and the short word of a row: as long as an id may be, for a vendor's own names. A longer one is cut. */
export const ROW_NAME_MOST = 80

/** The most characters of an id that a sentence says. */
const ID_SAID = 60

/** The shape of the catalogue that every part of a service runs as. */
const PART_RUNS_AS = 'service'

/** The outline that keeps its own colour: a zone is a region, and takes no fill of a category. */
const REGION = 'zone'

/** What the model knows of the rows and this file does not. */
export interface RowRules {
  /** A text of the table in the app's wording. */
  wording: (text: string) => string
  /** The whole name of a part, as the table writes its words. */
  partName: (row: PartRow) => string
  /** The colour of each category. */
  colours: ReadonlyMap<string, Color>
}

/** A row as a shape: what the reader took of it, with the shape it runs as (the row's own cell) under `aws`. */
export type RowShape<Kind extends string, Group extends string> = Pick<ShapeSaid<Kind, Group>, 'id' | 'name' | 'group' | 'kind' | 'label' | 'hint' | 'size' | 'sim'> & {
  aws: { category: string; like: string; short?: string }
  style?: { fill: Color }
}

/** The shapes of a table's two lists, each in the order of its rows, and a sentence for each row that was left. */
export interface RowsAsShapes<Kind extends string, Group extends string> {
  services: RowShape<Kind, Group>[]
  parts: RowShape<Kind, Group>[]
  left: string[]
}

/** A row as the file of a shape would say it. */
interface RowSaid {
  name: string
  label?: string
  hint: string
  like: string
  aws: { category: string; short: string }
}

/** What stands under a new shape of a row: said only where the row writes one, as a file says a label. */
const labelSaid = (label: string): { label?: string } => (label === '' ? {} : { label })

/**
 * The services and the parts of a table as shapes. `lists` are the lists of a shape's file, where `shipped`
 * answers the shapes of the catalogue alone: a row is like one of them and never like a row.
 */
export function shapesOfRows<Kind extends string, Group extends string>(
  rows: { services: readonly ServiceRow[]; parts: readonly PartRow[] },
  lists: ShapeLists<Kind, Group>,
  { wording, partName, colours }: RowRules,
): RowsAsShapes<Kind, Group> {
  const ofARow: ShapeLists<Kind, Group> = { ...lists, hintMayBeEmpty: true, nameMost: ROW_NAME_MOST }
  const left: string[] = []

  const shapeOf = (list: string, nth: number, id: string, said: RowSaid): RowShape<Kind, Group>[] => {
    const read = shapeOfSaid(id, said, ofARow)
    const aws = read.ok ? read.shape.aws : undefined
    // The reader takes a shape without its `aws` where it was handed no categories, and says so.
    if (!read.ok || aws === undefined) {
      left.push(`${ROWS_FILE}: row ${nth} of "${list}" (${inMarks(cutTo(id, ID_SAID))}) was left: ${(read.ok ? read.left : read.faults).join(' ')}`)
      return []
    }
    const { name, group, kind, label, hint, size, sim } = read.shape
    const colour = colours.get(aws.category)
    const shape: RowShape<Kind, Group> = { id, name, group, kind, label, hint, aws: { category: aws.category, like: said.like, short: aws.short } }
    if (colour !== undefined && kind !== REGION) shape.style = { fill: colour }
    if (size) shape.size = size
    if (sim) shape.sim = sim
    return [shape]
  }

  const services = rows.services.flatMap(([id, name, label, short, category, like, hint], at) =>
    shapeOf('services', at + 1, id, { name: wording(name), ...labelSaid(wording(label)), hint: wording(hint), like, aws: { category, short: wording(short) } }),
  )
  // What a service is called under a shape, by its whole name: a part says whose part it is in those words.
  const labels = new Map(rows.services.map(([, name, label]) => [name, label === '' ? name : label]))
  const parts = rows.parts.flatMap((row, at) => {
    const [id, service, part, category] = row
    const hint = service === '' ? '' : wording(`Part of ${labels.get(service) ?? service}`)
    return shapeOf('parts', at + 1, id, { name: wording(partName(row)), ...labelSaid(wording(part)), hint, like: PART_RUNS_AS, aws: { category, short: wording(part) } })
  })
  return { services, parts, left }
}
