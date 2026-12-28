import type { ArchDocument, DiagramContent } from '../model/types'
import { writtenCounts } from '../model/validate'
import { isRecord, OpError } from './fields'
import { applyOps, MAX_OPS } from './ops'
import { MAX_UI_ACTIONS, nameTables, resolveUiActions, subDiagramById, UI_ACTION_TYPES, UiActionError } from './view'
import type { NameTables, ResolveOptions, UiAction } from './view'

/**
 * The reader of a script: a list of timed steps of view commands that a film is made of with no open tab. It
 * reads the whole list before anything is made and answers either one sentence of refusal or the script as the
 * page that films acts it. Each list of view commands goes through the one reader of view commands
 * (`resolveUiActions`), against the document that is handed in, which is not changed. Pure.
 *
 * A script begins at the main diagram. A step may go into the diagram inside a shape and come out of it: the
 * reader of view commands says which diagrams the stage has gone into at the end of each list, and the next step
 * is read against the diagram that the steps before it left on the stage.
 *
 * `readScript` takes steps of view commands alone. `readScriptWithBatches` also takes a step that holds a batch
 * of operations: it applies each batch by the one reader of operations (`applyOps`) on a working copy, reads
 * each later view step against that copy, and hands back the drawings that the batches left. Both ways call the
 * same checks: the second is no second reader.
 *
 * A script is the text of a stranger: a sentence of this file holds fixed words and numbers that were counted
 * here, and no letter of the script. The reader of view commands names what it refuses in its own way, cut and
 * with its marks written out.
 */

/**
 * What one ask may hold: the length of the film in seconds (less as a gif), its steps, its view commands in all,
 * and its weight as text. Then what its view commands come to: `ids`, the shapes and layers that they hand on
 * to the page in all (as many as one request of view commands hands a tab: enough to show every shape of a
 * drawing of 2,000 shapes anew in each of 120 steps), and `labelReads`, the labels that are read to find its
 * names (about a second of reading). And `depth`, how deep its lists and objects lie in one another, the script
 * itself counted: a script needs 6 (the script, a step, its list of view commands, a view command, a rule or a
 * camera pose in it, a list in that), and two are left over. And `goingsIn`, the times that its view commands go
 * into the diagram inside a shape: the page acts each as a cut and waits for the stage after it, and no step
 * comes out more often than the steps before it went in.
 */
export const SCRIPT_BOUNDS = { seconds: 120, gifSeconds: 60, steps: 120, actions: 600, bytes: 2 * 1024 * 1024, depth: 8, ids: 250_000, labelReads: 2_000_000, goingsIn: 100 } as const

/**
 * What the steps with operations of one script may hold, beside the bounds of a script: such steps; the operations
 * of one step (as many as one batch holds at the door of operations) and of all; the weight of the drawings that
 * its batches make, each weighed once as it is made, as the file of that drawing at its least; the work of reading
 * it, in milliseconds of the clock that is handed; and `depth`, how deep a step with operations nests, the script
 * counted: an operation needs 10 (the script, the step, its operations, one that sets a scenario, its what-ifs,
 * one of them, its changes, one of them, what it sets, the outcomes there), and two are left over.
 */
export const BATCH_BOUNDS = { steps: 60, ops: MAX_OPS, opsInAll: 10_000, bytes: 64 * 1024 * 1024, workMs: 15_000, depth: 12 } as const

/** Bounds as a caller may hand them in place of the ruled numbers. */
export type BatchBounds = { readonly [Bound in keyof typeof BATCH_BOUNDS]: number }

/** The pictures of a second: a step is held to the nearest of them, and steps of one picture are done together, in the order of the list. */
export const SCRIPT_TICKS_A_SECOND = 30

/** A script as the page that films acts it: its length and the time of each step in pictures, the view commands as they were resolved. */
export interface TakeScript {
  ticks: number
  steps: Array<{ tick: number; actions: UiAction[] }>
}

/** A script whose steps may hold operations, as it was worked out: a step of a batch bears the drawing that its batch left in place of view commands. */
export interface BatchScript {
  ticks: number
  steps: Array<TakeScript['steps'][number] | { tick: number; document: ArchDocument }>
}

/** What the reader of a script with batches is handed and never takes by itself. */
export interface BatchHands {
  /** The folder of the workspace whose packs an operation may name a shape of. Absent: no pack is read. */
  packsOf?: string
  /** The clock that the work of reading is summed on, in milliseconds. */
  now: () => number
  /** Gives a turn away to whatever else waits. */
  turn: () => Promise<void>
}

type Kind = (typeof UI_ACTION_TYPES)[number]

/**
 * Every kind of view command, as a script takes it or refuses it: a new kind is a decision made here. Refused
 * are the kinds that end a take or stand in none, and those that nobody has read against a stage at rest.
 */
export const SCRIPT_TAKES: Record<Kind, boolean> = {
  view: true,
  showOnly: true,
  showAll: true,
  focusLayers: true,
  select: false,
  raiseLayer: false,
  openDiagram: true,
  closeDiagram: true,
  openDrawing: false,
  open: false,
  toast: false,
  factory: false,
  playback: false,
  breakpoint: false,
  flow: false,
  record: false,
}

const TAKEN = (Object.keys(SCRIPT_TAKES) as Kind[]).filter((kind) => SCRIPT_TAKES[kind])
const THE_KINDS = `a script takes the view commands ${TAKEN.slice(0, -1).join(', ')} and ${TAKEN.at(-1)}`

const MB = 1024 * 1024
const A_STEP = '"at" (seconds from the start) and "actions" (a list of view commands)'
const SAYS = {
  list: `A script is a list of one step or more: each step holds ${A_STEP}.`,
  steps: (held: number): string => `A script holds ${SCRIPT_BOUNDS.steps} steps at the most: this one holds ${held}.`,
  actions: (held: number): string => `A script holds ${SCRIPT_BOUNDS.actions} view commands at the most: this one holds ${held}.`,
  weight: `A script is ${SCRIPT_BOUNDS.bytes / MB} MB of text at the most.`,
  deep: `A script nests lists and objects ${SCRIPT_BOUNDS.depth} deep at the most, itself counted: its steps, their view commands, and what a view command holds.`,
  labels: (held: number): string => `A script reads ${SCRIPT_BOUNDS.labelReads} labels at the most to find what it names (a name that is no id is held against every shape, or every layer): this one reads ${held}. Name shapes and layers by their ids.`,
  goingsIn: (held: number): string => `a script goes into a diagram ${SCRIPT_BOUNDS.goingsIn} times at the most: this one goes in ${held} times, and this is the first past ${SCRIPT_BOUNDS.goingsIn}.`,
  long: `The film of a script is ${SCRIPT_BOUNDS.seconds} seconds at the most, ${SCRIPT_BOUNDS.gifSeconds} as a gif.`,
  duration: '"duration" is the length of the film in seconds: a number above 0.',
  step: `a step holds ${A_STEP}, and nothing else.`,
  batch: `a step with "ops" is a batch of operations, and batches are not taken yet: ${THE_KINDS}.`,
  at: '"at" is a number of seconds from the start, 0 or more.',
  back: '"at" is never earlier than the "at" of the step before.',
  past: '"at" is at or past the last picture of the film, whose length "duration" says, and a step is seen from the picture after its own: make the film longer or the step earlier.',
  none: 'a step holds one view command or more, like { "type": "showAll" }.',
  many: (held: number): string => `a step holds ${MAX_UI_ACTIONS} view commands at the most: this one holds ${held}.`,
  ids: (held: number): string => `the view commands of a script show, frame and focus ${SCRIPT_BOUNDS.ids} shapes and layers at the most in all: with this step they come to ${held}.`,
  kind: `${THE_KINDS}, and no other kind.`,
  tab: '"tab" gives the diagram a tab on a page that a person looks at, and the page that films has none: leave "tab" out.',
  cut: '"cut" cuts the stack on a page that a person looks at, and a film does not hold a cut: hide the layers above with "hide" instead.',
  besideOps: 'a script with a step of "ops" does not go into a diagram or out of one yet: leave out the steps with "ops", or this view command.',
  batchStep: 'a step with "ops" holds "at" (seconds from the start) and "ops" (a list of one operation or more), and nothing else.',
} as const

/** What is said of the bounds of steps with operations: each takes the bound that is in force. */
const SAYS_OF_BATCHES = {
  steps: (most: number, held: number): string => `A script holds ${most} steps with "ops" at the most: this one holds ${held}.`,
  ops: (most: number, held: number): string => `a step holds ${most} operations at the most: this one holds ${held}.`,
  opsInAll: (most: number, held: number): string => `A script holds ${most} operations at the most in all its steps: this one holds ${held}.`,
  deep: (most: number): string => `A step with "ops" nests lists and objects ${most} deep at the most, the script counted: its operations, and what an operation holds.`,
  heavy: (most: number): string => `the drawings that the steps with "ops" of a script make weigh ${Number((most / MB).toFixed(2))} MB together at the most, and with this step they weigh more: send fewer steps with "ops", or a smaller drawing.`,
  work: (mostMs: number): string => `reading a script takes ${mostMs / 1000} seconds of work at the most, and the steps before this one took more: send fewer steps with "ops", or smaller ones.`,
  labels: (held: number): string => `a script reads ${SCRIPT_BOUNDS.labelReads} labels at the most to find what it names: with this step it reads ${held}. Name shapes and layers by their ids.`,
} as const

type Refused = { refused: string }
const refused = (says: string): Refused => ({ refused: says })
/** A refusal of one step, by its number from 0. */
const atStep = (step: number, says: string): Refused => refused(`steps[${step}]: ${says}`)

/** The marks that the text of a script writes as two letters: a backspace, a tab, the three breaks of a line, a quotation mark and a backslash. */
const WRITTEN_AS_TWO = new Set([0x08, 0x09, 0x0a, 0x0c, 0x0d, 0x22, 0x5c])
const isSecondOfPair = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff

/**
 * The bytes of a text between its quotation marks, as the text of a script holds it: UTF-8, a mark of control
 * and half a pair alone by their numbers. A count past `most` is not finished: it is past it, and that is all
 * that is asked of it.
 */
function bytesOfText(text: string, most: number): number {
  // A letter is a byte at the least: a text of more letters than may still come is not read.
  if (text.length > most) return text.length
  let bytes = 0
  for (let at = 0; at < text.length && bytes <= most; at += 1) {
    const unit = text.charCodeAt(at)
    if (WRITTEN_AS_TWO.has(unit)) bytes += 2
    else if (unit < 0x20) bytes += 6
    else if (unit < 0x80) bytes += 1
    else if (unit < 0x800) bytes += 2
    else if (unit < 0xd800 || unit > 0xdfff) bytes += 3
    else if (unit < 0xdc00 && isSecondOfPair(text.charCodeAt(at + 1))) {
      bytes += 4
      at += 1
    } else bytes += 6
  }
  return bytes
}

/** The bytes that may still come while a script is walked: below nought, the script weighs more than one may. */
interface Scale {
  left: number
}

/** The four letters of nothing, as a text writes what is no value of it. */
const NOTHING = 4

/** How deep the walk goes and what it says past that; `ops`: the depth of what a step holds under "ops", where that has one of its own. */
interface Depth {
  most: number
  says: string
  ops?: Depth
}
const OF_A_SCRIPT: Depth = { most: SCRIPT_BOUNDS.depth, says: SAYS.deep }
/** A step lies two deep in a script, the script counted. */
const DEPTH_OF_A_STEP = 2

/**
 * Walks what was sent as a script, down to the depth that a script may have, and takes from the scale the bytes
 * of the text that it was sent as: its texts, numbers and words, the marks of its lists and objects, its commas
 * and the names of its fields. Says the sentence of the first bound that it passes, of its depth or of its
 * weight, and stops there; a list of more entries than bytes may still come is not walked. Writes nothing.
 */
function passedOnTheWalk(value: unknown, depth: number, scale: Scale, deep: Depth): string | undefined {
  if (typeof value === 'string') scale.left -= 2 + bytesOfText(value, scale.left)
  else if (typeof value === 'number') scale.left -= Number.isFinite(value) ? String(value).length : NOTHING
  else if (typeof value === 'boolean') scale.left -= value ? 4 : 5
  else if (typeof value !== 'object' || value === null) scale.left -= NOTHING
  else {
    if (depth > deep.most) return deep.says
    // One of its two marks; each entry takes one more, its comma (the first entry's stands for the second mark), and an empty one its second mark.
    scale.left -= 1
    if (Array.isArray(value)) {
      if (value.length > scale.left) return SAYS.weight
      for (const entry of value) {
        scale.left -= 1
        const passed = passedOnTheWalk(entry, depth + 1, scale, deep)
        if (passed) return passed
      }
      if (value.length === 0) scale.left -= 1
    } else {
      let fields = 0
      for (const name in value) {
        if (!Object.hasOwn(value, name)) continue
        fields += 1
        // The name in its quotation marks, the colon and the comma.
        scale.left -= 4 + bytesOfText(name, scale.left)
        const under = depth === DEPTH_OF_A_STEP && name === 'ops' && deep.ops ? deep.ops : deep
        const passed = passedOnTheWalk((value as Record<string, unknown>)[name], depth + 1, scale, under)
        if (passed) return passed
      }
      if (fields === 0) scale.left -= 1
    }
  }
  return scale.left < 0 ? SAYS.weight : undefined
}

/** A step by its form alone: its time in seconds and its list of view commands, nothing of which is read yet. */
interface StepAsSent {
  seconds: number
  actions: unknown[]
}

/** A step with operations by its form alone: its time in seconds and its batch, nothing of which is read yet. */
interface BatchAsSent {
  seconds: number
  ops: unknown[]
}

const holdsOps = (step: unknown): step is Record<string, unknown> => isRecord(step) && Object.hasOwn(step, 'ops')
/** Whether a step holds its time and this one list, and nothing else. */
const holdsOnly = (step: Record<string, unknown>, list: 'actions' | 'ops'): boolean => !Object.keys(step).some((key) => key !== 'at' && key !== list) && Object.hasOwn(step, 'at') && Array.isArray(step[list])

/**
 * The steps of a list by their form, or the first refusal: a step that is no step, a time that is no time or
 * that goes back. A step with "ops" is refused as a batch that is not taken, unless `batches` are: then it holds
 * its time and a list of one operation or more.
 */
function stepsAsSent(script: unknown[]): StepAsSent[] | Refused
function stepsAsSent(script: unknown[], batches: 'batches'): Array<StepAsSent | BatchAsSent> | Refused
function stepsAsSent(script: unknown[], batches?: 'batches'): Array<StepAsSent | BatchAsSent> | Refused {
  const sent: Array<StepAsSent | BatchAsSent> = []
  for (const [number, step] of script.entries()) {
    const batch = holdsOps(step)
    if (batch && !batches) return atStep(number, SAYS.batch)
    if (batch && (!holdsOnly(step, 'ops') || (step.ops as unknown[]).length === 0)) return atStep(number, SAYS.batchStep)
    if (!batch && (!isRecord(step) || !holdsOnly(step, 'actions'))) return atStep(number, SAYS.step)
    const { at: seconds, actions, ops } = step as Record<string, unknown>
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return atStep(number, SAYS.at)
    if (seconds < (sent.at(-1)?.seconds ?? 0)) return atStep(number, SAYS.back)
    sent.push(batch ? { seconds, ops: ops as unknown[] } : { seconds, actions: actions as unknown[] })
  }
  return sent
}

/** The lists of a view command that hold shapes, and those that hold layers: by their ids, or as they are sent by a label or a name too. */
const LISTS_OF_SHAPES = ['shapes', 'fit'] as const
const LISTS_OF_LAYERS = ['layers', 'hide', 'show'] as const

/**
 * How many labels the reader of view commands reads to find the names of a script: a name that is the id of a
 * shape, or of a layer, is found by its id and reads none; any other is held against every shape, or every
 * layer, of the diagram. Counted on the script as it was sent: nothing is looked up.
 */
function labelsToRead(document: Pick<DiagramContent, 'nodes' | 'layers'>, sent: readonly StepAsSent[]): number {
  const layers = new Set<unknown>(document.layers.map((layer) => layer.id))
  const lists = [
    { keys: LISTS_OF_SHAPES, among: Object.keys(document.nodes).length, isId: (name: string): boolean => Object.hasOwn(document.nodes, name) },
    { keys: LISTS_OF_LAYERS, among: document.layers.length, isId: (name: string): boolean => layers.has(name) },
  ]
  let reads = 0
  for (const { actions } of sent) {
    for (const action of actions) {
      if (!isRecord(action)) continue
      for (const { keys, among, isId } of lists) {
        for (const key of keys) {
          const list = action[key]
          if (!Array.isArray(list)) continue
          for (const name of list) if (typeof name === 'string' && !isId(name)) reads += among
        }
      }
    }
  }
  return reads
}

/** How many shapes and layers the view commands of one step hand on, list by list. */
function idsHandedOn(actions: UiAction[]): number {
  let ids = 0
  for (const action of actions) {
    for (const key of [...LISTS_OF_SHAPES, ...LISTS_OF_LAYERS]) {
      const list = (action as Record<string, unknown>)[key]
      if (Array.isArray(list)) ids += list.length
    }
  }
  return ids
}

/** The kind of a view command where it is a kind that the app has; else undefined, whatever was sent. */
const kindOf = (action: unknown): Kind | undefined => (isRecord(action) && typeof action.type === 'string' && Object.hasOwn(SCRIPT_TAKES, action.type) ? (action.type as Kind) : undefined)

/** Whether a view command goes into the diagram inside a shape, or out of the one that is open. */
const goesInOrOut = (action: unknown): boolean => {
  const kind = kindOf(action)
  return kind === 'openDiagram' || kind === 'closeDiagram'
}

/**
 * The refusal of a script that goes into a diagram more often than one may: at the first going in past the
 * bound, with how often the script goes in. Counted on the script as it was sent: nothing is looked up.
 */
function goingsInRefused(sent: readonly StepAsSent[]): Refused | undefined {
  let held = 0
  let firstPast: { number: number; place: number } | undefined
  for (const [number, { actions }] of sent.entries()) {
    for (const [place, action] of actions.entries()) {
      if (kindOf(action) !== 'openDiagram') continue
      held += 1
      if (held === SCRIPT_BOUNDS.goingsIn + 1) firstPast = { number, place }
    }
  }
  return firstPast && atStep(firstPast.number, `actions[${firstPast.place}] (openDiagram): ${SAYS.goingsIn(held)}`)
}

/** The diagram that a way ends in: the last diagram gone into, or the main one where the way is empty. */
function diagramOn(document: ArchDocument, way: readonly string[]): DiagramContent {
  const last = way.at(-1)
  return (last === undefined ? undefined : subDiagramById(document, last)) ?? document
}

/** The refusal of the view commands of one step by what needs no drawing: a list of none or of more than the reader of view commands takes at once, a kind that a script does not take, the word "tab" in a going in, the word "cut" in a focus. */
function actionsRefused(number: number, actions: unknown[]): Refused | undefined {
  if (actions.length === 0) return atStep(number, SAYS.none)
  if (actions.length > MAX_UI_ACTIONS) return atStep(number, SAYS.many(actions.length))
  for (const [place, action] of actions.entries()) {
    const kind = kindOf(action)
    if (kind === undefined || !SCRIPT_TAKES[kind]) return atStep(number, `actions[${place}]${kind ? ` (${kind})` : ''}: ${SAYS.kind}`)
    if (kind === 'openDiagram' && isRecord(action) && Object.hasOwn(action, 'tab')) return atStep(number, `actions[${place}] (${kind}): ${SAYS.tab}`)
    if (kind === 'focusLayers' && isRecord(action) && Object.hasOwn(action, 'cut')) return atStep(number, `actions[${place}] (${kind}): ${SAYS.cut}`)
  }
  return undefined
}

/**
 * The view commands of one step as the reader of view commands resolves them against a drawing, or the refusal of
 * the step in that reader's own sentence. `tables`: the tables of names of that drawing, which the steps before
 * this one have asked. `along`: the holder of the diagrams that the stage has gone into before this step, which
 * bears those after it once the step is read; with none the step is read at the main diagram.
 */
function actionsResolved(document: ArchDocument, number: number, actions: unknown[], tables: NameTables, along?: ResolveOptions['along']): UiAction[] | Refused {
  try {
    return resolveUiActions(document, actions, { tables, along })
  } catch (error) {
    if (error instanceof UiActionError) return atStep(number, error.message)
    throw error
  }
}

/** The length of a film in pictures, by what was sent as its length in seconds (absent: the last step and one second more), or the refusal of the script. */
function ticksOf(sent: ReadonlyArray<{ seconds: number }>, duration: unknown, gif: boolean): number | Refused {
  const length = duration === undefined ? sent[sent.length - 1].seconds + 1 : duration
  if (typeof length !== 'number' || !Number.isFinite(length) || length <= 0) return refused(SAYS.duration)
  // A film has one picture at the least.
  const ticks = Math.max(1, Math.round(length * SCRIPT_TICKS_A_SECOND))
  return ticks > (gif ? SCRIPT_BOUNDS.gifSeconds : SCRIPT_BOUNDS.seconds) * SCRIPT_TICKS_A_SECOND ? refused(SAYS.long) : ticks
}

/** The picture of a step. A time of minus nought is the start: the page is handed a count from 0. */
const tickOf = (seconds: number): number => Math.max(0, Math.round(seconds * SCRIPT_TICKS_A_SECOND))
/** The pictures of a film are 0 to ticks - 1, and a step after the start is noted a hair after the picture of its tick: it stands from the next one. */
const pastTheFilm = (tick: number, ticks: number): boolean => tick > 0 && tick >= ticks - 1

/**
 * Reads a script whole against a document: `input` is what was sent as the script, `duration` what was sent as
 * the length of the film in seconds (absent: the last step and one second more), `gif` whether the film is one.
 * A step of the start is acted before the first picture; every later step leaves a picture after its own.
 * The goings into a diagram are counted on the script as it was sent, before a label is counted or a step read.
 * The labels that a script reads are counted whole and against the main diagram where no step goes into a
 * diagram or out of one; else step by step, each step against the diagram that it begins in.
 * Answers the script for the page, or `refused`: one sentence on one line, for a step with its number from 0.
 */
export function readScript(document: ArchDocument, input: unknown, { duration, gif }: { duration?: unknown; gif: boolean }): TakeScript | Refused {
  if (!Array.isArray(input) || input.length === 0) return refused(SAYS.list)
  if (input.length > SCRIPT_BOUNDS.steps) return refused(SAYS.steps(input.length))
  const passed = passedOnTheWalk(input, 1, { left: SCRIPT_BOUNDS.bytes }, OF_A_SCRIPT)
  if (passed) return refused(passed)
  const sent = stepsAsSent(input)
  if ('refused' in sent) return sent
  const commands = sent.reduce((sum, step) => sum + step.actions.length, 0)
  if (commands > SCRIPT_BOUNDS.actions) return refused(SAYS.actions(commands))
  const goingsIn = goingsInRefused(sent)
  if (goingsIn) return goingsIn
  const inAndOut = sent.some((step) => step.actions.some(goesInOrOut))
  let labels = inAndOut ? 0 : labelsToRead(document, sent)
  if (labels > SCRIPT_BOUNDS.labelReads) return refused(SAYS.labels(labels))

  const ticks = ticksOf(sent, duration, gif)
  if (typeof ticks !== 'number') return ticks

  const steps: TakeScript['steps'] = []
  // The document does not change while its script is read: every step asks the same tables of names.
  const tables = nameTables()
  let ids = 0
  /** The diagrams that the stage has gone into as the steps go: a script begins at the main diagram. */
  const along: NonNullable<ResolveOptions['along']> = { way: [] }
  for (const [number, step] of sent.entries()) {
    const tick = tickOf(step.seconds)
    if (pastTheFilm(tick, ticks)) return atStep(number, SAYS.past)
    const kinds = actionsRefused(number, step.actions)
    if (kinds) return kinds
    if (inAndOut) {
      labels += labelsToRead(diagramOn(document, along.way), [step])
      if (labels > SCRIPT_BOUNDS.labelReads) return atStep(number, SAYS_OF_BATCHES.labels(labels))
    }
    const read = actionsResolved(document, number, step.actions, tables, along)
    if ('refused' in read) return read
    // Counted step by step, so that the reading ends at the step that passes the bound.
    ids += idsHandedOn(read)
    if (ids > SCRIPT_BOUNDS.ids) return atStep(number, SAYS.ids(ids))
    steps.push({ tick, actions: read })
  }
  return { ticks, steps }
}

/** The refusal of a script by the counts of its steps with operations: such steps, the operations of one, the operations of all. */
function batchesRefused(sent: ReadonlyArray<StepAsSent | BatchAsSent>, bounds: BatchBounds): Refused | undefined {
  const batches = sent.flatMap((step, number) => ('ops' in step ? [{ number, held: step.ops.length }] : []))
  if (batches.length > bounds.steps) return refused(SAYS_OF_BATCHES.steps(bounds.steps, batches.length))
  const large = batches.find(({ held }) => held > bounds.ops)
  if (large) return atStep(large.number, SAYS_OF_BATCHES.ops(bounds.ops, large.held))
  const inAll = batches.reduce((sum, { held }) => sum + held, 0)
  return inAll > bounds.opsInAll ? refused(SAYS_OF_BATCHES.opsInAll(bounds.opsInAll, inAll)) : undefined
}

/** A script with batches while its steps are worked out: the copy that the last batch left with the tables of names of that copy, and what was counted so far. */
interface Chain {
  copy: ArchDocument
  tables: NameTables
  labels: number
  ids: number
  weight: number
}

/**
 * One step worked out on the chain: a batch is applied in Basic on the copy that stands, which it replaces, and
 * the drawing that it leaves is weighed; a view step is read against the copy that stands, its labels counted
 * before it is read. Answers the step for the page, or its refusal: for a batch, the sentence of the reader of
 * operations itself on one line.
 */
function stepWorked(chain: Chain, number: number, step: StepAsSent | BatchAsSent, packsOf: string | undefined, bounds: BatchBounds): BatchScript['steps'][number] | Refused {
  const tick = tickOf(step.seconds)
  if ('ops' in step) {
    try {
      // The answers and the warnings of the batch are let go here.
      chain.copy = applyOps(chain.copy, step.ops, { interface: 'basic', packsOf }).doc
      // A copy is replaced and never changed: tables last as long as their copy stands, and none is asked of another.
      chain.tables = nameTables()
    } catch (error) {
      if (error instanceof OpError) return atStep(number, error.message.replace(/\s+/g, ' ').trim())
      throw error
    }
    chain.weight += writtenCounts(chain.copy).least
    return chain.weight > bounds.bytes ? atStep(number, SAYS_OF_BATCHES.heavy(bounds.bytes)) : { tick, document: chain.copy }
  }
  chain.labels += labelsToRead(chain.copy, [step])
  if (chain.labels > SCRIPT_BOUNDS.labelReads) return atStep(number, SAYS_OF_BATCHES.labels(chain.labels))
  // No step of a script with batches goes into a diagram or out of one: every view step is read at the main diagram.
  const read = actionsResolved(chain.copy, number, step.actions, chain.tables)
  if ('refused' in read) return read
  chain.ids += idsHandedOn(read)
  return chain.ids > SCRIPT_BOUNDS.ids ? atStep(number, SAYS.ids(chain.ids)) : { tick, actions: read }
}

/**
 * Works the steps of a script with batches out, in the order of the list, beginning on the document that was
 * handed in. A turn is given away between every two steps. The work is summed over what each step took on the
 * clock that is handed, never over the wait of a turn, and read after each step: past its bound the next step
 * is refused, so that no batch is cut in its middle. The first refusal ends it, and nothing is handed back.
 */
async function chainWorked(document: ArchDocument, sent: ReadonlyArray<StepAsSent | BatchAsSent>, ticks: number, hands: BatchHands, bounds: BatchBounds): Promise<BatchScript | Refused> {
  const chain: Chain = { copy: document, tables: nameTables(), labels: 0, ids: 0, weight: 0 }
  const steps: BatchScript['steps'] = []
  let workMs = 0
  for (const [number, step] of sent.entries()) {
    if (number > 0) await hands.turn()
    if (workMs > bounds.workMs) return atStep(number, SAYS_OF_BATCHES.work(bounds.workMs))
    const began = hands.now()
    const worked = stepWorked(chain, number, step, hands.packsOf, bounds)
    if ('refused' in worked) return worked
    steps.push(worked)
    workMs += hands.now() - began
  }
  return { ticks, steps }
}

/**
 * Reads a script whose steps may hold operations: a step is "at" with "actions", or "at" with "ops", a batch of
 * one operation or more. `input`, `duration` and `gif` are those of `readScript`; `hands` is what the reader
 * never takes by itself; `bounds` are the ruled ones unless others are handed.
 *
 * It answers in two halves. At once, with no operation applied and no turn given away: `refused`, for the form
 * of the script or a count of it, or `work`. `work()` is the half that waits: it works the steps out in the
 * order of the list and answers a promise of the script, or of `refused`. Each batch is applied once, in Basic,
 * on the copy that the batch before it left; a view step is read against the copy that the last batch before it
 * left; a step of a batch bears the drawing that its batch left, the very object that the reader of operations
 * answered. The document that is handed in is not changed.
 *
 * A script with no step of "ops" is handed to `readScript`, and `work()` answers what that read. One that holds
 * a step of "ops" and a view command that goes into a diagram or out of one is refused at once.
 */
export function readScriptWithBatches(
  document: ArchDocument,
  input: unknown,
  { duration, gif }: { duration?: unknown; gif: boolean },
  hands: BatchHands,
  bounds: BatchBounds = BATCH_BOUNDS,
): Refused | { work: () => Promise<BatchScript | Refused> } {
  if (!Array.isArray(input) || input.length > SCRIPT_BOUNDS.steps || !input.some(holdsOps)) {
    const read = readScript(document, input, { duration, gif })
    return 'refused' in read ? read : { work: () => Promise.resolve(read) }
  }
  const passed = passedOnTheWalk(input, 1, { left: SCRIPT_BOUNDS.bytes }, { ...OF_A_SCRIPT, ops: { most: bounds.depth, says: SAYS_OF_BATCHES.deep(bounds.depth) } })
  if (passed) return refused(passed)
  const sent = stepsAsSent(input, 'batches')
  if ('refused' in sent) return sent
  const counted = batchesRefused(sent, bounds)
  if (counted) return counted
  const commands = sent.reduce((sum, step) => sum + ('actions' in step ? step.actions.length : 0), 0)
  if (commands > SCRIPT_BOUNDS.actions) return refused(SAYS.actions(commands))
  const ticks = ticksOf(sent, duration, gif)
  if (typeof ticks !== 'number') return ticks
  for (const [number, step] of sent.entries()) {
    if (pastTheFilm(tickOf(step.seconds), ticks)) return atStep(number, SAYS.past)
    const kinds = 'actions' in step ? actionsRefused(number, step.actions) : undefined
    if (kinds) return kinds
    if ('actions' in step) {
      const place = step.actions.findIndex(goesInOrOut)
      if (place >= 0) return atStep(number, `actions[${place}] (${kindOf(step.actions[place])}): ${SAYS.besideOps}`)
    }
  }
  let worked: Promise<BatchScript | Refused> | undefined
  return { work: () => (worked ??= chainWorked(document, sent, ticks, hands, bounds)) }
}
