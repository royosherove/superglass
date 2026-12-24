import { NAME } from '../src/name.mjs'
import { HEAD_MOST_BYTES, NAME_MOST_LETTERS } from '../src/record/keptTakeBounds'
import { listTakes, nameKept } from './recordings'
import type { KeptHead, Listed, ListedTake } from './recordings'
import { NEEDS } from './recordingsRoute'

/**
 * The kept recordings of one drawing, for the door of exports: which recordings of the folder are of a
 * drawing, and the list of them as text.
 *
 * A head keeps the name of its drawing and no id. So a recording is of a drawing where its head bears the
 * name of that drawing as a head keeps it: cut as the page cuts it before it sends the head, then as the
 * server cuts it before it writes the head. Two drawings of one name share their recordings, and a drawing
 * that was renamed since has its earlier recordings under the other name.
 *
 * Everything here is read from the heads alone (`listTakes`): no recording is opened, and nothing is
 * written, made or removed. THE TEXT HOLDS NOTHING THAT A PAGE SENT: the name that the server drew, a time
 * held to its form, and numbers.
 */

/**
 * The name of a drawing as the page cuts it for the head of a recording that was made at `made` and is `ms`
 * long: to the letters that a head keeps, then letter by letter until the whole head weighs no more than
 * the server takes. The cut counts the time and the length, which stand in the head beside the name. The
 * page's own wording is `headOf` (src/record/takesKept.ts), which a row holds this one equal to.
 */
export function nameAsPageCuts(name: string, made: string, ms: number): string {
  const letters = Array.from(name).slice(0, NAME_MOST_LETTERS)
  while (Buffer.byteLength(JSON.stringify({ name: letters.join(''), made, ms })) > HEAD_MOST_BYTES) letters.pop()
  return letters.join('')
}

/** True where a kept head is of a drawing of this name. */
export const isOfDrawing = (head: KeptHead, drawing: string): boolean => head.name === nameKept(nameAsPageCuts(drawing, head.made, head.ms))

/** What the folder keeps, seen from one drawing. */
export interface KeptOfDrawing {
  /** The recordings of the drawing, the one made last first. */
  takes: ListedTake[]
  /** How many recordings the folder keeps under other names. */
  others: number
  /** How many names of recordings lie in the folder that are none. */
  passedOver: number
  /** True where the folder holds more than was looked at. */
  more: boolean
}

/** The recordings of a drawing among those that the folder keeps, in the order of the list. */
export function recordingsOf(listed: Listed, drawing: string): KeptOfDrawing {
  const takes = listed.takes.filter((take) => isOfDrawing(take, drawing))
  return { takes, others: listed.takes.length - takes.length, passedOver: listed.passedOver, more: listed.more }
}

const KB = 1024

/** A weight in bytes as a line says it. */
function weightSaid(bytes: number): string {
  if (bytes < KB) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  return bytes < KB * KB ? `${(bytes / KB).toFixed(1)} kB` : `${(bytes / (KB * KB)).toFixed(1)} MB`
}

/** So many recordings with their verb: "1 recording is", "3 recordings are", "2 more recordings are". */
const recordingsAre = (count: number, more = ''): string => `${count} ${more}${count === 1 ? 'recording is' : 'recordings are'}`

/** One recording as its line says it: the name that the server gave it, when it was made, how long it is and what it weighs. */
const lineOf = ({ take, made, ms, bytes }: ListedTake): string => `- ${take}: made ${made}, ${(ms / 1000).toFixed(1)} s, ${weightSaid(bytes)}`

/** How a recording of a drawing is made by a command, for whoever reads that none is kept. */
const HOW_ONE_IS_MADE = `One is made on a tab that a person has open in Basic: "${NAME.command} view <diagram> record start", then "${NAME.command} view <diagram> record stop".`

/** The kept recordings of a drawing as text: how many, a line each, then what else the folder holds. */
export function recordingsSaid({ takes, others, passedOver, more }: KeptOfDrawing): string {
  const first = takes.length === 0 ? `No recording of this drawing is kept. ${HOW_ONE_IS_MADE}` : `${recordingsAre(takes.length)} kept of this drawing, the one made last first:`
  const lines = takes.length === 0 ? [] : ['', ...takes.map(lineOf)]
  const beside = [
    ...(others === 0 ? [] : [`${recordingsAre(others, 'more ')} kept under other names of a drawing.`]),
    ...(passedOver === 0 ? [] : [`${passedOver} ${passedOver === 1 ? 'name in the folder is no recording and was' : 'names in the folder are no recordings and were'} passed over.`]),
    ...(more ? ['The folder holds more than was looked at, so this list may not be whole.'] : []),
  ]
  return `${[first, ...lines, ...(beside.length === 0 ? [] : ['', ...beside])].join('\n')}\n`
}

/** Where an exporter's recordings lie, and whether its server answers this computer alone. */
export interface KeptBy {
  /** The folder of the workspace; undefined where an export is made with no workspace. */
  dir: string | undefined
  /** True where the server of this exporter answers this computer alone. */
  thisComputerOnly: boolean
}

/** What whoever asks is told where an export is made with no workspace: nothing is kept there. */
export const KEPT_BY_A_SERVER = `Recordings are kept by a ${NAME.display} server in the folder of its workspace, and this export was made with no server. Start one with "${NAME.command} serve --dir <folder> --background" and ask it.`

/**
 * The folder that the list of an exporter is read from, or why it lists nothing, with the status that the
 * answer bears. Asked before the folder is looked at. A server that answers other computers is refused in the
 * sentence, and with the status, that the door of the folder itself gives.
 */
export function folderListed({ dir, thisComputerOnly }: KeptBy): { dir: string } | { refused: string; status: number } {
  if (dir === undefined) return { refused: KEPT_BY_A_SERVER, status: 400 }
  if (!thisComputerOnly) return { refused: NEEDS['needs-this-computer'], status: 403 }
  return { dir }
}

/** The list of the kept recordings of a drawing in the folder of a workspace, as text. */
export const recordingsListed = (dir: string, drawing: string): string => recordingsSaid(recordingsOf(listTakes(dir), drawing))
