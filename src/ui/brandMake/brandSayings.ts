import { nameInMarksWhole } from '../../api/labelSaid'
import { conceptById, KINDS } from '../../model/defaults'
import type { ArchDocument, NodeItem, ShapeKind } from '../../model/types'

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
    if (field !== undefined) return `the ${FIELDS[field] ?? field} “${value === 'auto' ? 'Automatic' : value}”`
    if (bare !== undefined) return FIELDS[bare] ?? bare
    const name = names.get(quoted!) ?? conceptById(quoted)?.name ?? (Object.hasOwn(KINDS, quoted!) ? KINDS[quoted as ShapeKind].name : quoted!)
    return name === '' ? whole : nameInMarksWhole(name)
  })
}
