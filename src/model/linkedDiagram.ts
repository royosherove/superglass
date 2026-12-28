import { accountIdLine } from './accountId'
import { fileNameParts, fileNameWritten } from './fileEnds'
import { oneLine } from './line'
import { LINK_ADDRESS_SAYS, readLinkAddress } from './linkAddress'
import type { LinkAddress } from './linkAddress'
import type { ArchDocument, DiagramContent, ID, NodeItem } from './types'

/**
 * A shape that links to another diagram. The "Diagram" shape of the catalogue holds the place of a diagram
 * (`NodeItem.linkedDiagram`), says where it leads under its own name, and opens it in a tab where another shape
 * opens the diagram inside it. Pure: whoever knows the workspace's diagrams hands them in.
 *
 * The place is one string, in one of two forms. A path relative to the workspace's folder, where the diagrams
 * lie: `payments.superglass.json`. Or the address of a diagram on the web, which begins `https://` and is kept as
 * `readLinkAddress` spells it (./linkAddress.ts). What kind of place a string is, is read by `placeOfLink` and
 * nowhere else.
 *
 * Nothing here opens a file or asks an address. A path becomes the id the workspace knows a diagram by, and the
 * diagram is asked for by that id, as every diagram of the workspace is. An address is downloaded only after a
 * person who pressed on the shape said yes to a question that shows it (src/ui/linked).
 */

/** The catalogue's id of the shape that links to a diagram. */
export const LINKED_DIAGRAM_CONCEPT = 'linked-diagram'

/** How long a link may be, in characters. */
export const LINK_MAX_LENGTH = 300

// oxlint-disable-next-line no-control-regex -- control characters are exactly what a link must not hold
const CONTROL = /[\u0000-\u001f\u007f]/

/** Text a document may keep as a link: 1 to 300 characters on one line, none of them a control character. */
export function isLinkText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= LINK_MAX_LENGTH && !CONTROL.test(value)
}

export type LinkPlace =
  /** A file in the workspace's folder. `id` is what the workspace knows it by, where the file can be a diagram of it. */
  | { kind: 'file'; file: string; id?: string }
  /** A diagram on the web: its address as it is kept, and the host of that address. */
  | ({ kind: 'address' } & LinkAddress)
  /** A place the app does not go to, with the one sentence that says why. Nothing is read of it. */
  | { kind: 'refused'; why: string }

const NOT_A_LINK = `A link is at most ${LINK_MAX_LENGTH} characters on one line: a path such as ${fileNameWritten('drawing', 'payments')}, or a web address that begins with https://.`
const LEAVES_THE_WORKSPACE = `That path leaves the workspace's folder: a Diagram shape links to a diagram inside it, such as ${fileNameWritten('drawing', 'payments')}, or to a web address that begins with https://.`

/** Typed as an address of the web. A text with any other scheme is neither form of a link. */
const TYPED_AS_ADDRESS = /^https:\/\//i

/** A drive's letter, a scheme (`https:`, `file:`) or the home folder: each begins a path that is not relative. */
const BEGINS_ELSEWHERE = /^(?:[a-z][a-z0-9+.-]*:|~)/i

/** The address of the web a link names, or the sentence of the first rule that refuses it. */
function placeOnTheWeb(typed: string): LinkPlace {
  const read = readLinkAddress(typed)
  if ('refused' in read) return { kind: 'refused', why: LINK_ADDRESS_SAYS[read.refused] }
  // An address is kept as it is spelled, which can be longer than it was typed, and a document keeps no more of a link than `isLinkText` takes.
  return isLinkText(read.address) ? { kind: 'address', ...read } : { kind: 'refused', why: NOT_A_LINK }
}

/**
 * The place a typed or stored link names. A text that begins `https://` is an address of the web, held to the
 * rules of such an address. Any other is a path, and one that leaves the workspace's folder is refused whole:
 * one that begins at a root, a drive, a scheme or the home folder, and one with a `..` step anywhere in it, also
 * where the steps would end inside the folder again.
 */
export function placeOfLink(text: string): LinkPlace {
  const typed = text.trim()
  if (!isLinkText(typed)) return { kind: 'refused', why: NOT_A_LINK }
  if (TYPED_AS_ADDRESS.test(typed)) return placeOnTheWeb(typed)
  // A backslash separates folders on Windows, so it is read as a slash before the path is judged.
  const steps = typed.replaceAll('\\', '/').split('/')
  if (steps[0] === '' || BEGINS_ELSEWHERE.test(steps[0]) || steps.includes('..')) return { kind: 'refused', why: LEAVES_THE_WORKSPACE }
  const within = steps.filter((step) => step !== '.' && step !== '')
  if (within.length === 0) return { kind: 'refused', why: NOT_A_LINK }
  const file = within.join('/')
  // The workspace is one folder of diagrams: a file in a folder inside it, or of another kind, is no diagram of it.
  const parts = within.length === 1 ? fileNameParts('drawing', file) : undefined
  return parts !== undefined && parts.stem !== '' ? { kind: 'file', file, id: parts.stem } : { kind: 'file', file }
}

/** A place as a document keeps it: the path of a file, or an address in its kept spelling. */
export function linkAsKept(place: Exclude<LinkPlace, { kind: 'refused' }>): string {
  return place.kind === 'address' ? place.address : place.file
}

/** The file a diagram of the workspace is linked by, from the id the workspace knows it by. */
export function fileOfDiagram(id: string): string {
  return fileNameWritten('drawing', id)
}

type MayLink = Pick<NodeItem, 'concept' | 'linkedDiagram'>

export function isLinkedDiagramShape(node: Pick<NodeItem, 'concept'>): boolean {
  return node.concept === LINKED_DIAGRAM_CONCEPT
}

/**
 * Whether the gesture that opens the diagram inside a shape opens this shape's link instead. A Diagram shape a
 * person gave a diagram of its own opens that one, as any shape does.
 */
export function opensItsLink(node: Pick<NodeItem, 'concept' | 'explodesTo'>): boolean {
  return isLinkedDiagramShape(node) && node.explodesTo === undefined
}

/**
 * The web address that the gesture for going inside a shape leads to: the link of a Diagram shape, where it is
 * an address. Undefined for every other shape and every other link.
 */
export function addressLinkedBy(node: Pick<NodeItem, 'concept' | 'explodesTo' | 'linkedDiagram'> | undefined): LinkAddress | undefined {
  if (!node || node.linkedDiagram === undefined || !opensItsLink(node)) return undefined
  const place = placeOfLink(node.linkedDiagram)
  return place.kind === 'address' ? { address: place.address, host: place.host } : undefined
}

/**
 * The workspace's diagrams, each id with its name. Null where no workspace answers, undefined before anyone
 * asked: in both the file itself is all there is to say of a link.
 */
export type WorkspaceNames = ReadonlyMap<string, string> | null | undefined

export const NO_LINK_YET = 'No diagram yet'

/** What is said of a link that leads to no diagram, with the link as it was written. */
function notFound(link: string): string {
  return `Not found: ${link}`
}

/** What a Diagram shape says under its own name; undefined for any other shape. */
export function linkLine(node: MayLink, names: WorkspaceNames): string | undefined {
  if (!isLinkedDiagramShape(node)) return undefined
  if (node.linkedDiagram === undefined) return NO_LINK_YET
  const place = placeOfLink(node.linkedDiagram)
  if (place.kind === 'refused') return notFound(node.linkedDiagram)
  // Of a diagram on the web nothing is known before a person has it downloaded: its host is all there is to say.
  if (place.kind === 'address') return place.host
  if (!names) return place.file
  return (place.id === undefined ? undefined : names.get(place.id)) ?? notFound(place.file)
}

/**
 * A shape's name as it is drawn: its own name, and on a line of its own under it what a Diagram shape links to
 * or the id of an account zone (`accountIdLine`). A shape has one concept, so it says one of the two at the
 * most; a shape with no name of its own is named by that line. The stage and every file that is a picture of
 * the drawing ask here.
 */
export function nameAsDrawn(node: NodeItem, names: WorkspaceNames): string {
  // What a link says holds text of the file: it is drawn as one clean line, as a name is.
  const linked = linkLine(node, names)
  const line = linked === undefined ? accountIdLine(node) : oneLine(linked)
  if (line === undefined || line === '') return node.label
  return node.label.trim() === '' ? line : `${node.label}\n${line}`
}

/** Whether a shape is drawn with such a line under its name, or named by the line alone: as the drawing keeps it and with its name as it is drawn alike. */
export function hasLineUnderName(node: NodeItem): boolean {
  return nameAsDrawn(node, null) !== node.label
}

/** The shapes of one diagram, each named as it is drawn: the very shapes where none is drawn with a line under its name. */
function shapesAsDrawn(nodes: DiagramContent['nodes'], names: WorkspaceNames): DiagramContent['nodes'] {
  let drawn: Record<ID, NodeItem> | undefined
  for (const node of Object.values(nodes)) {
    const label = nameAsDrawn(node, names)
    if (label !== node.label) (drawn ??= { ...nodes })[node.id] = { ...node, label }
  }
  return drawn ?? nodes
}

/**
 * The document as a picture of it is drawn: every shape of the open diagram and of the diagrams inside shapes
 * named as it is drawn (`nameAsDrawn`). The document itself where no shape says a line under its name.
 */
export function documentAsDrawn(doc: ArchDocument, names: WorkspaceNames): ArchDocument {
  const nodes = shapesAsDrawn(doc.nodes, names)
  let inside: NonNullable<ArchDocument['diagrams']> | undefined
  for (const diagram of Object.values(doc.diagrams ?? {})) {
    const shapes = shapesAsDrawn(diagram.nodes, names)
    if (shapes !== diagram.nodes) (inside ??= { ...doc.diagrams })[diagram.id] = { ...diagram, nodes: shapes }
  }
  return nodes === doc.nodes && inside === undefined ? doc : { ...doc, nodes, ...(inside !== undefined && { diagrams: inside }) }
}

/** What the doors that follow a link are called: the right click's menu and the selection's toolbar. */
export const OPEN_LINKED = 'Open the linked diagram'

/** What the command that opens the diagram inside a shape says it does for a Diagram shape. */
export const OPENS_LINKED = 'Opens the diagram this shape links to, in a tab'

/** What the app says of a link it did not follow, each in one sentence. */
export const LINK_SAYS = {
  none: 'This shape links to no diagram yet: choose one in its options.',
  here: 'This shape links to the diagram you are in.',
  noWorkspace: (file: string): string => `No workspace answers here, so ${file} could not be opened.`,
  notInWorkspace: (file: string): string => `The workspace has no diagram ${file}, so nothing was opened.`,
} as const
