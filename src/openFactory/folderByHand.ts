import type { ArchDocument, NodeItem } from '../model/types'
import { printYaml } from '../yaml'
import type { YamlBare, YamlItem, YamlKeys, YamlPrinted } from '../yaml'
import { acrossFiles } from './acrossFiles'
import type { AcrossFinding } from './acrossFiles'
import { wordDrawn } from './draw'
import { AUTOMATION_SAYS, BLUEPRINT, factOf, FIELDS, LEADS_TO, SCORER_SAYS, SKILL_SAYS } from './fields'
import type { Drawn, Fact } from './fields'
import { automationSays, benchmarkSays, scorerSays } from './handKinds'
import type { KindRefused, KindRules } from './handKinds'
import { formOf, formRefused, partLines, runnerRefused, standsBare, webhookRefused } from './handParts'
import type { FactForm, PartLines, PartRefused } from './handParts'
import { isKeptPath } from './keptPath'
import { FACTORY_DRAWING_LIMITS, FACTORY_FOLDER_LIMITS } from './limits'
import type { FactoryFolderLimits } from './limits'
import { isForeman } from './model'
import type { FileRefused, OpenedFile } from './model'
import { readFactory } from './read'
import { specChecked } from './schema'
import type { SpecFinding } from './schema/files'
import { looksSecret } from './secrets'
import { FACTORY_FILE } from './tree'
import { KIND_OF, noFieldFor, own } from './undraw'
import type { NotWritten } from './undraw'
import { filesForADisk } from './write'
import type { Unwritable } from './write'
import { notReadBack, printRefused, shapeAtLine, workflowByHand } from './workflowByHand'
import type { HandShape, LinesNotWritten, WorkflowRefused } from './workflowByHand'

/**
 * From a factory that a person drew by hand with the shapes of the pack to the files of a factory folder:
 * factory.yaml of the one card, with the workflow that the start, the stages, their gates, the end and the
 * lines say (workflowByHand.ts), a worker.md of the one foreman and of each worker, one file of each runner,
 * webhook and skill, with the lines that lead to a runner and to a skill (handParts.ts), and one file of each
 * automation, scorer and benchmark, with the lines that say what it starts or judges (handKinds.ts). A drawing may
 * be a stranger's, so a name is asked as the name of a folder or of a file before a path is made of it, only a
 * key of the table of facts and the name of a stage or of a gate that the printer prints as a key is ever a
 * key of a file, and the made files are handed to the reader and its checks before they are given. What is not made is refused
 * as data, every thing counted and the first kept; nothing is worded here.
 *
 * It asks the check of the spec, which loads the copied schemas, so the folder's index does not hand it on: a
 * command imports this file itself, as it does the check.
 */

/**
 * Why no file is given, in the order in which the kinds are kept; inside a kind, in the order of the shapes of
 * the drawing. `shape` is the name of the shape as the drawing has it. `holdsNoFactory`: the drawing has no
 * shape of the pack. `tooManyShapes`: more of them than a folder has files; no name was read. `nameOnNoDisk`:
 * `disk` is what the rule of the folder's writer says of the path. `valueNotDrawn`: a drawing would not show
 * the value, or the name on the card, again as it is. `tooLarge`: the file of the shape is past its bound;
 * `workflowTooLarge`: the file of the card is, while it holds a workflow. `unread`, `spec`, `across`: what the
 * reader and its two checks say of the made files; where they say it of a line of a stage, `shape` is that
 * stage. The kinds of a workflow are said where they are made.
 */
export type HandRefused =
  | WorkflowRefused
  | PartRefused
  | KindRefused
  | { why: 'holdsNoFactory' | 'noCard' | 'noForeman' | 'folderTooLarge' }
  | { why: 'tooManyShapes'; shapes: number }
  | { why: 'secondCard' | 'secondForeman' | 'noModelNoHarness' | 'modelAndHarness' | 'notOfThePack' | 'diagramInside' | 'nameEmpty' | 'nameWithSlash' | 'nameNotDrawn' | 'nameNotKept' | 'tooLarge' | 'workflowTooLarge'; shape: string }
  | { why: 'workerSaysForeman' | 'foremanSaysOther' | 'harnessInPart' | 'otherVersion' | 'valueNotDrawn'; shape: string; fact: string }
  | { why: 'nameOnNoDisk'; shape: string; disk: Unwritable['why'] }
  | { why: 'looksSecret'; shape: string; looks: string }
  | { why: 'unread'; shape: string; refused: FileRefused }
  | { why: 'spec'; shape: string; finding: SpecFinding }
  | { why: 'across'; shape: string; finding: AcrossFinding }

/** The kinds of what is refused, in the order in which they are kept. */
const KEPT_IN_ORDER: Record<HandRefused['why'], null> = {
  holdsNoFactory: null,
  tooManyShapes: null,
  noCard: null,
  secondCard: null,
  noForeman: null,
  secondForeman: null,
  workerSaysForeman: null,
  foremanSaysOther: null,
  noModelNoHarness: null,
  modelAndHarness: null,
  harnessInPart: null,
  otherVersion: null,
  runnerLinesMany: null,
  notWholeNumber: null,
  notTrueOrFalse: null,
  notNumberToOne: null,
  notNumberToHundred: null,
  linuxNoImage: null,
  factOfOtherSystem: null,
  signatureNoScheme: null,
  schemeNoSignature: null,
  skillNoDescription: null,
  skillWorkersMany: null,
  factNotSaid: null,
  triggersNotRead: null,
  labelsNotRead: null,
  labelsOneSide: null,
  startsNothing: null,
  startsMany: null,
  notWithStage: null,
  judgesNothing: null,
  judgesMixed: null,
  judgesTwice: null,
  benchmarkLinesMany: null,
  noStart: null,
  noEnd: null,
  secondStart: null,
  secondEnd: null,
  noStage: null,
  notOfThePack: null,
  diagramInside: null,
  nameEmpty: null,
  nameWithSlash: null,
  nameNotDrawn: null,
  nameNotKept: null,
  nameOnNoDisk: null,
  stageNameWithSlash: null,
  stageNameKept: null,
  nameOfAnotherKind: null,
  stageTwice: null,
  stageNameNoKey: null,
  stageNoPrompt: null,
  startNoWayOn: null,
  stageNoWayOn: null,
  startToEnd: null,
  wayOnNoWords: null,
  stageNoWorker: null,
  stageWorkersMany: null,
  gateNoStage: null,
  gateLinesMany: null,
  gateNoPrompt: null,
  gateNoOutputs: null,
  gateTwice: null,
  gateNameNoKey: null,
  tooManyLines: null,
  valueNotDrawn: null,
  whenNotDrawn: null,
  wordsNotPrinted: null,
  whenNotPrinted: null,
  looksSecret: null,
  tooLarge: null,
  workflowTooLarge: null,
  folderTooLarge: null,
  unread: null,
  spec: null,
  across: null,
  notReadBack: null,
}

/** How many of the things that are refused are kept. */
const KEPT_MOST = 20

type NoField = Extract<NotWritten, { why: 'noField' }>

/**
 * What the drawing says and the files do not, which stops nothing. `noPlace`: no key of the spec holds such a
 * fact of such a shape. `emptyValue`: the fact says nothing. `noField`: the states that shapes say.
 * `wordsToPart`: the lines to a runner or to a skill that bear words. `wordsFromPart`: the lines from an
 * automation, a scorer or a benchmark to what it starts or judges that bear words. `noRepository`: the files
 * name no repository. What the other lines say and the files do not is said where the workflow is made.
 */
export type HandNotWritten = Extract<NotWritten, { why: 'noPlace' }> | NoField | { why: 'emptyValue'; shape: string; fact: string } | LinesNotWritten | { why: 'wordsToPart' | 'wordsFromPart'; lines: number } | { why: 'noRepository' }

/** The files of the folder with what is said and not written; or what is refused, all counted and the first kept. */
export type FolderByHand = { files: OpenedFile[]; notWritten: HandNotWritten[] } | { refused: { found: number; kept: HandRefused[] } }

/** What is refused, gathered kind by kind. */
class Refused {
  private readonly byKind = new Map<HandRefused['why'], HandRefused[]>()
  private uncounted = 0

  add(one: HandRefused): void {
    const held = this.byKind.get(one.why)
    if (held === undefined) this.byKind.set(one.why, [one])
    else held.push(one)
  }

  /** Counts the things that a check found and did not keep. */
  count(more: number): void {
    this.uncounted += more
  }

  get any(): boolean {
    return this.byKind.size > 0
  }

  answer(): Extract<FolderByHand, { refused: unknown }> {
    const all = (Object.keys(KEPT_IN_ORDER) as Array<HandRefused['why']>).flatMap((why) => this.byKind.get(why) ?? [])
    return { refused: { found: all.length + this.uncounted, kept: all.slice(0, KEPT_MOST) } }
  }
}

/** The kinds of shape that make a file. */
const WRITTEN = { configuration: null, foreman: null, worker: null, runner: null, webhook: null, skill: null, automation: null, scorer: null, benchmark: null } as const
type Written = keyof typeof WRITTEN
const isWritten = (kind: Drawn): kind is Written => Object.hasOwn(WRITTEN, kind)

/** The kinds of shape that make no file: together with their lines they are the workflow in the file of the card. */
type InWorkflow = Exclude<Drawn, Written>

/** A fact of a written kind, with the form in which it stands in the file. */
interface Place extends Fact {
  form: FactForm
}

/** The facts of this road alone, by the kind of the shape that a person gives them: no folder that is read draws them. */
const SAYS_MORE: Partial<Record<Written, readonly string[]>> = { skill: SKILL_SAYS, automation: AUTOMATION_SAYS, scorer: SCORER_SAYS }

/** The facts that a person gives a shape of a written kind: those that a folder draws on it, then those of this road. */
const placesOf = (kind: Written): Place[] => [...FIELDS[kind].facts, ...(SAYS_MORE[kind] ?? [])].map(factOf).map((fact) => ({ ...fact, form: formOf(kind, fact.name) }))

const PLACES: Record<Written, readonly Place[]> = {
  configuration: placesOf('configuration'),
  foreman: placesOf('foreman'),
  worker: placesOf('worker'),
  runner: placesOf('runner'),
  webhook: placesOf('webhook'),
  skill: placesOf('skill'),
  automation: placesOf('automation'),
  scorer: placesOf('scorer'),
  benchmark: placesOf('benchmark'),
}

/** The keys of the spec that the maker itself writes or judges by. */
const VERSION = 'schemaVersion'
const SPEC_VERSION = '0.1'
const NAME = 'name'
const REPOSITORIES = 'repositories'
const WORKER_DEFAULTS = 'workerDefaults'
const MODEL = 'model'
const HARNESS = 'harness'
/** What the harness of the card must say. */
const HARNESS_NEEDS = ['type', 'model'] as const
const ROLE = 'workerRole'
const FOREMAN = 'foreman'
const FENCE = '---'
const [DESCRIPTION, PROMPT] = SKILL_SAYS

const saysForeman = (role: string): boolean => isForeman({ name: '', file: '', settings: null, body: '', role })

interface Shape {
  /** Its name as the drawing has it: read once. */
  name: string
  node: NodeItem
  kind: Drawn | undefined
}

/** A fact of a shape that has a key at its kind and says something. */
interface Said extends Fact {
  says: string
  /** It stands in the file without quotation marks. */
  bare: boolean
}

/** Keys with their values as they are gathered for the printer. */
interface Keys {
  entries: Array<[key: string, value: string | YamlBare | Keys | { items: YamlItem[] } | { items: string[] }]>
}

/** A file before it is printed: its path, the shape that it is the file of, and what it says. */
interface Draft {
  path: string
  shape: string
  keys: Keys
  /** Its settings stand between two lines of three dashes. */
  fenced: boolean
  /** The workflow that the file holds after its keys, under the key of the blueprint. */
  workflow?: YamlKeys
  /** The text that the file holds after its settings. */
  text?: string
}

/**
 * What a shape says under the keys of its kind, in the order of the table. A fact with another name and a
 * fact that says nothing are said as not written; a value that does not stand in the form of its fact is
 * refused.
 */
function factsSaid(kind: Written, shape: Shape, refused: Refused, notWritten: HandNotWritten[]): Said[] {
  const facts = shape.node.factory?.facts ?? {}
  const places = PLACES[kind]
  for (const fact of Object.keys(facts)) if (!places.some((place) => place.name === fact)) notWritten.push({ why: 'noPlace', shape: shape.name, fact })
  const said: Said[] = []
  for (const { name, keys, form } of places) {
    const says = own(facts, name)
    if (typeof says !== 'string') continue
    if (says.trim() === '') notWritten.push({ why: 'emptyValue', shape: shape.name, fact: name })
    else {
      const why = formRefused(form, says)
      if (why !== undefined) refused.add({ why, shape: shape.name, fact: name })
      said.push({ name, keys, says, bare: standsBare(form) })
    }
  }
  return said
}

/** What a shape says under a fact, where it says something. */
const saysBy =
  (said: readonly Said[]) =>
  (fact: string): string | undefined =>
    said.find((one) => one.name === fact)?.says

/** What a shape says of what does its work, under the keys `under` of its file: a model, and which parts of a harness. */
function worksWith(said: readonly Said[], under: readonly string[]): { model: boolean; harness: string[] } {
  const rest = said.flatMap(({ keys }) => (under.every((key, nth) => keys[nth] === key) ? [keys.slice(under.length)] : []))
  return { model: rest.some((keys) => keys.length === 1 && keys[0] === MODEL), harness: rest.flatMap((keys) => (keys.length === 2 && keys[0] === HARNESS ? [keys[1]] : [])) }
}

/** Lays a text or a bare word under its keys, each level made where it is not there yet. */
function lay(top: Keys, keys: readonly string[], text: string | YamlBare): void {
  let level = top
  for (const key of keys.slice(0, -1)) {
    const held = level.entries.find(([name]) => name === key)?.[1]
    if (typeof held === 'object' && 'entries' in held) level = held
    else {
      const under: Keys = { entries: [] }
      level.entries.push([key, under])
      level = under
    }
  }
  level.entries.push([keys[keys.length - 1], text])
}

/** Lays the facts of a shape under their keys, a number and a truth bare. */
function layFacts(keys: Keys, said: readonly Said[]): void {
  for (const fact of said) lay(keys, fact.keys, fact.bare ? { bare: fact.says } : fact.says)
}

/** factory.yaml of the card: the version, the name on the card, no repository, the facts of the card under their keys, the runner that its line leads to, and the workflow where the drawing has one. */
function cardFile(card: Shape, runner: string | undefined, workflow: YamlKeys | undefined, refused: Refused, notWritten: HandNotWritten[]): Draft {
  const said = factsSaid('configuration', card, refused, notWritten)
  const { model, harness } = worksWith(said, [WORKER_DEFAULTS])
  if (model && harness.length > 0) refused.add({ why: 'modelAndHarness', shape: card.name })
  else if (!model && harness.length === 0) refused.add({ why: 'noModelNoHarness', shape: card.name })
  else if (!model) for (const part of HARNESS_NEEDS) if (!harness.includes(part)) refused.add({ why: 'harnessInPart', shape: card.name, fact: [WORKER_DEFAULTS, HARNESS, part].join('.') })
  if (said.some((fact) => fact.name === VERSION && fact.says !== SPEC_VERSION)) refused.add({ why: 'otherVersion', shape: card.name, fact: VERSION })
  // The spec asks a name with a letter, and the check of the reader does not judge that yet.
  if (card.name.trim() === '') refused.add({ why: 'nameEmpty', shape: card.name })
  else if (wordDrawn(card.name, 'name') !== card.name) refused.add({ why: 'valueNotDrawn', shape: card.name, fact: NAME })
  const keys: Keys = {
    entries: [
      [VERSION, SPEC_VERSION],
      [NAME, card.name],
      [REPOSITORIES, { items: [] }],
    ],
  }
  layFacts(keys, said.filter((fact) => fact.name !== VERSION))
  if (runner !== undefined) lay(keys, [WORKER_DEFAULTS, LEADS_TO.runner], runner)
  return { path: FACTORY_FILE, shape: card.name, keys, fenced: false, ...(workflow === undefined ? {} : { workflow }) }
}

/** The path of the file of a name, by the kind of its shape, from the folder's top or from `within`. */
const PATH_OF: Record<Exclude<Written, 'configuration' | 'foreman'>, (name: string) => string> = {
  worker: (name) => `workers/${name}/worker.md`,
  runner: (name) => `runners/${name}.yaml`,
  webhook: (name) => `webhooks/${name}.yaml`,
  skill: (name) => `skills/${name}/SKILL.md`,
  automation: (name) => `automations/${name}/automation.md`,
  scorer: (name) => `scorers/${name}/scorer.md`,
  benchmark: (name) => `benchmarks/${name}/suite.yaml`,
}

/**
 * The path of the file of a shape; nothing where its name is no name of a folder or of a file, which is
 * refused. A slash is asked before a path is made. `within`: the folder of the worker whose skill it is,
 * made of a name that was asked here before.
 */
function pathOf(kind: keyof typeof PATH_OF, name: string, most: number, refused: Refused, within = ''): string | undefined {
  const path = `${within}${PATH_OF[kind](name)}`
  if (name.trim() === '') refused.add({ why: 'nameEmpty', shape: name })
  else if (name.includes('/')) refused.add({ why: 'nameWithSlash', shape: name })
  else if (wordDrawn(name, 'name') !== name) refused.add({ why: 'nameNotDrawn', shape: name })
  else if (!isKeptPath(path, most)) refused.add({ why: 'nameNotKept', shape: name })
  else return path
  return undefined
}

/** The worker.md of the foreman or of a worker: its role, its facts under their keys and the runner that its line leads to. Nothing where its name gives no path. */
function workerFile(kind: 'foreman' | 'worker', worker: Shape, runner: string | undefined, most: number, refused: Refused, notWritten: HandNotWritten[]): Draft | undefined {
  const said = factsSaid(kind, worker, refused, notWritten)
  const role = said.find((fact) => fact.name === ROLE)
  if (role !== undefined && (kind === 'foreman') !== saysForeman(role.says)) refused.add({ why: kind === 'foreman' ? 'foremanSaysOther' : 'workerSaysForeman', shape: worker.name, fact: ROLE })
  const { model, harness } = worksWith(said, [])
  if (model && harness.length > 0) refused.add({ why: 'modelAndHarness', shape: worker.name })
  const keys: Keys = { entries: kind === 'foreman' ? [[ROLE, FOREMAN]] : [] }
  layFacts(keys, said.filter((fact) => kind !== 'foreman' || fact !== role))
  if (runner !== undefined) lay(keys, [LEADS_TO.runner], runner)
  const path = pathOf('worker', worker.name, most, refused)
  return path === undefined ? undefined : { path, shape: worker.name, keys, fenced: true }
}

/** The file of a runner or of a webhook: its facts under their keys, after what the spec asks of them together. Nothing where its name gives no path. */
function plainFile(kind: 'runner' | 'webhook', shape: Shape, most: number, refused: Refused, notWritten: HandNotWritten[]): Draft | undefined {
  const said = factsSaid(kind, shape, refused, notWritten)
  for (const one of (kind === 'runner' ? runnerRefused : webhookRefused)(shape.name, saysBy(said))) refused.add(one)
  const keys: Keys = { entries: [] }
  layFacts(keys, said)
  const path = pathOf(kind, shape.name, most, refused)
  return path === undefined ? undefined : { path, shape: shape.name, keys, fenced: false }
}

/**
 * SKILL.md of a skill: its name and its description between the fences, then its prompt and one line end.
 * `within`: the folder of the worker whose skill it is; a skill of all workers stands at the folder's top.
 * Nothing where its name gives no path.
 */
function skillFile(skill: Shape, within: string, most: number, refused: Refused, notWritten: HandNotWritten[]): Draft | undefined {
  const says = saysBy(factsSaid('skill', skill, refused, notWritten))
  const description = says(DESCRIPTION)
  const prompt = says(PROMPT)
  if (description === undefined) refused.add({ why: 'skillNoDescription', shape: skill.name })
  const keys: Keys = { entries: [[NAME, skill.name], ...(description === undefined ? [] : [[DESCRIPTION, description] satisfies Keys['entries'][number]])] }
  const path = pathOf('skill', skill.name, most, refused, within)
  return path === undefined ? undefined : { path, shape: skill.name, keys, fenced: true, ...(prompt === undefined ? {} : { text: `${prompt}\n` }) }
}

/**
 * What makes the file of an automation, of a scorer and of a benchmark: the rules of its kind, whether the
 * name of the shape stands under the key of the name, and the fact that is the text under its settings.
 */
const KIND_FILE: Record<'automation' | 'scorer' | 'benchmark', { rules: KindRules; named: boolean; text?: string }> = {
  automation: { rules: automationSays, named: false, text: AUTOMATION_SAYS[1] },
  scorer: { rules: scorerSays, named: true, text: SCORER_SAYS[1] },
  benchmark: { rules: benchmarkSays, named: true },
}

/**
 * The file of an automation, of a scorer or of a benchmark: its name where the spec asks one, its facts under
 * their keys, what its lines and its fact of a list say, then, between fences, its text and one line end.
 * Nothing where its name gives no path.
 */
function kindFile(kind: keyof typeof KIND_FILE, shape: Shape, parts: PartLines, most: number, refused: Refused, notWritten: HandNotWritten[]): Draft | undefined {
  const { rules, named, text } = KIND_FILE[kind]
  const said = factsSaid(kind, shape, refused, notWritten)
  const { model, harness } = worksWith(said, [])
  if (model && harness.length > 0) refused.add({ why: 'modelAndHarness', shape: shape.name })
  const says = saysBy(said)
  const more = rules(shape.name, says, parts.reached.get(shape) ?? [], parts.runnerOf.get(shape))
  for (const one of more.refused) refused.add(one)
  const keys: Keys = { entries: named ? [[NAME, shape.name]] : [] }
  layFacts(keys, said.filter((fact) => !(SAYS_MORE[kind] ?? []).includes(fact.name)))
  keys.entries.push(...more.entries)
  const body = text === undefined ? undefined : says(text)
  const path = pathOf(kind, shape.name, most, refused)
  return path === undefined ? undefined : { path, shape: shape.name, keys, fenced: text !== undefined, ...(body === undefined ? {} : { text: `${body}\n` }) }
}

/** The text of a file, or what the printer refuses of it. */
function textOf({ keys, fenced, workflow, text = '' }: Draft): string | Extract<YamlPrinted, { refused: unknown }> {
  if (keys.entries.length === 0) return fenced ? `${FENCE}\n${FENCE}\n` : ''
  const printed = printYaml(workflow === undefined ? keys : { entries: [...keys.entries, [BLUEPRINT, workflow]] })
  if ('refused' in printed) return printed
  return fenced ? `${FENCE}\n${printed.text}${FENCE}\n${text}` : printed.text
}

const NO_BYTES = new Uint8Array()
const encoder = new TextEncoder()
const isNoField = (one: NotWritten): one is NoField => one.why === 'noField'

/**
 * The files of the factory folder of a drawing that keeps none: factory.yaml, with the workflow where the
 * drawing has one, one worker.md for the foreman and for each worker, and one file for each runner, webhook,
 * skill, automation, scorer and benchmark, with what the drawing says and the files do not; or what is refused, and then no file. The made files read back with nothing refused, nothing
 * found by the checks of the reader, and the workflow as it was drawn. It never throws, it looks at nothing
 * but the drawing, and its work grows with the count of the shapes and of the lines: each name and each line
 * is read once, and none where the drawing has more shapes of the pack than a folder has files.
 */
export function folderByHand(doc: Pick<ArchDocument, 'nodes' | 'edges' | 'diagrams'>, limits: FactoryFolderLimits = FACTORY_FOLDER_LIMITS): FolderByHand {
  const nodes = Object.values(doc.nodes)
  const kinds = nodes.map((node) => KIND_OF.get(node.concept ?? ''))
  // A skill is drawn with a shape of another pack: it makes a file, and alone it makes no factory.
  const drawn = kinds.filter((kind) => kind !== undefined).length
  const refused = new Refused()
  if (!kinds.some((kind) => kind !== undefined && kind !== 'skill')) refused.add({ why: 'holdsNoFactory' })
  else if (drawn > limits.files) refused.add({ why: 'tooManyShapes', shapes: drawn })
  if (refused.any) return refused.answer()

  const notWritten: HandNotWritten[] = []
  const written: Record<Written, Shape[]> = { configuration: [], foreman: [], worker: [], runner: [], webhook: [], skill: [], automation: [], scorer: [], benchmark: [] }
  const inWorkflow: Record<InWorkflow, Shape[]> = { start: [], stage: [], gate: [], end: [] }
  for (const shape of nodes.map((node, nth): Shape => ({ name: node.label, node, kind: kinds[nth] }))) {
    if (shape.kind === undefined) refused.add({ why: 'notOfThePack', shape: shape.name })
    else if (isWritten(shape.kind)) written[shape.kind].push(shape)
    else inWorkflow[shape.kind].push(shape)
    if (shape.node.explodesTo !== undefined && Object.hasOwn(doc.diagrams ?? {}, shape.node.explodesTo)) refused.add({ why: 'diagramInside', shape: shape.name })
  }
  const [card, ...cards] = written.configuration
  const [foreman, ...foremen] = written.foreman
  if (card === undefined) refused.add({ why: 'noCard' })
  if (foreman === undefined) refused.add({ why: 'noForeman' })
  for (const second of cards) refused.add({ why: 'secondCard', shape: second.name })
  for (const second of foremen) refused.add({ why: 'secondForeman', shape: second.name })

  const staff = foreman === undefined ? written.worker : [foreman, ...written.worker]
  const parts = partLines({ card, workers: staff, runners: written.runner, skills: written.skill, lines: Object.values(doc.edges), automations: written.automation, scorers: written.scorer, benchmarks: written.benchmark, stages: inWorkflow.stage, starts: inWorkflow.start })
  for (const one of parts.refused) refused.add(one)
  const workflow = workflowByHand({ starts: inWorkflow.start, stages: inWorkflow.stage, gates: inWorkflow.gate, ends: inWorkflow.end, foreman, workers: written.worker, lines: parts.rest }, FACTORY_DRAWING_LIMITS.lines, parts.written)
  for (const one of workflow.refused) refused.add(one)
  // The name of a stage stands in the file wherever a way on leads to it: it is asked alone, so that the stage itself is named.
  for (const { name } of workflow.blueprint?.drawn.stages ?? []) {
    const secret = looksSecret([{ path: FACTORY_FILE, bytes: encoder.encode(name) }])
    if (secret !== null) refused.add({ why: 'looksSecret', shape: name, looks: secret.looks })
  }
  const drafts: Draft[] = card === undefined ? [] : [cardFile(card, parts.runnerOf.get(card), workflow.blueprint?.keys, refused, notWritten)]
  /** The folder of each worker whose name gave a path: a skill of that worker stands in it. */
  const folderOf = new Map<HandShape, string>()
  for (const worker of staff) {
    const draft = workerFile(worker === foreman ? 'foreman' : 'worker', worker, parts.runnerOf.get(worker), limits.path, refused, notWritten)
    if (draft === undefined) continue
    drafts.push(draft)
    folderOf.set(worker, `workers/${worker.name}/`)
  }
  const plain = [...written.runner.map((runner) => plainFile('runner', runner, limits.path, refused, notWritten)), ...written.webhook.map((webhook) => plainFile('webhook', webhook, limits.path, refused, notWritten))]
  const skills = written.skill.map((skill) => {
    const worker = parts.workerOf.get(skill)
    return skillFile(skill, (worker === undefined ? undefined : folderOf.get(worker)) ?? '', limits.path, refused, notWritten)
  })
  const ofKinds = (Object.keys(KIND_FILE) as Array<keyof typeof KIND_FILE>).flatMap((kind) => written[kind].map((shape) => kindFile(kind, shape, parts, limits.path, refused, notWritten)))
  for (const draft of [...plain, ...skills, ...ofKinds]) if (draft !== undefined) drafts.push(draft)
  notWritten.push(...workflow.notWritten)
  if (parts.withWords > 0) notWritten.push({ why: 'wordsToPart', lines: parts.withWords })
  if (parts.wordsFrom > 0) notWritten.push({ why: 'wordsFromPart', lines: parts.wordsFrom })
  const shapeAt = new Map(drafts.map((draft) => [draft.path, draft.shape]))
  /** The stage, or the start, that a line of the file of the card is written of; set once that file is printed with a workflow. */
  let inTheWorkflow: ((line: number) => string | undefined) | undefined
  /** The name of the shape whose file stands at a path: for a line of that file inside the workflow, the stage or the start of that line. */
  const shapeOf = (path: string, line?: number | null): string => (path === FACTORY_FILE && typeof line === 'number' ? inTheWorkflow?.(line) : undefined) ?? shapeAt.get(path) ?? ''
  // A disk is asked for the paths alone, so two names that it holds as one are counted beside what else is refused.
  const onADisk = filesForADisk(drafts.map(({ path }) => ({ path, bytes: NO_BYTES })))
  if ('unwritable' in onADisk) for (const { path, why } of onADisk.unwritable) refused.add({ why: 'nameOnNoDisk', shape: shapeOf(path), disk: why })
  if (refused.any) return refused.answer()

  const files: OpenedFile[] = []
  for (const draft of drafts) {
    const text = textOf(draft)
    if (typeof text !== 'string') {
      // What the printer refuses of a workflow is a thing of a stage; of the facts of a shape, a text longer than the reader reads.
      refused.add((workflow.blueprint === undefined ? undefined : printRefused(text.refused, text.at, workflow.blueprint.drawn.startName)) ?? { why: 'tooLarge', shape: draft.shape })
      continue
    }
    const bytes = encoder.encode(text)
    if (bytes.length > limits.fileBytes) refused.add({ why: draft.workflow === undefined ? 'tooLarge' : 'workflowTooLarge', shape: draft.shape })
    else files.push({ path: draft.path, bytes })
    if (draft.workflow !== undefined && workflow.blueprint !== undefined) inTheWorkflow = shapeAtLine(text, workflow.blueprint.drawn.startName)
  }
  if (files.reduce((sum, file) => sum + file.bytes.length, 0) > limits.bytes) refused.add({ why: 'folderTooLarge' })
  const secret = looksSecret(files)
  if (secret !== null) refused.add({ why: 'looksSecret', shape: shapeOf(secret.file, secret.line), looks: secret.looks })
  if (refused.any) return refused.answer()

  const factory = readFactory(files)
  if ('refused' in factory) refused.add({ why: 'unread', shape: shapeOf(factory.file), refused: factory })
  else {
    for (const unread of factory.unread) refused.add({ why: 'unread', shape: shapeOf(unread.file), refused: unread })
    const spec = specChecked(factory)
    for (const finding of spec.kept) refused.add({ why: 'spec', shape: shapeOf(finding.file, finding.line), finding })
    const across = acrossFiles(factory, { notWhole: [], leftOut: [] })
    for (const finding of across.kept) refused.add({ why: 'across', shape: shapeOf(finding.file, finding.line), finding })
    refused.count(spec.found - spec.kept.length + across.found - across.kept.length)
    const lost = workflow.blueprint === undefined ? undefined : notReadBack(workflow.blueprint.drawn, factory.blueprint)
    if (lost !== undefined) refused.add({ why: 'notReadBack', shape: lost })
  }
  if (refused.any) return refused.answer()

  notWritten.push(...noFieldFor(nodes).filter(isNoField), ...workflow.left, { why: 'noRepository' })
  return { files, notWritten }
}
