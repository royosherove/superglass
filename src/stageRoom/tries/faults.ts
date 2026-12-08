import type { Cell } from './axes.ts'

/** How much of the lower row a case presses: six shapes at the most, so a longer row is cut in two rows. */
type OfTheRow = 'each shape' | 'the first six shapes' | 'the shapes after the sixth'

/** Which shapes a road presses: one by its name, the one that stands nearest a place of the stage, or the lowest row in sight in turn (zones apart). */
export type Pressed = { name: string } | { nearest: 'the top left corner' | 'the top' | 'the foot' } | { each: 'the lower row'; shapes: OfTheRow }

/**
 * A FAULT ROW'S OWN ROAD: what the look did to meet the fault, as steps the browser file walks in this order:
 * the key, the phases pressed, the diagram gone into, the notches of the wheel, then the press.
 */
interface Road {
  /** The drawing, where it is not the one the cell is bound to (`drawingOf`). */
  drawing?: string
  /** The phases pressed in the phases' band, in this order. */
  phases?: readonly string[]
  /** The shape whose diagram is opened (a press, then Ctrl+Enter). */
  inside?: string
  /** A key pressed once the view stands (Y opens the dock). */
  key?: string
  /** Notches of the wheel that zoom in, the pointer in the middle of the stage. */
  notches?: number
  /** The shape pressed, then pressed twice (rule 5). */
  press?: Pressed
  /** Several shapes selected by a frame dragged upward and let go where the bar over a selection wishes to stand. */
  frame?: true
  /** After the press, where the page's links go: out of the diagram by the link whose plate at the rim says this, and the arrival's message read on the shape arrived at. */
  link?: string
}

export interface FaultRow {
  name: string
  /** The values the fault needed at once; the rest of its cell is as the app opens. */
  cell: Partial<Cell>
  road: Road
  /** What the look did, in words. */
  did: string
}

const SCALE = ['Today', 'Pilot', 'Scale'] as const
const REVIEW = { phases: SCALE, press: { name: 'Review' } } as const
const rowOfPhases = (window: Cell['window']): Partial<Cell> => ({ view: 'Phases', window, selection: 'a shape', 'flat or 3D': 'flat', dock: 'open' })
const FAILED_BUILD = { inside: 'CI pipeline', press: { name: 'Failed build' } } as const

/**
 * EIGHT FAULTS THAT WERE MET ON THE PAGE, AS SIXTEEN ROWS: they run
 * by name in every size of the table, whatever the cover's lot holds.
 */
export const FAULTS: readonly FaultRow[] = [
  { name: '1 bar on a link (3D)', cell: { 'the diagram in hand': 'inside after "Go back"', selection: 'a shape', 'flat or 3D': '3D', window: '1280 x 720' }, road: FAILED_BUILD, did: 'inside "CI pipeline": "Failed build" selected by a plain press (the look came there by the link "to Coding agent, failed" and Ctrl+[; its second reader: no going is needed)' },
  { name: '1 bar on a link (laptop, flat)', cell: { 'the diagram in hand': 'inside a shape', selection: 'a shape', 'flat or 3D': 'flat', window: '1440 x 820' }, road: FAILED_BUILD, did: 'inside "CI pipeline": "Failed build" pressed' },
  { name: '2 link under the camera bar', cell: { 'the diagram in hand': 'inside a shape', 'flat or 3D': '3D', 'the camera': 'after a zoom', selection: 'nothing', window: '1280 x 720' }, road: { inside: 'CI pipeline', notches: 3 }, did: 'inside "CI pipeline", three notches of the wheel' },
  { name: '3 bar and pin chase', cell: { 'the diagram in hand': 'inside a shape', 'flat or 3D': '3D', selection: 'a shape', window: '1280 x 720' }, road: { inside: 'Coding agent', press: { name: 'Handoff' } }, did: 'inside "Coding agent" as it opens, "Handoff" pressed' },
  { name: '4 phases bar over a shape', cell: rowOfPhases('1280 x 720'), road: { phases: SCALE, press: { name: 'Deploy pipeline' } }, did: 'Today, Pilot, Scale in that order, then "Deploy pipeline" pressed' },
  { name: '4 card over Ticket', cell: { view: 'Phases', window: '1024 x 720', selection: 'nothing', 'flat or 3D': 'flat' }, road: { phases: SCALE }, did: 'Today, Pilot, Scale in that order' },
  { name: '5 bar on the row (1440)', cell: rowOfPhases('1440 x 820'), road: REVIEW, did: 'Scale, then "Review" pressed, and pressed twice' },
  { name: '5 bar on the row (1512)', cell: rowOfPhases('1512 x 860'), road: REVIEW, did: 'Scale, then "Review" pressed, and pressed twice' },
  { name: '5 bar on the row (1280, panel hidden)', cell: { ...rowOfPhases('1280 x 720'), 'side panel': 'hidden' }, road: { phases: SCALE, press: { name: 'Ticket' } }, did: 'the side panel hidden, Scale, then "Ticket" pressed' },
  { name: '5 shape under the camera row (3D)', cell: { view: 'Phases', 'flat or 3D': '3D', window: '1280 x 720', selection: 'nothing' }, road: { phases: SCALE }, did: 'Today, Pilot, Scale in that order, in 3D' },
  { name: '6 sign on the bar', cell: { microphone: 'on', selection: 'a shape', window: '1280 x 720', view: 'Build', 'flat or 3D': 'flat' }, road: { press: { nearest: 'the top left corner' } }, did: 'the microphone on, the shape at the sign\'s corner of the stage pressed' },
  { name: '7 bar under the foot bars', cell: { view: 'Phases', microphone: 'on', selection: 'a shape', window: '1280 x 720', 'flat or 3D': 'flat', dock: 'open' }, road: { press: { nearest: 'the foot' } }, did: 'the view "Phases", the microphone on, a shape pressed' },
  { name: '8 message on the presenting bar', cell: { 'what is shown': 'presenting', 'a message': 'one showing', selection: 'nothing', window: '1280 x 720' }, road: { key: 'Shift+5' }, did: 'presenting started by Shift+5, then a message (the look\'s was "Updated by an agent")' },
  { name: '8 message on the marked shape', cell: { 'a message': 'one showing', selection: 'a shape', 'the diagram in hand': 'inside a shape', window: '1280 x 720', 'flat or 3D': 'flat' }, road: { inside: 'CI pipeline', press: { name: 'Failed build' }, link: 'from Source control' }, did: 'inside "CI pipeline", "Failed build" pressed, then a message; then, where the page\'s links go, out by the link "from Source control": the arrival\'s message, read on the shape arrived at (the look\'s)' },
  { name: '5 bar on the row (1366)', cell: rowOfPhases('1366 x 768'), road: REVIEW, did: 'Scale, then "Review" pressed, and pressed twice: the worst window' },
  { name: 'the bar arrives under a resting pointer', cell: { selection: 'several', view: 'Build', window: '1280 x 720', 'flat or 3D': 'flat' }, road: { drawing: 'ticket-to-pull-request', frame: true }, did: '"Ticket to pull request" (one row of shapes, so that a frame drawn up to the bar takes no shape more): several shapes selected by a frame dragged upward and let go where the bar wishes to stand' },
]

/** Main's own fault of the same kind (the look of the view "Phases", its second reader's S3): it is walked beside the sixteen. */
const withDockOpen = (drawing: string, called: string, window: Cell['window'], shapes: OfTheRow = 'each shape'): FaultRow => ({
  name: `main: the tools with the dock open (${called}, ${window}${shapes === 'each shape' ? '' : `; ${shapes}`})`,
  cell: { view: 'Build', dock: 'open', window, selection: 'a shape', 'flat or 3D': 'flat' },
  road: { drawing, key: 'y', press: { each: 'the lower row', shapes } },
  did: `"${called}" in Build, the dock opened by the key Y, ${shapes} of the lower row pressed in turn`,
})

const OF_MAIN: readonly FaultRow[] = [
  // The three briefs' own words of main's fault: are the tools on a pressed shape of the lower row?
  ...(['1280 x 720', '1366 x 768'] as const).flatMap((window) => (['the first six shapes', 'the shapes after the sixth'] as const).map((shapes) => withDockOpen('ai-software-factory', 'AI software factory', window, shapes))),
  withDockOpen('agent-platform-2027', 'Agent platform 2027', '1280 x 720'),
  withDockOpen('agent-platform-2027', 'Agent platform 2027', '1366 x 768'),
]

/** Rows added for one question each, which the row says. */
const ASKED: readonly FaultRow[] = [
  { name: 'the bar beside the pin (1512, "Production")', cell: rowOfPhases('1512 x 860'), road: { phases: SCALE, press: { name: 'Production' } }, did: 'Today, Pilot, Scale in that order, then "Production" pressed: the room where the rules\' answer ends 0.1 px from the pin (does 0.1 px hold on a page)' },
]

/** Every row a browser case walks by its name: the size `short`. */
export const WALKED_ROWS: readonly FaultRow[] = [...FAULTS, ...OF_MAIN, ...ASKED]
