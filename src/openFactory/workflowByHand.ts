import type { NodeItem } from '../model/types'
import { labelSigns } from '../import/labelSigns'
import { readYaml } from '../yaml'
import type { YamlKeys, YamlPrintable, YamlPrintRefused } from '../yaml'
import { wordDrawn } from './draw'
import { BLUEPRINT, END, GATE_SAYS, GATES, NO_STAGE_NAME, STAGE_SAYS, STAGES, UNNAMED } from './fields'
import type { Blueprint, Transition } from './model'
import { own } from './undraw'
import { mapOf, valueOf } from './value'

/**
 * The workflow of a factory that a person drew by hand, as the blueprint of factory.yaml: one start, the stages
 * in the order of the shapes, one end, and what the lines say. A line from the start to a stage, and from a
 * stage to a stage, to itself or to the end, is a way on, in the order of the lines; its words say when it is
 * taken. A line from a stage to the foreman or to a worker says who does the stage. A line from a stage to a
 * gate lays the gate under that stage, in the order of the lines; its words say when the gate opens. Every
 * other line that is handed over is counted and not written. A drawing may be a stranger's: each line is read once and each part
 * of it is asked before it is read; a name becomes a key only through the printer, and nothing is worded here.
 */

/** A shape as the maker holds it: its name is read once. */
export interface HandShape {
  name: string
  node: Pick<NodeItem, 'id' | 'factory'>
}

/** A line as a file may hold it: an end or the words may be missing. */
export interface HandLine {
  source?: { nodeId?: unknown } | null
  target?: { nodeId?: unknown } | null
  label?: unknown
}

/** The shapes of a workflow and of who works in it, each kind in the order of the drawing, and the lines of the drawing in theirs. */
export interface HandDrawn {
  starts: readonly HandShape[]
  stages: readonly HandShape[]
  gates: readonly HandShape[]
  ends: readonly HandShape[]
  foreman: HandShape | undefined
  workers: readonly HandShape[]
  lines: ReadonlyArray<HandLine | null | undefined>
}

/**
 * Why no workflow is written; `shape` is the name of the shape as the drawing has it. `noStage`: a start, an
 * end or a gate and no stage. `stageNameKept`: a word that the spec keeps for itself. `stageNameNoKey`,
 * `gateNameNoKey`: the printer would not print the name as a key. `wayOnNoWords`: several ways on, of which
 * one bears no words. `nameOfAnotherKind`: a name of a stage or of a gate that begins with a digit or with one
 * of + - . ~ =, or is a word such as yes or null: a reader of another YAML reads such a key as a number, a
 * truth or nothing. `valueNotDrawn`, `whenNotDrawn`: a fact of a stage or of a gate, or the words of a line
 * that is written, hold a mark that a drawing does not show. `gateNoStage`, `gateLinesMany`: no line from a stage leads to the gate, or more than
 * one. `gateTwice`: two gates of one stage bear the name. `tooManyLines`: more lines than a drawing of the
 * folder may have. `wordsNotPrinted`, `whenNotPrinted`: the printer has no form for a fact of the shape, or
 * for the words of a line from it. `notReadBack`: the reader does not read the part of the shape back as it
 * was drawn.
 */
export type WorkflowRefused =
  | { why: 'noStart' | 'noEnd' }
  | { why: 'secondStart' | 'secondEnd' | 'noStage' | 'nameEmpty' | 'nameNotDrawn' | 'stageNameWithSlash' | 'stageNameKept' | 'stageTwice' | 'stageNameNoKey' | 'nameOfAnotherKind'; shape: string }
  | { why: 'stageNoPrompt' | 'startNoWayOn' | 'stageNoWayOn' | 'startToEnd' | 'wayOnNoWords' | 'stageNoWorker' | 'stageWorkersMany' | 'whenNotDrawn' | 'whenNotPrinted' | 'notReadBack'; shape: string }
  | { why: 'gateNoStage' | 'gateLinesMany' | 'gateNoPrompt' | 'gateNoOutputs' | 'gateTwice' | 'gateNameNoKey'; shape: string }
  | { why: 'valueNotDrawn' | 'wordsNotPrinted'; shape: string; fact: string }
  | { why: 'tooManyLines'; lines: number; most: number }

/** What a stage or a gate says and its entry does not, as on a card. */
export type StageNotWritten = { why: 'noPlace' | 'emptyValue'; shape: string; fact: string }

/**
 * What the lines and the two ends say and the files do not. `lines`: the lines that are no way on, lead to no
 * gate and do not say who does a stage. `wordsToWorker`: the lines to a worker that bear words. `endNames`:
 * the start and the end whose name is not the one that a drawing of the folder gives them.
 */
export type LinesNotWritten = { why: 'lines' | 'wordsToWorker'; lines: number } | { why: 'endNames'; shapes: number }

/** One way on as it was drawn: the name of the stage that it leads to, or the word of the end. */
type Way = Pick<Transition, 'to' | 'when'>

/** The workflow as it was drawn, to hold what the reader reads back against. */
export interface WorkflowDrawn {
  /** The name of the start, which answers for what stands above the stages. */
  startName: string
  worker: string
  start: Way[]
  stages: Array<{ name: string; worker: string; to: Way[]; gates: string[] }>
}

export interface WorkflowByHand {
  /** What stands under the key of the blueprint, and what was drawn; absent where the drawing has no workflow or something of it is refused. */
  blueprint?: { keys: YamlKeys; drawn: WorkflowDrawn }
  refused: WorkflowRefused[]
  notWritten: StageNotWritten[]
  left: LinesNotWritten[]
}

/** The keys of the spec that a workflow is written under. */
const WORKER = 'worker'
const START = 'start'
const TO = 'to'
const WAY = { stage: 'stage', when: 'when' } as const
const PROMPT = STAGE_SAYS[0]

/** The refusal of a gate that lacks a fact that the spec asks of it. */
const GATE_LACKS: Record<(typeof GATE_SAYS)[number], 'gateNoPrompt' | 'gateNoOutputs'> = { prompt: 'gateNoPrompt', outputs: 'gateNoOutputs' }

type Role = 'start' | 'stage' | 'gate' | 'end' | 'worker'

/**
 * A name that is no key of a file for every reader: it begins with a digit or with one of + - . ~ =, or it is,
 * in any capitals, one of the words that the printer writes in quotation marks as a value.
 */
const OF_ANOTHER_KIND = /^(?:[0-9+\-.~=]|(?:y|yes|n|no|true|false|on|off|null)$)/i

/** Whether a text holds a mark that a drawing does not show, by the rule of the labels; a line break stays, and so does the length. */
/** Whether a text holds a mark that a drawing does not show. */
export const holdsNotSeen = (text: string): boolean => labelSigns(text) !== text

/** Why the name of a stage is no name of a stage; `taken`: the names of the stages before it. */
function nameRefused(name: string, taken: ReadonlySet<string>): 'nameEmpty' | 'stageNameWithSlash' | 'stageNameKept' | 'nameNotDrawn' | 'nameOfAnotherKind' | 'stageTwice' | undefined {
  if (name.trim() === '') return 'nameEmpty'
  if (name.includes('/')) return 'stageNameWithSlash'
  if (NO_STAGE_NAME.includes(name)) return 'stageNameKept'
  if (wordDrawn(name, 'name') !== name) return 'nameNotDrawn'
  if (OF_ANOTHER_KIND.test(name)) return 'nameOfAnotherKind'
  return taken.has(name) ? 'stageTwice' : undefined
}

/** What a stage or a gate says under the keys of the spec, in the order of its table. A fact with another name and one that says nothing are said as not written; one with a mark that is not seen is refused. */
function saysOf(shape: HandShape, table: readonly string[], refused: WorkflowRefused[], notWritten: StageNotWritten[]): Array<[key: string, says: string]> {
  const facts = shape.node.factory?.facts ?? {}
  for (const fact of Object.keys(facts)) if (!table.includes(fact)) notWritten.push({ why: 'noPlace', shape: shape.name, fact })
  const said: Array<[string, string]> = []
  for (const key of table) {
    const says = own(facts, key)
    if (typeof says !== 'string') continue
    if (says.trim() === '') notWritten.push({ why: 'emptyValue', shape: shape.name, fact: key })
    else {
      if (holdsNotSeen(says)) refused.push({ why: 'valueNotDrawn', shape: shape.name, fact: key })
      said.push([key, says])
    }
  }
  return said
}

/** The ways on of the start or of a stage as the file has them: one with no words as the name alone, else an entry for each; nothing where they are refused. */
function waysWritten(from: HandShape, role: 'start' | 'stage', ways: readonly Way[], refused: WorkflowRefused[]): YamlPrintable | undefined {
  if (ways.length === 0) refused.push({ why: role === 'start' ? 'startNoWayOn' : 'stageNoWayOn', shape: from.name })
  else if (ways.length === 1 && ways[0].when === undefined) return ways[0].to
  else if (ways.some((way) => way.when === undefined)) refused.push({ why: 'wayOnNoWords', shape: from.name })
  else return { items: ways.map(({ to, when = '' }) => ({ entries: [[WAY.stage, to] as const, [WAY.when, when] as const] })) }
  return undefined
}

/** A line from a stage to a gate: the stage that waits there, and when the gate opens where the line says so. */
interface Waits {
  stage: HandShape
  when?: string
}

/** The entry of a gate: when it opens and what it says. A gate that is not led to by one line of a stage, has no name that is drawn again or lacks a fact is refused. */
function gateWritten(gate: HandShape, waits: readonly Waits[], refused: WorkflowRefused[], notWritten: StageNotWritten[]): YamlKeys {
  if (waits.length !== 1) refused.push({ why: waits.length === 0 ? 'gateNoStage' : 'gateLinesMany', shape: gate.name })
  if (gate.name.trim() === '') refused.push({ why: 'nameEmpty', shape: gate.name })
  else if (wordDrawn(gate.name, 'name') !== gate.name) refused.push({ why: 'nameNotDrawn', shape: gate.name })
  else if (OF_ANOTHER_KIND.test(gate.name)) refused.push({ why: 'nameOfAnotherKind', shape: gate.name })
  const said = saysOf(gate, GATE_SAYS, refused, notWritten)
  for (const key of GATE_SAYS) if (!said.some(([has]) => has === key)) refused.push({ why: GATE_LACKS[key], shape: gate.name })
  const when = waits.at(0)?.when
  return { entries: [...(when === undefined ? [] : [[WAY.when, when] as const]), ...said] }
}

/**
 * The workflow of a drawing: the keys of its blueprint, or each thing that is refused, with what is said and
 * not written. `most`: the lines that a drawing of the written folder may have: each way on, each line to a
 * gate, one line for each stage, and the `already` lines that other files of the folder say. It never throws,
 * walks the lines once and asks no name of a shape again.
 */
export function workflowByHand({ starts, stages, gates, ends, foreman, workers, lines }: HandDrawn, most: number, already = 0): WorkflowByHand {
  const refused: WorkflowRefused[] = []
  const notWritten: StageNotWritten[] = []
  const count = { lines: 0, wordsToWorker: 0, drawnAgain: stages.length + already }
  if (starts.length + stages.length + gates.length + ends.length === 0) {
    if (count.drawnAgain > most) refused.push({ why: 'tooManyLines', lines: count.drawnAgain, most })
    return { refused, notWritten, left: lines.length === 0 ? [] : [{ why: 'lines', lines: lines.length }] }
  }

  const [start, ...moreStarts] = starts
  const [end, ...moreEnds] = ends
  const lone = start ?? end ?? gates.at(0)
  if (stages.length === 0 && lone !== undefined) refused.push({ why: 'noStage', shape: lone.name })
  if (stages.length > 0 && start === undefined) refused.push({ why: 'noStart' })
  if (stages.length > 0 && end === undefined) refused.push({ why: 'noEnd' })
  for (const second of moreStarts) refused.push({ why: 'secondStart', shape: second.name })
  for (const second of moreEnds) refused.push({ why: 'secondEnd', shape: second.name })

  const taken = new Set<string>()
  const at = new Map<unknown, { role: Role; shape: HandShape }>()
  for (const stage of stages) {
    const why = nameRefused(stage.name, taken)
    if (why !== undefined) refused.push({ why, shape: stage.name })
    taken.add(stage.name)
    at.set(stage.node.id, { role: 'stage', shape: stage })
  }
  for (const gate of gates) at.set(gate.node.id, { role: 'gate', shape: gate })
  if (start !== undefined) at.set(start.node.id, { role: 'start', shape: start })
  if (end !== undefined) at.set(end.node.id, { role: 'end', shape: end })
  for (const worker of foreman === undefined ? workers : [foreman, ...workers]) at.set(worker.node.id, { role: 'worker', shape: worker })

  const waysOf = new Map<HandShape, Way[]>()
  const doneBy = new Map<HandShape, string[]>()
  const gatesOf = new Map<HandShape, HandShape[]>()
  const waitsAt = new Map<HandShape, Waits[]>()
  /** Lays one more thing at a shape, in the order of the lines. */
  const add = <One>(into: Map<HandShape, One[]>, shape: HandShape, one: One): void => {
    const held = into.get(shape)
    if (held === undefined) into.set(shape, [one])
    else held.push(one)
  }
  for (const line of lines) {
    const from = at.get(line?.source?.nodeId)
    const to = at.get(line?.target?.nodeId)
    const label: unknown = line?.label
    const words = typeof label === 'string' && label.trim() !== '' ? label : undefined
    /** The words of a line that is written are asked as a fact is. */
    const written = (): void => {
      count.drawnAgain += 1
      if (words !== undefined && from !== undefined && holdsNotSeen(words)) refused.push({ why: 'whenNotDrawn', shape: from.shape.name })
    }
    if (from === undefined || to === undefined) count.lines += 1
    else if (from.role === 'stage' && to.role === 'worker') {
      add(doneBy, from.shape, to.shape.name)
      count.wordsToWorker += words === undefined ? 0 : 1
    } else if (from.role === 'stage' && to.role === 'gate') {
      add(gatesOf, from.shape, to.shape)
      add(waitsAt, to.shape, { stage: from.shape, ...(words === undefined ? {} : { when: words }) })
      written()
    } else if (from.role === 'start' && to.role === 'end') refused.push({ why: 'startToEnd', shape: from.shape.name })
    else if ((from.role === 'start' && to.role === 'stage') || (from.role === 'stage' && (to.role === 'stage' || to.role === 'end'))) {
      add(waysOf, from.shape, { to: to.role === 'end' ? END : to.shape.name, ...(words === undefined ? {} : { when: words }) })
      written()
    } else count.lines += 1
  }
  if (count.drawnAgain > most) refused.push({ why: 'tooManyLines', lines: count.drawnAgain, most })

  const gateEntry = new Map(gates.map((gate) => [gate, gateWritten(gate, waitsAt.get(gate) ?? [], refused, notWritten)]))
  const startTo = start === undefined || stages.length === 0 ? undefined : waysWritten(start, 'start', waysOf.get(start) ?? [], refused)
  const drawn: WorkflowDrawn['stages'] = []
  const entries: Array<[string, YamlKeys]> = []
  for (const stage of stages) {
    const said = saysOf(stage, STAGE_SAYS, refused, notWritten)
    if (!said.some(([key]) => key === PROMPT)) refused.push({ why: 'stageNoPrompt', shape: stage.name })
    const to = waysWritten(stage, 'stage', waysOf.get(stage) ?? [], refused)
    const waiting = gatesOf.get(stage) ?? []
    const names = new Set<string>()
    for (const gate of waiting) {
      // Two lines to one gate are refused as that; here two gates bear one name.
      if (names.has(gate.name) && waitsAt.get(gate)?.length === 1) refused.push({ why: 'gateTwice', shape: gate.name })
      names.add(gate.name)
    }
    const [worker, ...others] = doneBy.get(stage) ?? []
    if (worker === undefined) refused.push({ why: 'stageNoWorker', shape: stage.name })
    else if (others.length > 0) refused.push({ why: 'stageWorkersMany', shape: stage.name })
    else if (to !== undefined) {
      const under = waiting.flatMap((gate): Array<readonly [string, YamlKeys]> => {
        const entry = gateEntry.get(gate)
        return entry === undefined ? [] : [[gate.name, entry]]
      })
      entries.push([stage.name, { entries: [[WORKER, worker], ...said, [TO, to], ...(under.length === 0 ? [] : [[GATES, { entries: under }] as const])] }])
      drawn.push({ name: stage.name, worker, to: waysOf.get(stage) ?? [], gates: waiting.map((gate) => gate.name) })
    }
  }

  const left: LinesNotWritten[] = []
  if (count.lines > 0) left.push({ why: 'lines', lines: count.lines })
  if (count.wordsToWorker > 0) left.push({ why: 'wordsToWorker', lines: count.wordsToWorker })
  const renamed = (start !== undefined && start.name !== UNNAMED.start ? 1 : 0) + (end !== undefined && end.name !== UNNAMED.end ? 1 : 0)
  if (renamed > 0) left.push({ why: 'endNames', shapes: renamed })

  if (refused.length > 0 || start === undefined || startTo === undefined || foreman === undefined) return { refused, notWritten, left }
  const keys: YamlKeys = { entries: [[WORKER, foreman.name], [START, { entries: [[TO, startTo]] }], [STAGES, { entries }]] }
  return { blueprint: { keys, drawn: { startName: start.name, worker: foreman.name, start: waysOf.get(start) ?? [], stages: drawn } }, refused, notWritten, left }
}

const sameWays = (drawn: readonly Way[], read: readonly Transition[]): boolean => drawn.length === read.length && drawn.every((way, nth) => way.to === read[nth].to && way.when === read[nth].when)

/** The name of the first shape whose part of the workflow the reader does not read back as it was drawn: the start for what stands above the stages; nothing where all of it reads back. */
export function notReadBack(drawn: WorkflowDrawn, read: Blueprint | undefined): string | undefined {
  if (read === undefined || read.worker !== drawn.worker || !sameWays(drawn.start, read.start)) return drawn.startName
  for (const [nth, stage] of drawn.stages.entries()) {
    const back = read.stages.at(nth)
    if (back === undefined || back.name !== stage.name || back.worker !== stage.worker || !sameWays(stage.to, back.to) || back.inside !== undefined) return stage.name
    if (back.gates.length !== stage.gates.length || back.gates.some((gate, at) => gate.name !== stage.gates[at])) return stage.name
  }
  return read.stages.length === drawn.stages.length ? undefined : drawn.startName
}

/**
 * What the printer refuses under the key of the blueprint, as the thing of the drawing that it is: the name of
 * a stage or of a gate that is no key, a fact of one of them, or the words of a line from a shape. Nothing
 * where the keys `at` lead to none of these.
 */
export function printRefused(refused: YamlPrintRefused, at: readonly string[], startName: string): WorkflowRefused | undefined {
  const [top, under, stage, within, gate, ofGate] = at
  if (top !== BLUEPRINT) return undefined
  if (under === START) return refused === 'text' ? { why: 'whenNotPrinted', shape: startName } : undefined
  if (under !== STAGES || stage === undefined) return undefined
  if (within === undefined) return refused === 'key' ? { why: 'stageNameNoKey', shape: stage } : refused === 'keyTwice' ? { why: 'stageTwice', shape: stage } : undefined
  if (within === GATES && gate !== undefined && ofGate === undefined) return refused === 'key' ? { why: 'gateNameNoKey', shape: gate } : refused === 'keyTwice' ? { why: 'gateTwice', shape: gate } : undefined
  if (refused !== 'text') return undefined
  if (within === TO || ofGate === WAY.when) return { why: 'whenNotPrinted', shape: stage }
  return within === GATES && gate !== undefined && ofGate !== undefined ? { why: 'wordsNotPrinted', shape: gate, fact: ofGate } : { why: 'wordsNotPrinted', shape: stage, fact: within }
}

/**
 * The shape that each line of a printed factory.yaml is written of: a stage by its name from its key on, a
 * gate from its key on (the gates stand last in a stage), the start for its ways on; nothing for a line above
 * them. The file is read once, when a line is first asked.
 */
export function shapeAtLine(text: string, startName: string): (line: number) => string | undefined {
  let begins: Array<{ line: number; shape: string }> | undefined
  return (line) => {
    if (begins === undefined) {
      const read = readYaml(text)
      const blueprint = 'refused' in read ? undefined : mapOf(valueOf(mapOf(read.value ?? undefined), BLUEPRINT))
      const start = blueprint?.entries.find((entry) => entry.key === START)
      begins = start === undefined ? [] : [{ line: start.line, shape: startName }]
      for (const stage of mapOf(valueOf(blueprint, STAGES))?.entries ?? []) {
        begins.push({ line: stage.line, shape: stage.key })
        for (const gate of mapOf(valueOf(mapOf(stage.value), GATES))?.entries ?? []) begins.push({ line: gate.line, shape: gate.key })
      }
    }
    return begins.findLast((one) => one.line <= line)?.shape
  }
}
