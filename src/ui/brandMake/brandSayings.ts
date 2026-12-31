import { nameInMarksWhole } from '../../api/labelSaid'
import { conceptById, KINDS } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'
import { REPLACE } from './brandMakeWords'

/**
 * What the taking of a brand says (`took` and `left` of ../../look/brandFrom.ts) names shapes by their ids and looks
 * by the fields of an operation. Here a person reads the same sentences with the names on the stage and the words of
 * the app.
 */

const FIELDS: Readonly<Record<string, string>> = {
  background: 'background',
  backgroundFrom: 'background from',
  backgroundTo: 'background to',
  backgroundDirection: 'background direction',
  gridColor: 'grid colour',
  gridStyle: 'grid style',
  shapeTheme: 'icon set',
  connectorFontSize: 'connector text size',
  shapeFontSize: 'shape text size',
  labelMode: 'labels',
  fillFrom: 'fill from',
  fillTo: 'fill to',
  fillDirection: 'fill direction',
  stroke: 'line colour',
  strokeWidth: 'line width',
  titleAs: 'title',
  textColor: 'text colour',
  markColor: 'icon colour',
  fontSize: 'text size',
  iconMode: 'icon',
  fillOpacity: 'fill opacity',
  strokeOpacity: 'line opacity',
  color: 'colour',
  textBackground: 'text background',
  outlineOnly: 'outline only',
  sheetGlow: 'sheet glow',
  sheetTint: 'sheet tint',
}

/** A field, with or without its quotation marks and with a value that is said behind it; or any other word in quotation marks. */
const WORD = /"([A-Za-z]+)": "([^"]*)"|"((?:[^"\\]|\\.)*)"|\b([a-z]+[A-Z][A-Za-z]*|color|stroke)\b/g

/** The names of the shapes of a drawing, in every diagram of it, by their ids. */
export function namesOfShapes(doc: ArchDocument): ReadonlyMap<string, string> {
  const contents = [doc, ...(doc.trail ?? []), ...Object.values(doc.diagrams ?? {})]
  return new Map(contents.flatMap(({ nodes }) => Object.values(nodes).map(({ id, label }: NodeItem): [string, string] => [id, label.trim().replace(/\s+/g, ' ') || 'a shape with no name'])))
}

export function saidToPerson(sentence: string, names: ReadonlyMap<string, string>): string {
  return sentence.replace(WORD, (whole, field?: string, value?: string, quoted?: string, bare?: string) => {
    if (field !== undefined) return `the ${FIELDS[field] ?? field} ${nameInMarksWhole(value === 'auto' ? 'Automatic' : value!)}`
    if (bare !== undefined) return FIELDS[bare] ?? bare
    const name = names.get(quoted!) ?? conceptById(quoted)?.name ?? (Object.hasOwn(KINDS, quoted!) ? KINDS[quoted as ShapeKind].name : quoted!)
    return name === '' ? whole : nameInMarksWhole(name)
  })
}

const NO_UNDO = 'A brand that is replaced does not come back with Undo.'

/** The brand whose place a new one of the same name would take. */
export interface BrandStands {
  id: string
  /** How many brands have the name; this is the first of them. */
  named: number
  /** Why it cannot be read, where it cannot: its pictures are then lost with it. */
  unreadable?: string
  /** The names of its pictures that are lost with it: together its pictures are too much work to be read. */
  lost?: string[]
}

/** What the button "Replace it" would replace, its name as `brandCalled` says it: by its id where two brands have the name, and where it cannot be read. */
export function standsSaid(name: string, { id, named, unreadable, lost = [] }: BrandStands): string {
  const gone = lost.length === 0 ? '' : ` Its pictures are too heavy to be read together, so ${lost.length === 1 ? 'this one is' : 'these are'} lost if you replace it: ${lost.map(nameInMarksWhole).join(', ')}.`
  if (unreadable !== undefined) return `There is a brand with the id “${id}” already, and it cannot be read. Another name keeps its file. If you replace it, a logo in it is lost, and Undo does not bring it back. What is wrong with it: ${unreadable}`
  if (named > 1) return `There are ${named} brands ${nameInMarksWhole(name)} already. “${REPLACE}” takes the one with the id “${id}”. Another name keeps them all.${gone} ${NO_UNDO}`
  return `There is a brand ${nameInMarksWhole(name)} already. Another name keeps both.${gone} ${NO_UNDO}`
}

/** What the box of the logo says: the picture that is taken, by its name where it has one. */
export const logoSaid = (label: string): string => (label === '' ? 'Its logo is the selected picture' : `Its logo is the selected picture, ${nameInMarksWhole(label)}`)
