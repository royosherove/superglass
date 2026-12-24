import { NAME } from '../../name.mjs'

/*
 * Files that are told and never read, as the rows of the doors make them: a few bytes each, written from their
 * numbers. None is a file of the program that it is named after.
 */

/** The first bytes of a compound file: the old binary files of Visio begin so, and an old .doc or .xls as well. */
const COMPOUND_FILE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

/** A compound file: its first bytes, then noughts. */
export const compound = (more = 504): Uint8Array => Uint8Array.from([...COMPOUND_FILE, ...new Array<number>(more).fill(0)])

/** The head of a zip whose first file has this name, then noughts: the 30 bytes of a zip's first head say the length of that name. */
export function zipped(firstName = 'document.json', more = 64): Uint8Array {
  const name = Array.from(firstName, (letter) => letter.charCodeAt(0))
  const head = new Array<number>(30).fill(0)
  head.splice(0, 4, 0x50, 0x4b, 0x03, 0x04)
  head[26] = name.length
  return Uint8Array.from([...head, ...name, ...new Array<number>(more).fill(0)])
}

export const textBytes = (text: string): Uint8Array => new TextEncoder().encode(text)

/** The old XML form of a Visio drawing: one text whose first element says what it is. */
export const VDX = '<?xml version="1.0" encoding="utf-8"?>\n<VisioDocument>\n  <Pages></Pages>\n</VisioDocument>\n'

const VISIO_DRAWING = `is a Visio drawing, which ${NAME.display} does not open`
/** The way that works for a Visio drawing, which is said after its sentence. */
const BY_DRAWIO = `draw.io opens .vsdx files, and a .drawio file saved there opens in ${NAME.display}`
const OLD_VISIO = `is in Visio's old file format, which ${NAME.display} does not open`
const LUCID_IMPORT = `is a Lucid import file, which ${NAME.display} does not open`
const LUCID_BACKUP = `is a Lucid backup, which ${NAME.display} does not open`
/** The way that works for a diagram of Lucidchart, which is said after the sentence of both files of Lucid. */
const BY_PASTE = 'copy the diagram in Lucidchart, paste it into draw.io, save it there as a .drawio file and open that'

/** One file of each kind that is told and never read: its name, its bytes, the word it is told, the name of the file shape that a drop makes of it, the middle of its sentence, and the way that is said after it (nothing where the row has none). */
export const UNREAD = [
  { name: 'plan.vsdx', bytes: zipped('[Content_Types].xml'), word: 'visioDrawing', shape: 'Plan', why: VISIO_DRAWING, way: BY_DRAWIO },
  { name: 'plan.vsd', bytes: compound(), word: 'visioOld', shape: 'Plan', why: OLD_VISIO, way: '' },
  { name: 'Base.VST', bytes: compound(), word: 'visioOld', shape: 'Base', why: OLD_VISIO, way: '' },
  { name: 'shapes.vss', bytes: compound(), word: 'visioOld', shape: 'Shapes', why: OLD_VISIO, way: '' },
  { name: 'plan.vdx', bytes: textBytes(VDX), word: 'visioOldXml', shape: 'Plan', why: OLD_VISIO, way: '' },
  { name: 'plan.lucid', bytes: zipped(), word: 'lucidImport', shape: 'Plan', why: LUCID_IMPORT, way: BY_PASTE },
  { name: 'all.laf', bytes: compound(), word: 'lucidBackup', shape: 'All', why: LUCID_BACKUP, way: BY_PASTE },
] as const

/** What the name of a file that is told and never read ends in. */
export const UNREAD_ENDINGS = ['.vsdx', '.vsdm', '.vstx', '.vstm', '.vsd', '.vst', '.vss', '.vdx', '.lucid', '.laf'] as const

/** White space that a name may end in after its ending, each mark made from its number: a blank, a tab, a line end, a blank that does not break, a byte order mark, a wide blank, a line separator. */
export const BLANKS = [0x20, 0x09, 0x0a, 0xa0, 0xfeff, 0x3000, 0x2028].map((point) => ({ point: `U+${point.toString(16).toUpperCase().padStart(4, '0')}`, mark: String.fromCodePoint(point) }))

/** Plain notes of 6,600 bytes: more than the head, and no diagram. */
export const NOTES = 'Notes of a meeting. '.repeat(330)

/** A small diagram of each format that is told by its head: under its own ending a door makes a diagram of it. */
export const DIAGRAMS = [
  { format: 'Mermaid', text: 'flowchart TD\n  a[One] --> b[Two]\n' },
  { format: 'DOT', text: 'digraph plan {\n  a -> b;\n}\n' },
  { format: 'PlantUML', text: '@startuml\nrectangle One\nrectangle Two\nOne --> Two\n@enduml\n' },
  { format: 'draw.io', text: '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="One" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>\n' },
  { format: 'Excalidraw', text: '{"type":"excalidraw","version":2,"elements":[{"id":"one","type":"rectangle","x":0,"y":0,"width":80,"height":40}]}\n' },
] as const

/** Each of those diagrams under each of those endings. */
export const DIAGRAMS_UNDER_UNREAD = DIAGRAMS.flatMap(({ format, text }) => UNREAD_ENDINGS.map((ending) => ({ format, text, name: `plan${ending}` })))

/** A link and the file that it leads to, where one of the two names ends as a file that is never read: the bytes, and what the file is told (nothing where no word stands). */
export const LINKS_TO_UNREAD: ReadonlyArray<{ link: string; to: string; bytes: Uint8Array; word?: (typeof UNREAD)[number]['word'] }> = [
  { link: 'plan.mmd', to: 'notes.vsd', bytes: textBytes(NOTES) },
  { link: 'plan.mmd', to: 'old.vsd', bytes: compound(), word: 'visioOld' },
  { link: 'plan.mmd', to: 'chart.vsd', bytes: textBytes(DIAGRAMS[0].text) },
  { link: 'plan.mmd', to: 'pack.vsdx', bytes: zipped('[Content_Types].xml'), word: 'visioDrawing' },
  { link: 'plan.mmd', to: 'notes.laf', bytes: textBytes(NOTES), word: 'lucidBackup' },
  { link: 'plan.gv', to: 'notes.laf', bytes: textBytes(NOTES), word: 'lucidBackup' },
  { link: 'plan.vsd', to: 'chart.mmd', bytes: textBytes(DIAGRAMS[0].text) },
  { link: 'plan.laf', to: 'chart.mmd', bytes: textBytes(DIAGRAMS[0].text) },
]

/** The middle of the sentence of a file that is told so. */
export const whyOf = (word: (typeof UNREAD)[number]['word']): string => UNREAD.find((one) => one.word === word)!.why

/** The way that is said after the sentence of a file that is told so. */
export const wayOf = (word: (typeof UNREAD)[number]['word']): string => UNREAD.find((one) => one.word === word)!.way

/** How a way stands after the end of a sentence: after a colon, and nothing where there is no way. */
export const wayAfter = (way: string): string => (way === '' ? '' : `: ${way}`)

/** The sentence of such a file at a door that keeps nothing: "opened" in File, Open diagram, "made" by the command and the tool. */
export const unreadSays = (name: string, why: string, nothing: 'opened' | 'made', way = ''): string => `“${name}” ${why}, so nothing was ${nothing}${wayAfter(way)}.`
