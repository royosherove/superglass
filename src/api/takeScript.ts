import type { ArchDocument } from '../model/types'
import { isRecord } from './fields'
import { MAX_UI_ACTIONS, resolveUiActions, UI_ACTION_TYPES, UiActionError } from './view'
import type { UiAction } from './view'

/**
 * The reader of a script: a list of timed steps of view commands that a film is made of with no open tab. It
 * reads the whole list before anything is made and answers either one sentence of refusal or the script as the
 * page that films acts it. Each list of view commands goes through the one reader of view commands
 * (`resolveUiActions`), against the document that is handed in, which is not changed. Pure.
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
 * camera pose in it, a list in that), and two are left over.
 */
export const SCRIPT_BOUNDS = { seconds: 120, gifSeconds: 60, steps: 120, actions: 600, bytes: 2 * 1024 * 1024, depth: 8, ids: 250_000, labelReads: 2_000_000 } as const

/** The pictures of a second: a step is held to the nearest of them, and steps of one picture are done together, in the order of the list. */
export const SCRIPT_TICKS_A_SECOND = 30

/** A script as the page that films acts it: its length and the time of each step in pictures, the view commands as they were resolved. */
export interface TakeScript {
  ticks: number
  steps: Array<{ tick: number; actions: UiAction[] }>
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
  openDiagram: false,
  closeDiagram: false,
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

const A_STEP = '"at" (seconds from the start) and "actions" (a list of view commands)'
const SAYS = {
  list: `A script is a list of one step or more: each step holds ${A_STEP}.`,
  steps: (held: number): string => `A script holds ${SCRIPT_BOUNDS.steps} steps at the most: this one holds ${held}.`,
  actions: (held: number): string => `A script holds ${SCRIPT_BOUNDS.actions} view commands at the most: this one holds ${held}.`,
  weight: `A script is ${SCRIPT_BOUNDS.bytes / (1024 * 1024)} MB of text at the most.`,
  deep: `A script nests lists and objects ${SCRIPT_BOUNDS.depth} deep at the most, itself counted: its steps, their view commands, and what a view command holds.`,
  labels: (held: number): string => `A script reads ${SCRIPT_BOUNDS.labelReads} labels at the most to find what it names (a name that is no id is held against every shape, or every layer): this one reads ${held}. Name shapes and layers by their ids.`,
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

/**
 * Walks what was sent as a script, down to the depth that a script may have, and takes from the scale the bytes
 * of the text that it was sent as: its texts, numbers and words, the marks of its lists and objects, its commas
 * and the names of its fields. Says the sentence of the first bound that it passes, `deep` or `weight`, and
 * stops there; a list of more entries than bytes may still come is not walked. Writes nothing.
 */
function passedOnTheWalk(value: unknown, depth: number, scale: Scale): 'deep' | 'weight' | undefined {
  if (typeof value === 'string') scale.left -= 2 + bytesOfText(value, scale.left)
  else if (typeof value === 'number') scale.left -= Number.isFinite(value) ? String(value).length : NOTHING
  else if (typeof value === 'boolean') scale.left -= value ? 4 : 5
  else if (typeof value !== 'object' || value === null) scale.left -= NOTHING
  else {
    if (depth > SCRIPT_BOUNDS.depth) return 'deep'
    // One of its two marks; each entry takes one more, its comma (the first entry's stands for the second mark), and an empty one its second mark.
    scale.left -= 1
    if (Array.isArray(value)) {
      if (value.length > scale.left) return 'weight'
      for (const entry of value) {
        scale.left -= 1
        const passed = passedOnTheWalk(entry, depth + 1, scale)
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
        const passed = passedOnTheWalk((value as Record<string, unknown>)[name], depth + 1, scale)
        if (passed) return passed
      }
      if (fields === 0) scale.left -= 1
    }
  }
  return scale.left < 0 ? 'weight' : undefined
}

/** A step by its form alone: its time in seconds and its list of view commands, nothing of which is read yet. */
interface StepAsSent {
  seconds: number
  actions: unknown[]
}

/** The steps of a list by their form, or the first refusal: a step that is no step, a batch, a time that is no time or that goes back. */
function stepsAsSent(script: unknown[]): StepAsSent[] | Refused {
  const sent: StepAsSent[] = []
  for (const [number, step] of script.entries()) {
    if (isRecord(step) && Object.hasOwn(step, 'ops')) return atStep(number, SAYS.batch)
    if (!isRecord(step) || Object.keys(step).some((key) => key !== 'at' && key !== 'actions') || !Object.hasOwn(step, 'at') || !Array.isArray(step.actions)) return atStep(number, SAYS.step)
    const { at: seconds, actions } = step
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return atStep(number, SAYS.at)
    if (seconds < (sent.at(-1)?.seconds ?? 0)) return atStep(number, SAYS.back)
    sent.push({ seconds, actions })
  }
  return sent
}

/** The lists of a view command that hold shapes, and those that hold layers: by their ids, or as they are sent by a label or a name too. */
const LISTS_OF_SHAPES = ['shapes', 'fit'] as const
const LISTS_OF_LAYERS = ['layers', 'hide', 'show'] as const

/**
 * How many labels the reader of view commands reads to find the names of a script: a name that is the id of a
 * shape, or of a layer, is found by its id and reads none; any other is held against every shape, or every
 * layer, of the drawing. Counted on the script as it was sent: nothing is looked up.
 */
function labelsToRead(document: ArchDocument, sent: StepAsSent[]): number {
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

/**
 * The view commands of one step as the reader of view commands resolves them, or the refusal of the step: a list
 * of none or of more than that reader takes at once, a kind that a script does not take, then that reader's own
 * sentence.
 */
function actionsRead(document: ArchDocument, number: number, actions: unknown[]): UiAction[] | Refused {
  if (actions.length === 0) return atStep(number, SAYS.none)
  if (actions.length > MAX_UI_ACTIONS) return atStep(number, SAYS.many(actions.length))
  for (const [place, action] of actions.entries()) {
    const kind = kindOf(action)
    if (kind === undefined || !SCRIPT_TAKES[kind]) return atStep(number, `actions[${place}]${kind ? ` (${kind})` : ''}: ${SAYS.kind}`)
  }
  try {
    return resolveUiActions(document, actions)
  } catch (error) {
    if (error instanceof UiActionError) return atStep(number, error.message)
    throw error
  }
}

/**
 * Reads a script whole against a document: `input` is what was sent as the script, `duration` what was sent as
 * the length of the film in seconds (absent: the last step and one second more), `gif` whether the film is one.
 * A step of the start is acted before the first picture; every later step leaves a picture after its own.
 * Answers the script for the page, or `refused`: one sentence on one line, for a step with its number from 0.
 */
export function readScript(document: ArchDocument, input: unknown, { duration, gif }: { duration?: unknown; gif: boolean }): TakeScript | Refused {
  if (!Array.isArray(input) || input.length === 0) return refused(SAYS.list)
  if (input.length > SCRIPT_BOUNDS.steps) return refused(SAYS.steps(input.length))
  const passed = passedOnTheWalk(input, 1, { left: SCRIPT_BOUNDS.bytes })
  if (passed) return refused(SAYS[passed])
  const sent = stepsAsSent(input)
  if ('refused' in sent) return sent
  const commands = sent.reduce((sum, step) => sum + step.actions.length, 0)
  if (commands > SCRIPT_BOUNDS.actions) return refused(SAYS.actions(commands))
  const labels = labelsToRead(document, sent)
  if (labels > SCRIPT_BOUNDS.labelReads) return refused(SAYS.labels(labels))

  const length = duration === undefined ? sent[sent.length - 1].seconds + 1 : duration
  if (typeof length !== 'number' || !Number.isFinite(length) || length <= 0) return refused(SAYS.duration)
  // A film has one picture at the least.
  const ticks = Math.max(1, Math.round(length * SCRIPT_TICKS_A_SECOND))
  if (ticks > (gif ? SCRIPT_BOUNDS.gifSeconds : SCRIPT_BOUNDS.seconds) * SCRIPT_TICKS_A_SECOND) return refused(SAYS.long)

  const steps: TakeScript['steps'] = []
  let ids = 0
  for (const [number, { seconds, actions }] of sent.entries()) {
    // A time of minus nought is the start: the page is handed a count from 0.
    const tick = Math.max(0, Math.round(seconds * SCRIPT_TICKS_A_SECOND))
    // The pictures of the film are 0 to ticks - 1, and a step after the start is noted a hair after the picture of its tick: it stands from the next one.
    if (tick > 0 && tick >= ticks - 1) return atStep(number, SAYS.past)
    const read = actionsRead(document, number, actions)
    if ('refused' in read) return read
    // Counted step by step, so that the reading ends at the step that passes the bound.
    ids += idsHandedOn(read)
    if (ids > SCRIPT_BOUNDS.ids) return atStep(number, SAYS.ids(ids))
    steps.push({ tick, actions: read })
  }
  return { ticks, steps }
}
