/**
 * THE AXES OF THE TABLE OF TRIES: every thing that floats on the stage is held against the windows, views and
 * selections people have. ONE list: the unit cases and the browser
 * file (e2e/stage-room.spec.ts) read the same rows. The names and the values are the words `shownBy` of
 * ../ranks.ts says.
 */
export const AXES = {
  window: ['1024 x 720', '1280 x 720', '1366 x 768', '1440 x 820', '1512 x 860', '1920 x 1080'],
  'flat or 3D': ['flat', '3D'],
  view: ['Build', 'Story', 'Simulate', 'Observe', 'Bottleneck', 'Movie', 'Phases', 'Basic'],
  selection: ['nothing', 'a shape', 'a connector', 'several'],
  'the diagram in hand': ['the top one', 'inside a shape', 'inside after "Go back"'],
  microphone: ['off', 'on'],
  'side panel': ['open', 'hidden'],
  dock: ['open', 'closed'],
  'what is shown': ['usual', 'the distraction-free build', 'presenting'],
  'the camera': ['as opened', 'after a zoom', 'after a turn'],
  'text size': ['the usual step', 'the largest'],
  'a message': ['none', 'one showing'],
  deviceScaleFactor: ['1', '2'],
  // The first seven are the brief's; the rest are the ways ../ranks.ts says a thing of its lists is brought up.
  'what is brought up': [
    'nothing',
    'a pointer resting on a shape',
    'a drag held in the air',
    'a run paused at a step',
    'a tutorial',
    'the welcome',
    'the picture viewer',
    'the open card of a shape',
    'some shapes shown alone',
    'lanes by team',
    'a drawing that stands for AWS',
    'a decision on the drawing',
    'a layer in hand',
    'a flag on the drawing',
    'a shape just made',
    'a file held over the page',
    'an agent at work',
    'a layer hidden here',
  ],
} as const

export type Axis = keyof typeof AXES
export type Cell = { [A in Axis]: (typeof AXES)[A][number] }

export const AXIS_NAMES = Object.keys(AXES) as Axis[]

/** The six axes the night's eight faults were made of: every four of their values are tried together. */
export const FAULT_AXES = ['window', 'flat or 3D', 'view', 'selection', 'the diagram in hand', 'microphone'] as const satisfies readonly Axis[]

/**
 * What cannot be, said of as many values as are given: Basic has no dock, no microphone and no distraction-free
 * build (the command is greyed there: src/commands/defs/modes.ts), a turn is of 3D alone, presenting has neither
 * the side panel nor the dock.
 */
export function can(cell: Partial<Cell>): boolean {
  const basic = cell.view === 'Basic'
  const presenting = cell['what is shown'] === 'presenting'
  if (basic && (cell.dock === 'open' || cell.microphone === 'on' || cell['what is shown'] === 'the distraction-free build')) return false
  if (presenting && (cell['side panel'] === 'open' || cell.dock === 'open')) return false
  if (cell['the camera'] === 'after a turn' && cell['flat or 3D'] === 'flat') return false
  return true
}

/** A window's size in px. */
export function sizeOf(window: Cell['window']): { width: number; height: number } {
  const [width, height] = window.split(' x ').map(Number)
  return { width, height }
}

/**
 * The drawing a cell is tried on: bound to the diagram in hand and to the view, never a free axis. A diagram
 * inside is of "AI software factory" in every view: the example in three phases has no diagram inside.
 */
export function drawingOf(cell: Pick<Cell, 'view' | 'the diagram in hand'>): string {
  if (cell['the diagram in hand'] !== 'the top one') return 'ai-software-factory'
  return cell.view === 'Phases' ? 'ticket-in-three-phases' : 'agent-platform-2027'
}
