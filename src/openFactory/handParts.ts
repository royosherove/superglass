import { wordDrawn } from './draw'
import type { Drawn } from './fields'
import { isNumberUpTo, readLabels, readTriggers } from './handKinds'
import { holdsNotSeen } from './workflowByHand'
import type { HandLine, HandShape } from './workflowByHand'

/**
 * The parts of a factory drawn by hand that are one file of plain values each: a runner, a webhook and a
 * skill, with the lines that lead to a runner and to a skill, and the lines that say what an automation
 * starts and what a scorer and a benchmark judge. What the spec asks of them and its check does
 * not say is asked here, before a file is made: the form of a number and of a truth, what goes with the
 * system of a runner, and what goes with the way a webhook is signed. A drawing may be a stranger's: each line
 * is read once, a shape is found by its id in a map, and nothing is worded here.
 */

/**
 * Why a part is not written; `shape` is the name of the shape as the drawing has it. `runnerLinesMany`: more
 * than one line leads from the shape to a runner. `skillWorkersMany`: more than one line leads from a worker
 * to the skill. `notWholeNumber`, `notTrueOrFalse`, `notNumberToOne`, `notNumberToHundred`, `triggersNotRead`,
 * `labelsNotRead`: the fact does not stand in the form that the spec asks, or in the form in which it is read
 * into a list.
 * `linuxNoImage`: a runner of Linux names no image. `factOfOtherSystem`: the fact goes with another system
 * than the one that the runner says. `signatureNoScheme`, `schemeNoSignature`: a webhook that is signed names
 * no scheme, or one that is not signed names one. `skillNoDescription`: nothing says when the skill is used.
 */
export type PartRefused =
  | { why: 'runnerLinesMany' | 'skillWorkersMany' | 'linuxNoImage' | 'signatureNoScheme' | 'schemeNoSignature' | 'skillNoDescription'; shape: string }
  | { why: 'notWholeNumber' | 'notTrueOrFalse' | 'notNumberToOne' | 'notNumberToHundred' | 'triggersNotRead' | 'labelsNotRead' | 'factOfOtherSystem'; shape: string; fact: string }

/**
 * The form in which a fact stands in its file: a word of one line, a whole number, a truth, a text of several
 * lines, a number that may hold a point, from 0 to 1 or from 0 to 100, or a word of one line that is read
 * into the list of the triggers or of the labels.
 */
export type FactForm = 'word' | 'wholeNumber' | 'truth' | 'text' | 'toOne' | 'toHundred' | 'triggers' | 'labels'

/** The facts that are no word of one line, by the kind of their shape: the spec asks a number or a truth of them, or they are the text of a file. */
const FORMS: Partial<Record<Drawn, Readonly<Record<string, FactForm>>>> = {
  runner: { vcpus: 'wholeNumber', memoryGb: 'wholeNumber', computerUse: 'truth' },
  webhook: { enabled: 'truth' },
  skill: { prompt: 'text' },
  automation: { enabled: 'truth', triggers: 'triggers', prompt: 'text' },
  scorer: { passingScore: 'toOne', samplingRate: 'toHundred', labels: 'labels', rubric: 'text' },
}

export function formOf(kind: Drawn, fact: string): FactForm {
  const forms = FORMS[kind]
  return forms !== undefined && Object.hasOwn(forms, fact) ? forms[fact] : 'word'
}

/** A whole number of 1 or more as a file bears it: digits alone, no leading nought, nine at the most. */
const WHOLE_NUMBER = /^[1-9][0-9]{0,8}$/
const TRUTHS: readonly string[] = ['true', 'false']
/** The forms that stand bare in a file. */
const BARE_FORMS: readonly FactForm[] = ['wholeNumber', 'truth', 'toOne', 'toHundred']

/** Whether a fact stands bare in its file, without quotation marks. */
export const standsBare = (form: FactForm): boolean => BARE_FORMS.includes(form)

const wordRefused = (says: string): 'valueNotDrawn' | undefined => (wordDrawn(says, 'fact') === says ? undefined : 'valueNotDrawn')

/** Why a fact does not stand in its form: a word and a text that a drawing would not show again, a number and a truth that are none, a word that is not read into its list. */
export function formRefused(form: FactForm, says: string): 'valueNotDrawn' | 'notWholeNumber' | 'notTrueOrFalse' | 'notNumberToOne' | 'notNumberToHundred' | 'triggersNotRead' | 'labelsNotRead' | undefined {
  switch (form) {
    case 'word':
      return wordRefused(says)
    case 'triggers':
      return wordRefused(says) ?? (readTriggers(says) === undefined ? 'triggersNotRead' : undefined)
    case 'labels':
      return wordRefused(says) ?? (readLabels(says) === undefined ? 'labelsNotRead' : undefined)
    case 'text':
      return holdsNotSeen(says) ? 'valueNotDrawn' : undefined
    case 'wholeNumber':
      return WHOLE_NUMBER.test(says) ? undefined : 'notWholeNumber'
    case 'truth':
      return TRUTHS.includes(says) ? undefined : 'notTrueOrFalse'
    case 'toOne':
      return isNumberUpTo(says, 1) ? undefined : 'notNumberToOne'
    case 'toHundred':
      return isNumberUpTo(says, 100) ? undefined : 'notNumberToHundred'
  }
}

/** The facts of a runner that go with one system alone. */
const OF_LINUX = ['dockerImage', 'registryCredentialSecretName'] as const
const OF_MAC = ['mac.version'] as const
/** The facts that a runner of a system must not say; a runner that says no system is one of Linux. */
const NOT_WITH: Readonly<Record<string, readonly string[]>> = { linux: OF_MAC, macos: OF_LINUX, windows: [...OF_LINUX, ...OF_MAC] }

/** What the spec asks of a runner by its system. `says`: what the shape says under a fact, where it says something. */
export function runnerRefused(shape: string, says: (fact: string) => string | undefined): PartRefused[] {
  const system = says('os') ?? 'linux'
  const refused: PartRefused[] = (Object.hasOwn(NOT_WITH, system) ? NOT_WITH[system] : []).flatMap((fact) => (says(fact) === undefined ? [] : [{ why: 'factOfOtherSystem', shape, fact }]))
  // A runner that says the other fact of Linux alone lacks a key that the check of the spec asks by itself.
  if (system === 'linux' && OF_LINUX.every((fact) => says(fact) === undefined)) refused.push({ why: 'linuxNoImage', shape })
  return refused
}

/** What the spec asks of a webhook by the way it is signed. */
export function webhookRefused(shape: string, says: (fact: string) => string | undefined): PartRefused[] {
  const signed = says('authMode') === 'signature'
  const scheme = says('signatureScheme') !== undefined
  return signed === scheme ? [] : [{ why: signed ? 'signatureNoScheme' : 'schemeNoSignature', shape }]
}

/** The shapes that lines to a part leave and reach, each kind in the order of the drawing. */
export interface PartsDrawn {
  /** The card, where the drawing has one. */
  card: HandShape | undefined
  /** The foreman and the workers. */
  workers: readonly HandShape[]
  runners: readonly HandShape[]
  skills: readonly HandShape[]
  lines: ReadonlyArray<HandLine | null | undefined>
  /** The automations, the scorers and the benchmarks, with the stages and the starts that their lines may reach; none where a caller asks of the parts alone. */
  automations?: readonly HandShape[]
  scorers?: readonly HandShape[]
  benchmarks?: readonly HandShape[]
  stages?: readonly HandShape[]
  starts?: readonly HandShape[]
}

/** What a line from an automation, a scorer or a benchmark leads to. */
export interface PartEnd {
  role: 'worker' | 'stage' | 'start'
  shape: HandShape
}

/** What the lines to the parts say. */
export interface PartLines {
  /** The name of the runner that the one line from the card, from a worker or from an automation leads to, by that shape. */
  runnerOf: ReadonlyMap<HandShape, string>
  /** The worker whose line leads to a skill, by that skill. */
  workerOf: ReadonlyMap<HandShape, HandShape>
  /** The lines that say nothing of a part, in their order: each as it was read, so that a line of the drawing is read once. */
  rest: HandLine[]
  /** The lines that say a part: each is drawn again. */
  written: number
  /** What the lines from an automation, a scorer or a benchmark lead to, by that shape, in the order of the lines. */
  reached: ReadonlyMap<HandShape, PartEnd[]>
  /** Those of the lines to a runner or to a skill that bear words, which no file holds. */
  withWords: number
  /** Those of the lines from an automation, a scorer or a benchmark to what it starts or judges that bear words. */
  wordsFrom: number
  refused: PartRefused[]
}

type Role = 'card' | 'runner' | 'skill' | 'automation' | 'scorer' | 'benchmark' | PartEnd['role']

/** The shapes whose line to a runner says where they run. */
const RUNS_ON: readonly Role[] = ['card', 'worker', 'automation']
/** What a line from an automation starts, and what a line from a scorer or from a benchmark judges. */
const REACHES: Partial<Record<Role, ReadonlyArray<PartEnd['role']>>> = { automation: ['worker', 'stage', 'start'], scorer: ['worker', 'stage'], benchmark: ['worker', 'stage'] }
const reachedBy = (from: Role, to: Role): to is PartEnd['role'] => (REACHES[from] ?? []).some((role) => role === to)

/**
 * The lines from the card, the foreman, a worker or an automation to a runner, from the foreman or a worker
 * to a skill, from an automation to what it starts, and from a scorer or a benchmark to what it judges. A
 * line that runs the other way, and every other line, is handed on as it came. It never throws and reads each
 * line once.
 */
export function partLines({ card, workers, runners, skills, lines, automations = [], scorers = [], benchmarks = [], stages = [], starts = [] }: PartsDrawn): PartLines {
  const at = new Map<unknown, { role: Role; shape: HandShape }>()
  const stand = (role: Role, shapes: readonly HandShape[]): void => {
    for (const shape of shapes) at.set(shape.node.id, { role, shape })
  }
  if (card !== undefined) stand('card', [card])
  stand('worker', workers)
  stand('runner', runners)
  stand('skill', skills)
  stand('automation', automations)
  stand('scorer', scorers)
  stand('benchmark', benchmarks)
  stand('stage', stages)
  stand('start', starts)

  const runnerOf = new Map<HandShape, string>()
  const workerOf = new Map<HandShape, HandShape>()
  const many = new Set<HandShape>()
  const reached = new Map<HandShape, PartEnd[]>()
  const said: Omit<PartLines, 'refused'> = { runnerOf, workerOf, reached, rest: [], written: 0, withWords: 0, wordsFrom: 0 }
  for (const line of lines) {
    const source: unknown = line?.source?.nodeId
    const target: unknown = line?.target?.nodeId
    const label: unknown = line?.label
    const from = at.get(source)
    const to = at.get(target)
    const toRunner = from !== undefined && RUNS_ON.includes(from.role) && to?.role === 'runner'
    const toSkill = from?.role === 'worker' && to?.role === 'skill'
    const end: PartEnd | undefined = from !== undefined && to !== undefined && reachedBy(from.role, to.role) ? { role: to.role, shape: to.shape } : undefined
    if (from === undefined || to === undefined || !(toRunner || toSkill || end !== undefined)) {
      said.rest.push({ source: { nodeId: source }, target: { nodeId: target }, label })
      continue
    }
    said.written += 1
    const words = typeof label === 'string' && label.trim() !== '' ? 1 : 0
    if (end !== undefined) {
      said.wordsFrom += words
      const held = reached.get(from.shape)
      if (held === undefined) reached.set(from.shape, [end])
      else held.push(end)
      continue
    }
    said.withWords += words
    if (toRunner) {
      if (runnerOf.has(from.shape)) many.add(from.shape)
      else runnerOf.set(from.shape, to.shape.name)
    } else if (workerOf.has(to.shape)) many.add(to.shape)
    else workerOf.set(to.shape, from.shape)
  }
  const leave = [...(card === undefined ? [] : [card]), ...workers, ...automations]
  const refused: PartRefused[] = [...leave.filter((shape) => many.has(shape)).map((shape): PartRefused => ({ why: 'runnerLinesMany', shape: shape.name })), ...skills.filter((shape) => many.has(shape)).map((shape): PartRefused => ({ why: 'skillWorkersMany', shape: shape.name }))]
  return { ...said, refused }
}
