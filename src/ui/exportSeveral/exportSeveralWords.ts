import { MOST_FILES } from '../../api/namesOfMany'
import { MOST_OF_MANY } from '../../embed/block/pageOfMany'
import { sizeWords } from '../../files/words'
import { NAME } from '../../name.mjs'
import type { SeveralListed } from './severalListed'
import type { Make } from './severalMade'

/** The words of the window "Export several diagrams": each stands here once, where the rows and the browser case read it too. */

export const SEVERAL_TITLE = 'Export several diagrams'

const count = (number: number, one: string, several = `${one}s`): string => `${number.toLocaleString('en-US')} ${number === 1 ? one : several}`

/** The most names that one sentence says: the rest are counted. */
const NAMED = 5

const those = (names: readonly string[]): string => (names.length <= NAMED ? names.join(', ') : `${names.slice(0, NAMED).join(', ')} and ${names.length - NAMED} more`)

export const SEVERAL_WORDS = {
  reading: 'Reading the list of diagrams…',
  list: 'Diagrams',
  all: (rows: number): string => (rows === 1 ? 'The one diagram' : `All ${count(rows, 'diagram')}`),
  unreadable: 'cannot be read',
  levels: (inside: number): string => `Also ${count(inside, 'diagram')} inside their shapes`,
  make: 'What to make',
  look: 'View and size',
  view: 'View',
  size: 'Size',
  export: 'Export',
  cancel: 'Cancel',
  close: 'Close',
  stop: 'Stop',
  stopping: 'Stopping…',
  stopKeeps: 'Stop keeps what is made by then.',
  missing: 'Not exported',
} as const

export const MAKES: readonly { value: Make; label: string }[] = [
  { value: 'page', label: 'One page' },
  { value: 'pictures', label: 'A picture of each' },
  { value: 'sheet', label: 'One picture of all' },
]

/** What comes of each choice. */
export const MAKE_SAYS: Record<Make, string> = {
  page: 'A web page with every diagram live, to turn, zoom and look inside. It needs the internet when it opens. Whoever has the page can read all of each diagram, also notes, decisions, kept runs, hidden layers and the files of a factory folder it was made from.',
  pictures: 'A PNG of each diagram, together in one .zip file.',
  sheet: 'A PNG with every diagram small, its name under it. More than 20 diagrams take more pictures.',
}

/** Why the list is of the open tabs. */
export const TABS_SAID: Record<NonNullable<SeveralListed['because']>, string> = {
  'no server': 'These are the diagrams that are open here.',
  'empty workspace': 'The workspace folder holds no diagram yet, so these are the diagrams that are open here.',
}

/** Why no picture is made of open tabs. */
export const PICTURES_REST: Record<NonNullable<SeveralListed['because']>, string> = {
  'no server': `Pictures of several diagrams are drawn by the ${NAME.display} server, and this page has none. Start it with "${NAME.command} start".`,
  'empty workspace': 'Pictures of several diagrams are made from the workspace folder: save the diagrams there first.',
}

/** What Export makes, before it starts. */
export function willMake(make: Make, diagrams: number, onOneSheet: number): string {
  if (diagrams === 0) return 'Tick the diagrams to export.'
  if (make === 'page') return `Makes one page with ${count(diagrams, 'diagram')}.`
  if (diagrams > MOST_FILES) return SEVERAL_SAYS.tooMany(diagrams)
  if (make === 'pictures') return `Makes ${count(diagrams, 'picture')}.`
  const sheets = Math.ceil(diagrams / onOneSheet)
  return `Makes ${count(sheets, 'picture')} with ${count(diagrams, 'diagram')}.`
}

/** What the run says of itself and of what failed. */
export const SEVERAL_SAYS = {
  otherWorkspace: 'Another workspace was opened at this address, and the ticks are of the one before. Close this window and open it again for the diagrams that are there now.',
  serverGone: `The ${NAME.display} server does not answer any more.`,
  sentElsewhere: 'The server sends what this window asks to another address, such as a page to sign in. Load this page again, then export again.',
  answered: (status: number): string => `The server answered with the error ${status}.`,
  noPicture: 'The server sent no picture.',
  tooLong: (most: number): string => `The server sent more than ${sizeWords(most)}, so it was not read to its end.`,
  insideOf: (inside: string, drawing: string): string => `${inside} (inside ${drawing})`,
  sheet: (at: number, of: number): string => (of === 1 ? 'all in one picture' : `picture ${at} of ${of}`),
  tooMany: (pictures: number): string => `That is ${pictures.toLocaleString('en-US')} diagrams, and one export takes ${MOST_FILES} at the most. Untick some.`,
  pageTooLarge: `The page would hold more than ${sizeWords(MOST_OF_MANY)}. Untick some diagrams.`,
  pastViewer: (names: readonly string[]): string => `Too large to be shown live, so the page has a sentence in the place of: ${those(names)}.`,
  outside: (names: readonly string[]): string => `Pictures and 3D models that are stored outside a diagram are not on the page: ${those(names)}.`,
} as const

/** How far a run is. */
export const stepSaid = ({ done, of, now }: { done: number; of: number; now: string }): string => `${Math.min(done + 1, of)} of ${of}: ${now}`

/** How a run came out, as far as a sentence says it. */
interface RunEnded {
  file: { name: string } | null
  made: number
  of: number
  stopped: boolean
  ended?: string
}

/** Said by the app where the window was taken away under a run. */
export const takenAwaySaid = (run: RunEnded): string => (run.stopped ? `The export stopped, because its window closed. ${madeSaid({ ...run, stopped: false })}` : madeSaid(run))

/** What was saved, at the end. */
export function madeSaid({ file, made, of, stopped, ended }: RunEnded): string {
  const how = ended !== undefined ? `${/[.!?]$/.test(ended) ? ended : `${ended}.`} ` : stopped ? 'Stopped. ' : ''
  if (file === null) return `${how}Nothing was saved.`
  return `${how}Saved ${file.name} with ${made === of ? count(made, 'diagram') : `${made} of ${count(of, 'diagram')}`}.`
}
