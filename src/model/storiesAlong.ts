import { addDecision, changeDecision, decisionsOf, idOfNewDecision, nameIn, takesNoDecision, takesNoneSays } from './decisions'
import type { DecisionAbout } from './decisions'
import { DEFAULT_FACTORY_DOC, factoryOf, isTour, resolveNodeFactory, withoutRefsWhere } from './factory'
import { cutTo } from './line'
import { ownEntry } from './ownEntry'
import { nameKey } from './shapeFilter'
import { eachListedRef } from './stepFields'
import type { ArchDocument, DiagramContent, EdgeRef, FactoryDoc, ID, NodeRef, Scenario, ScenarioChange, ScenarioStep, WorkKindId } from './types'
import { count, FACTORY_LIMITS, LIMITS } from './validate'
import { eachRefOfScenario, startsAgainOutsideAlone } from './wrap'

/**
 * The stories and the decisions of a drawing that is laid inside a shape of another one (`layInsideCopy` of
 * insideCopy.ts), where they come along. Pure: a story and a decision of the original are only read.
 *
 * A STORY is told inside the shape: each shape and connector that it names is the one of the copy. Where it says no
 * start of its own it starts at the shape that opens the copy, and goes in from there (`startOf`). Its opening
 * captions, which in the original speak of the whole drawing, point at that shape. A start that it does say stays
 * where it is, as a wrap keeps one. What it says of a shape that the copy has not goes, as when a shape is removed.
 *
 * A DECISION is about the shapes of the copy, and one about the whole original is about the shape that opens it.
 */

/** Where the things of the original are in the document that takes the copy. */
export interface CopyPlaced {
  /** Each diagram that came, by the id that it has in the original (null: the main one): its new id, and what it holds. */
  diagrams: ReadonlyMap<ID | null, { id: ID; content: DiagramContent }>
  /** The kinds of work that go by another id here, by the id that they have in the original. */
  kinds: ReadonlyMap<WorkKindId, WorkKindId>
  /** The shape that opens the copy, and the diagram that it is in. */
  holder: NodeRef
  around: DiagramContent
  /** What the diagram inside is called: it stands before the name of each story. */
  name: string
}

/** What came of the stories of the original. */
export interface StoriesCame {
  /** Each with the id that it has in the original (`from`), its id and its name here. */
  stories: Array<{ from: ID; id: ID; name: string }>
  /** How many things of theirs named a shape or a connector that the copy has not. */
  lost: number
  /** How many steps no longer start the work again. */
  again: number
  /** Why the others did not come, in a sentence; undefined where all came. */
  noRoom?: string
}

/** What came of the decisions of the original: the numbers that they have here. */
export interface DecisionsCame {
  numbers: number[]
  noRoom?: string
}

/** How many shapes and connectors stories name: what they say of a shape that is gone goes with it, and this tells how much. */
export function refsOfScenarios(scenarios: readonly Scenario[]): number {
  let refs = 0
  const one = (): void => void (refs += 1)
  for (const scenario of scenarios) eachRefOfScenario(scenario, { shape: one, link: one })
  return refs
}

/** The kinds of work that stories name: of what they send, and in what they change. */
export function kindsOfScenarios(scenarios: readonly Scenario[]): Array<WorkKindId | undefined> {
  return scenarios.flatMap((scenario) => [...scenario.starts.map(({ kind }) => kind), ...changesOf(scenario).flatMap(({ set }) => KINDS_SET.map((field) => (set as KindsSet)[field]))])
}

const KINDS_SET = ['makes', 'carries', 'only'] as const
type KindsSet = Partial<Record<(typeof KINDS_SET)[number], WorkKindId>>

const changesOf = (scenario: Scenario): ScenarioChange[] => [...scenario.changes, ...(scenario.whatIfs ?? []).flatMap(({ changes }) => changes)]

/** What the stories of one document may hold in all, each with the words of its bound. */
type InAll = Record<'hops' | 'starts' | 'shows' | 'looks' | 'lights', number>

const IN_ALL: Record<keyof InAll, [limit: number, words: string]> = {
  hops: [FACTORY_LIMITS.hopsInAll, 'hops'],
  starts: [FACTORY_LIMITS.startsInAll, 'starts'],
  shows: [FACTORY_LIMITS.showsInAll, 'shapes to bring onto the stage'],
  looks: [FACTORY_LIMITS.looksInAll, 'looks of shapes'],
  lights: [FACTORY_LIMITS.lightsInAll, 'lights'],
}
const COUNTED = Object.keys(IN_ALL) as Array<keyof InAll>

function heldInAll(scenarios: readonly Scenario[]): InAll {
  const held: InAll = { hops: 0, starts: 0, shows: 0, looks: 0, lights: 0 }
  for (const { starts, steps } of scenarios) {
    held.starts += starts.length
    for (const step of steps) for (const list of ['hops', 'shows', 'looks', 'lights'] as const) held[list] += step[list]?.length ?? 0
  }
  return held
}

/** The first shape that a caption names beside its words, so that the caption is told in the diagram of that shape. */
function shapeOfCaption(step: ScenarioStep, { diagrams }: CopyPlaced): NodeRef | undefined {
  const named: NodeRef[] = []
  eachListedRef(step, {
    shape: ({ node, diagram }) => named.push({ node, ...(diagram !== undefined && { diagram }) }),
    link: ({ edge, diagram }) => {
      const connector = ownEntry(diagrams.get(diagram ?? null)?.content.edges, edge)
      if (connector) named.push({ node: connector.source.nodeId, ...(diagram !== undefined && { diagram }) })
    },
  })
  return named[0]
}

/**
 * The captions before the first step that has a place in the drawing. In the original they are told over the main
 * diagram; here that is the diagram around the copy. Those that name nothing are answered: they point at the shape
 * that opens the copy. One that shows or lights a shape is told where that shape is.
 */
function openingCaptions(scenario: Scenario, placed: CopyPlaced): ScenarioStep[] {
  const opening: ScenarioStep[] = []
  for (const step of scenario.steps) {
    if (step.hops.length > 0 || step.at) break
    const at = shapeOfCaption(step, placed)
    if (at) {
      step.at = at
      break
    }
    opening.push(step)
  }
  return opening
}

/**
 * Where a story that says no start starts here. At the shape that opens the copy, where that one takes work in: it
 * then goes inside. A shape that work starts at sends it on and never goes in, and a plain shape becomes such a one
 * when it gets a connector that leaves it and none that arrives. There a told story needs no start, for it begins
 * with its first step; one that tells no path starts at the first source of the copy.
 */
function startOf(story: Scenario, { holder, around, diagrams }: CopyPlaced): NodeRef | undefined {
  const shape = around.nodes[holder.node]
  const { role } = resolveNodeFactory(around, shape)
  const says = shape.concept !== undefined || shape.factory?.role !== undefined || Object.values(around.edges).some(({ target }) => target.nodeId === shape.id)
  if (role !== 'source' && role !== 'none' && says) return { ...holder }
  if (story.steps.length > 0) return undefined
  const copy = diagrams.get(null)
  const source = copy && Object.values(copy.content.nodes).find((one) => resolveNodeFactory(copy.content, one).role === 'source')
  return source ? { node: source.id, diagram: copy.id } : { ...holder }
}

/** The name of a story here: that of the copy, then its own, and a number where a story of that name stands already. */
function storyName(copy: string, story: string, taken: ReadonlySet<string>): string {
  for (let number = 1; ; number += 1) {
    const end = `: ${story}${number === 1 ? '' : ` (${number})`}`
    const name = end.length < LIMITS.name ? `${cutTo(copy, LIMITS.name - end.length).trimEnd()}${end}` : `${cutTo(story, LIMITS.name - 12).trimEnd()} (${number})`
    if (!taken.has(nameKey(name))) return name
  }
}

/** A story of the original as it is told in the document: nothing in it is shared with the original. */
function storyHere(original: Scenario, placed: CopyPlaced, id: (prefix: 's' | 'w') => ID): { story: Scenario; again: number } {
  const story = structuredClone(original)
  story.id = id('s')
  const opening = openingCaptions(story, placed)
  const here = (ref: NodeRef | EdgeRef): void => {
    ref.diagram = placed.diagrams.get(ref.diagram ?? null)?.id
  }
  eachRefOfScenario(story, { shape: here, link: here })
  for (const step of opening) {
    step.at = { ...placed.holder }
    // A camera that was chosen for the main diagram of the original looks at nothing of this one.
    if (step.shot !== 'whole') delete step.shot
  }
  const again = startsAgainOutsideAlone(story)
  const start = story.starts.length > 0 || isTour(story) ? undefined : startOf(story, placed)
  if (start) story.starts.push({ at: start, when: 0 })
  for (const start of story.starts) if (start.kind !== undefined) start.kind = placed.kinds.get(start.kind) ?? start.kind
  for (const { set } of changesOf(story)) {
    for (const field of KINDS_SET) {
      const kind = placed.kinds.get((set as KindsSet)[field] ?? '')
      if (kind !== undefined) (set as KindsSet)[field] = kind
    }
  }
  for (const whatIf of story.whatIfs ?? []) whatIf.id = id('w')
  return { story, again }
}

/** Lays the stories of the original into the document, in place, as many as it has room for. */
export function layStories(doc: ArchDocument, original: FactoryDoc, placed: CopyPlaced, id: (prefix: 's' | 'w') => ID): StoriesCame {
  const holds = (diagram: ID | undefined): DiagramContent | undefined => placed.diagrams.get(diagram ?? null)?.content
  const { scenarios } = withoutRefsWhere(original, { shape: ({ node, diagram }) => !ownEntry(holds(diagram)?.nodes, node), link: ({ edge, diagram }) => !ownEntry(holds(diagram)?.edges, edge) })
  const standing = factoryOf(doc).scenarios
  const taken = new Set(standing.map(({ name }) => nameKey(name)))
  const held = heldInAll(standing)
  const came: StoriesCame = { stories: [], lost: 0, again: 0 }
  const added: Scenario[] = []
  scenarios.forEach((scenario, at) => {
    if (standing.length + added.length >= FACTORY_LIMITS.scenarios) {
      came.noRoom ??= `A drawing holds ${FACTORY_LIMITS.scenarios} stories at the most.`
      return
    }
    const { story, again } = storyHere(scenario, placed, id)
    const more = heldInAll([story])
    const past = COUNTED.find((thing) => more[thing] > 0 && held[thing] + more[thing] > IN_ALL[thing][0])
    if (past) {
      came.noRoom ??= `The stories of a drawing hold ${count(IN_ALL[past][0])} ${IN_ALL[past][1]} at the most.`
      return
    }
    for (const thing of COUNTED) held[thing] += more[thing]
    story.name = storyName(placed.name, story.name, taken)
    taken.add(nameKey(story.name))
    added.push(story)
    came.stories.push({ from: scenario.id, id: story.id, name: story.name })
    came.lost += refsOfScenarios([original.scenarios[at]]) - refsOfScenarios([scenario])
    came.again += again
  })
  if (added.length > 0) doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), ...doc.factory, scenarios: [...standing, ...added] }
  return came
}

/** Records the decisions of the original in the document, in place and in their order, as many as it has room for. */
export function layDecisions(doc: ArchDocument, original: ArchDocument, placed: CopyPlaced): DecisionsCame {
  const whole: DecisionAbout = { ...placed.holder, name: nameIn(placed.around, placed.holder) ?? '' }
  const aboutHere = (about: readonly DecisionAbout[]): DecisionAbout[] => {
    const here = about.flatMap((entry) => {
      const diagram = placed.diagrams.get(entry.diagram ?? null)?.id
      return diagram === undefined ? [] : [{ ...entry, diagram }]
    })
    return here.length > 0 ? here : [whole]
  }
  // The list as it is now: the original may be this very document.
  const records = [...decisionsOf(original)]
  const idHere = new Map<ID, ID>()
  const numbers: number[] = []
  let noRoom: string | undefined
  for (const { id, number: _number, replacedBy: _replacedBy, ...fields } of records) {
    if (takesNoDecision(doc)) {
      noRoom = takesNoneSays(doc)
      break
    }
    const made = addDecision(doc, idOfNewDecision(doc), { ...fields, about: aboutHere(fields.about) })
    if (!made) break
    idHere.set(id, made.id)
    numbers.push(made.number)
  }
  // A decision may be replaced by one that stands after it: said once all of them are there.
  for (const { id, replacedBy } of records) {
    const [record, by] = [idHere.get(id), idHere.get(replacedBy ?? '')]
    const made = by === undefined ? undefined : decisionsOf(doc).find((one) => one.id === record)
    if (made) changeDecision(doc, made.id, { ...made, replacedBy: by })
  }
  return { numbers, ...(noRoom !== undefined && { noRoom }) }
}
