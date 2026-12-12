import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { readFactory, simulate } from '../../factory/engine'
import type { FactoryGraph } from '../../factory/engine'
import { captionCut } from '../../factory/story/captionFit'
import { wordsOf } from '../../model/explanation'
import { BUILT_IN_SCENARIOS, factoryOf, resolveNodeFactory } from '../../model/factory'
import { isLoop } from '../../model/loopLogic'
import type { ArchDocument, FactoryRun, NodeFactory, Scenario } from '../../model/types'
import { summarize, summaryText } from '../browser/summary'
import { loadSample } from '../index'
import { FAST_LANE_WORDS, OLD_WAY_WORDS } from './howArch3dIsBuiltWords'
import { DAY, HOUR, MINUTE } from './kit'

/**
 * The two drawings of how Superglass is built: "the old way" and "the fast lane".
 *
 * First that they are one drawing made twice (what both have stands at the same place), that every figure a
 * shape stores is the one written here, and that their stories are told as written here, word for word. Then
 * what the pair is for, as relations and never as a figure of a run: the old night is many times longer than the
 * note's hour, and the building is a small part of the one and most of the other. What every example must pass
 * (nothing to fix, every step happens, what its runs come to) is asked of all of them in factory.test.ts.
 */

type Way = 'built-the-old-way' | 'built-the-fast-lane'
const OLD: Way = 'built-the-old-way'
const FAST: Way = 'built-the-fast-lane'
const BOTH_WAYS = [OLD, FAST] as const

const examples = new Map<Way, { doc: ArchDocument; graph: FactoryGraph }>()
function example(id: Way): { doc: ArchDocument; graph: FactoryGraph } {
  let known = examples.get(id)
  if (!known) {
    const doc = loadSample(id, CLASSIC_THEME)
    if (!doc) throw new Error(`The example "${id}" did not load`)
    known = { doc, graph: readFactory(doc) }
    examples.set(id, known)
  }
  return known
}

/** The key a shape or a connector was drawn with: its id without the letter in front. */
const keyOf = (id: string): string => id.replace(/^[ne]_/, '')

/** Where a shape stands: the name of its layer and its place on it. */
function placeOf(id: Way, key: string): string | undefined {
  const { doc } = example(id)
  const node = doc.nodes[`n_${key}`]
  if (!node) return undefined
  return `${doc.layers.find((layer) => layer.id === node.layerId)?.name} at ${node.position.x}, ${node.position.z}`
}

/** A story of a drawing, by its name. */
function story(id: Way, name: string): Scenario {
  const found = factoryOf(example(id).doc).scenarios.find((one) => one.name === name)
  if (!found) throw new Error(`"${id}" has no story called "${name}"`)
  return found
}

const leads = new Map<string, FactoryRun>()
/** The one piece of work a story follows (or the built-in day's), worked out once. */
function lead(id: Way, scenario: Scenario): FactoryRun {
  const key = `${id}|${scenario.id}`
  let known = leads.get(key)
  if (!known) {
    known = simulate(example(id).graph, scenario, { part: 'lead' })
    leads.set(key, known)
  }
  return known
}

/** How long the one piece of work took, from its start to its end. */
function took(run: FactoryRun): number {
  expect(run.totals, `"${run.scenario.name}": its one piece of work is done`).toMatchObject({ started: 1, done: 1 })
  return run.totals.leadTime?.typical ?? Number.NaN
}

/** How long the piece of work was worked on at a shape, all its visits together. */
const workedAt = (run: FactoryRun, key: string): number =>
  run.spans.filter((span) => span.kind === 'work' && span.at === `n_${key}`).reduce((sum, span) => sum + span.end - span.start, 0)

const NIGHT = 'Seventeen notes, one night, one landing'
const NOTE = 'One note of the owner: a first part on main in 56 minutes'

describe('one drawing, twice', () => {
  const IN_BOTH = ['owner', 'lead', 'scouts', 'builders', 'landing', 'main']

  it('the six shapes that both have stand on the same layer at the same place', () => {
    for (const key of IN_BOTH) {
      expect(placeOf(OLD, key), key).toBeDefined()
      expect(placeOf(FAST, key), key).toBe(placeOf(OLD, key))
    }
  })

  it('the other six places pair: what stood there in the old way, and what stands there in the fast lane', () => {
    const fast = new Map(Object.values(example(FAST).doc.nodes).map((node) => [placeOf(FAST, keyOf(node.id)), keyOf(node.id)]))
    const others = Object.values(example(OLD).doc.nodes).map((node) => keyOf(node.id)).filter((key) => !IN_BOTH.includes(key))
    expect(others.map((key) => [key, fast.get(placeOf(OLD, key)) ?? 'nothing'])).toEqual([
      ['at_rest', 'nothing'],
      ['notes', 'whats_new'],
      ['look', 'readers'],
      ['batch', 'line'],
      ['pre_check', 'check'],
      ['long_check', 'sweep'],
    ])
  })

  it('the three layers and the four saved views have the same names, and the views the same poses', () => {
    const layers = (id: Way) => example(id).doc.layers.map((layer) => layer.name)
    const views = (id: Way) => example(id).doc.views.map(({ name, pose }) => ({ name, pose }))
    expect(layers(OLD)).toEqual(['Checks and main', 'Agents', 'The owner'])
    expect(layers(FAST)).toEqual(layers(OLD))
    expect(views(OLD).map((view) => view.name)).toEqual(['Overview', 'Ask and build', 'Before main', 'After main'])
    expect(views(FAST)).toEqual(views(OLD))
  })
})

describe('the counts on the cards', () => {
  it.each([
    [OLD, '3 layers, 12 shapes, 2 diagrams inside', 15, { "A seat's pipeline": 8, 'Inside the long check': 6 }],
    [FAST, '3 layers, 11 shapes, 2 diagrams inside', 17, { 'A workflow script': 7, 'Inside the short check': 8 }],
  ] as const)('%s says "%s", has %i lines, and its diagrams inside have %j shapes', (id, facts, lines, inside) => {
    const { doc } = example(id)
    expect(summaryText(summarize(doc))).toBe(facts)
    expect(Object.keys(doc.edges)).toHaveLength(lines)
    expect(Object.fromEntries(Object.values(doc.diagrams ?? {}).map((diagram) => [diagram.name, Object.keys(diagram.nodes).length]))).toEqual(inside)
  })
})

describe('a loop that says its logic', () => {
  it('the fast lane holds one: the Safety readers call themselves, by the label "refutes", and the loop stores nothing for a run', () => {
    const loops = Object.values(example(FAST).doc.edges).filter(isLoop)
    expect(loops.map((loop) => [keyOf(loop.id), loop.logic, loop.label, loop.factory])).toEqual([['readers_to_readers', 'recursive', 'refutes', undefined]])
  })
})

/**
 * Every figure a shape stores for a run, by the shape's key, and the share of a line that has one. A figure
 * that moves must move here, and with it the sentence of the shape's explanation that says it.
 */
const STORED: Record<Way, Record<string, Partial<NodeFactory>>> = {
  [OLD]: {
    owner: { every: 134 * MINUTE },
    at_rest: { takes: 8.6 * DAY },
    notes: {},
    lead: { takes: 2 * MINUTE },
    scouts: { takes: 53 * MINUTE },
    builders: { takes: 78 * MINUTE, workers: 12, laps: 4 },
    look: { takes: 45 * MINUTE, outcomes: { passed: 9 / 13, failed: 4 / 13 }, workers: 0 },
    batch: { gathers: 8, patience: 53 * MINUTE },
    pre_check: { takes: 107 * MINUTE, workers: 1, outcomes: { passed: 1 } },
    long_check: { takes: 107 * MINUTE, workers: 1, outcomes: { passed: 1 } },
    landing: { takes: 15 * MINUTE },
    main: {},
  },
  [FAST]: {
    owner: { every: 52 * MINUTE },
    whats_new: {},
    lead: { takes: 2 * MINUTE },
    scouts: { takes: 30 * MINUTE },
    builders: { takes: 49 * MINUTE, workers: 15, laps: 3 },
    readers: { takes: 45 * MINUTE, outcomes: { approved: 56 / 84, changed: 28 / 84 }, workers: 6 },
    line: { takes: 0, outcomes: { passed: 1 } },
    check: { takes: 307, workers: 1, outcomes: { passed: 116 / 139, failed: 23 / 139 } },
    sweep: {},
    landing: { takes: 35 },
    main: {},
  },
}
const SHARES: Record<Way, Record<string, number>> = { [OLD]: { lead_to_at_rest: 0.42 }, [FAST]: { lead_to_scouts: 0.07 } }
const FIGURES = ['takes', 'workers', 'laps', 'every', 'gathers', 'patience', 'outcomes'] as const

describe('every stored figure is the one written here', () => {
  it.each(BOTH_WAYS)('%s: how long, how many at once, how often and which outcomes, shape by shape; and the shares of its lines', (id) => {
    const { doc } = example(id)
    const figuresOf = (factory: Partial<NodeFactory> = {}) => Object.fromEntries(FIGURES.filter((figure) => factory[figure] !== undefined).map((figure) => [figure, factory[figure]]))
    expect(Object.fromEntries(Object.values(doc.nodes).map((node) => [keyOf(node.id), figuresOf(node.factory)]))).toEqual(STORED[id])
    const shared = Object.values(doc.edges).filter((edge) => edge.factory?.share !== undefined)
    expect(Object.fromEntries(shared.map((edge) => [keyOf(edge.id), edge.factory?.share]))).toEqual(SHARES[id])
  })

  it.each(BOTH_WAYS)('%s says no money: no shape that takes part in a run costs anything, by the visit or by the hour, or uses tokens', (id) => {
    const { doc } = example(id)
    const working = Object.values(doc.nodes).map((node) => ({ key: keyOf(node.id), ...resolveNodeFactory(doc, node) })).filter((one) => one.role !== 'none')
    expect(working.length).toBeGreaterThan(8)
    expect(working.filter((one) => one.cost !== 0 || one.costPerHour !== 0 || one.tokens !== 0).map((one) => one.key)).toEqual([])
  })
})

describe('the diagrams inside explain, and take no part in a run', () => {
  it.each(BOTH_WAYS)('%s: no shape of a diagram inside takes part', (id) => {
    const { doc } = example(id)
    const inside = Object.values(doc.diagrams ?? {}).flatMap((diagram) => Object.values(diagram.nodes).map((node) => resolveNodeFactory(diagram, node).role))
    expect(inside.length).toBeGreaterThan(12)
    expect(inside.filter((role) => role !== 'none')).toEqual([])
  })

  it('so in the built-in day the Long check takes its own 107 minutes and the Short check its own 307 seconds', () => {
    const [day] = BUILT_IN_SCENARIOS
    expect(workedAt(lead(OLD, day), 'long_check')).toBe(107 * MINUTE)
    expect(workedAt(lead(FAST, day), 'check')).toBe(307)
  })
})

/** Each story by its name: what it is about, and its steps as rows (see `told`). */
const STORIES: Record<Way, Record<string, { about: string; steps: string[] }>> = {
  [OLD]: {
    'Seventeen notes, one night, one landing': {
      about: 'The old way\'s last night: seventeen notes at 01:28, one landing at 09:57. The checks began four hours in. A working day of eight hours was not enough for one piece.',
      steps: [
        'owner -> lead | The notes | At 01:28 on 5 December the owner has tried main and typed seventeen notes. The lead records and reads them.',
        'lead -> scouts | Readers first | Ten reader agents read the notes, and the lead rules: 53 minutes.',
        'scouts -> builders | Twelve builders | At 02:35 twelve builders go out, each with a signed brief. A piece takes 78 minutes at the median.',
        'builders -> look | The look | Two reader agents walk the built app for every piece: 45 minutes. Four of thirteen first looks say NOT THROUGH.',
        'look -> batch | The batch | At 05:29 the line is cut: eight pieces, 23 commits, in one batch. One failing test would hold all.',
        'batch -> pre_check | The pre-check | At 05:31 the pre-check runs every suite on the line\'s tip: 107 minutes. One check at a time.',
        'pre_check -> long_check | The long check | At 07:55 the long check runs the same suites again on a clean checkout: 107 more minutes.',
        'long_check -> landing | By hand | At 09:43 all is passing. The lead lands by hand: about thirty steps, thirteen typed values.',
        'landing -> main | On main | At 09:57 it is on main: 8 hours 29 minutes after the notes. The checks began four hours in.',
        'main -> notes | The owner is told | The lead tells the owner at once, in a note of several hundred words.',
        'points at at_rest | At rest | Meanwhile 41 of 139 requests have nothing on main. A request took 9.0 hours at the median.',
      ],
    },
    'How the gate grew, 26 November to 5 December': {
      about: 'A tour of nine days, with 33 rules in six of them. Each fault added a step before main, and none was taken away: one check of 34 minutes became two that took 214.',
      steps: [
        'points at long_check | 26 November | On 26 November: one look at the built app, one long check of 34 minutes, then the landing.',
        'points at look | 29 November | On 29 November the look becomes a workflow script. Its second reader had come on 27 November.',
        'points at pre_check | A pre-check | The same day: a pre-check before the long check. The suites now run twice.',
        'points at long_check | 30 November | On 30 November: the built app at every landing, and the new work\'s own tests four times in software.',
        'points at look | 1 December | On 1 December: everything a look finds is fixed before the landing.',
        'points at look | A safety read | On 2 December: a safety read. From 4 December it reads every change to the server: about 70 minutes.',
        'points at notes | 3 December | On 3 December: a reader agent checks each page for the owner against its sources.',
        'points at batch | Batches grow back | Small landings were decided on 26 November. The last three batches were 35, 34 and 25 commits.',
        'points at main | The sum | In six days, 33 rules: one made lighter, none taken away. On 1 December main stood still for 18.0 hours.',
      ],
    },
  },
  [FAST]: {
    'One note of the owner: a first part on main in 56 minutes': {
      about: 'The owner\'s word on what landed, 5 December: read at 18:49, a builder at 18:50, its first part on main at 19:45. That morning the old way took 8 hours 29 minutes.',
      steps: [
        'owner -> lead | One note | At 18:49 the owner has tried main and writes one note. The lead records it to the letter.',
        'lead -> builders | An order | At 18:50 an order of fourteen parts goes to one builder, before all new work.',
        'points at builders | First note | Eleven minutes in: a first note with a fork. No answer within ten minutes means: go on.',
        'builders -> line | A commit, told | Tests first, seen to fail. Each commit is told the minute it stands, rebased onto main\'s newest head.',
        'line -> check | The line | The lead picks the told commit onto main\'s head. Its tip goes to the one short check.',
        'check -> landing | Green | Green in about five minutes: 307 seconds at the median. The old checks took 214 minutes.',
        'landing -> main | On main | At 19:45 one command lands its first part, 56 minutes after the owner\'s note. Main only moves forward.',
        'main -> whats_new | The owner is told | The same command tells the owner: what to try, what was checked, what was not, what is known.',
        'points at sweep | After, not before | After the landing, never before: the whole browser suite sweeps main. What fails becomes a small piece.',
        'points at readers | Read after | A safety reader reads it: before the landing where work could be lost, else the minute it is on main.',
        'points at scouts | Large requests | A large request goes to scouts first: thirty minutes, and it comes back as a row of small landings.',
        'points at main | The figure | A finished commit now waits 17 minutes for main at the median. It was 5.9 hours.',
        'points at whats_new | The price | The price by 09:13 on 6 December: 28 readers\' pages said no; 17 corrections were written; no landing was undone.',
      ],
    },
    'A builder finds a loss; the cure lands in 25 minutes': {
      about: 'On 6 December a builder at work on something else finds that a kept run takes a drawing\'s movies away. The cure lands alone, 25 minutes after the builder said so.',
      steps: [
        'points at builders | Found on the way | At 08:07 a builder at work on something else notes: found on the way, not in my order, and grave.',
        'points at lead | The answer | At 08:12 the lead answers: the cure now, as a commit of its own, with a test that fails first.',
        'builders -> line | The cure, told | At 08:21 the commit is told: three files, five tests. The loss stood since 27 November.',
        'line -> check | Alone | At 08:26 the lead picks it alone into a line. The short check runs.',
        'check -> landing | Green | Green in 334 seconds.',
        'landing -> main | On main | At 08:32 it is on main, 34 seconds after the verdict: 25 minutes after the builder first said it.',
        'main -> whats_new | Said plainly | The owner\'s block says what cannot be mended: a file that lost its movies before does not get them back.',
        'points at readers | Everywhere else | At 09:05 the lead has a safety reader look for that loss elsewhere. It finds one more, cured by 10:42.',
      ],
    },
    'A reader says no after the landing; cured within the hour': {
      about: 'On 6 December a piece lands while a safety reader still reads it, and the reader says no. The lead writes a correction; the cure lands 53 minutes after the landing.',
      steps: [
        'line -> check | Two at once | At 04:02 a piece of the command line enters the short check. A safety reader began a minute before.',
        'check -> landing; fold: landing -> main | Landed | At 04:07 it is green, in 313 seconds. It lands before the reader has ended.',
        'main -> readers | No | At 04:19 the reader\'s first line is: no. No test held the rule for a server address.',
        'readers -> lead | The correction | At 04:26 the lead writes the correction into the landing\'s block: what is true, what is not, nothing is worse.',
        'lead -> builders | The cure, ordered | At 04:31 the lead decides the rule and gives the cure to a builder of that area.',
        'builders -> line; folds: line -> check, check -> landing, landing -> main | The cure | The cure goes the same short road: the line, a check of 298 seconds, the landing.',
        'main -> whats_new | Cured | At 05:00 it is cured, 53 minutes after the landing. The block now names the landing that cured it.',
      ],
    },
    'The lead\'s own mistake, and its correction': {
      about: 'On 6 December the lead lands a commit before its builder\'s answer has come: do not land it alone. The lead corrects itself, and a first cure lands 25 minutes later.',
      steps: [
        'points at builders | A commit, told | At 07:25 a builder tells a commit: an agent\'s program is handed its own key and no other agent\'s.',
        'points at lead | A question | At 07:27 the lead puts it into the next line and asks its builder what a person meets meanwhile.',
        'line -> check | The check | The line\'s check is green in 330 seconds.',
        'check -> landing; folds: landing -> main, main -> whats_new | Too soon | At 07:40 it lands, before the answer has come.',
        'points at builders | The answer | At 07:42 the answer comes: do not land it alone. For two set-ups the chat now says it cannot answer.',
        'points at whats_new | A fault of mine | At 07:49 the lead writes into the block: a correction, and a fault of mine. The owner gets a note.',
        'points at lead | A rule for itself | The third time, so now a rule: a commit a builder was asked about waits until the answer is read.',
        'points at main | A first cure | At 08:05 a one-line cure is on main, 25 minutes after the faulty landing. At 08:58 another landing turns it.',
      ],
    },
  },
}

/**
 * The steps of a story as rows: the connector travelled, by the keys of its two shapes (or the shape pointed
 * at), the title and the caption. A fold has no caption of its own: it is told in the row of the step before it.
 */
function told(id: Way, name: string): string[] {
  const { doc } = example(id)
  const rows: Array<{ where: string; folds: string[]; rest: string }> = []
  for (const step of story(id, name).steps) {
    const hops = step.hops.map((hop) => `${keyOf(doc.edges[hop.edge].source.nodeId)} -> ${keyOf(doc.edges[hop.edge].target.nodeId)}`)
    if (step.say === '') rows.at(-1)?.folds.push(...hops)
    else rows.push({ where: hops.join(', ') || `points at ${step.at ? keyOf(step.at.node) : 'nothing'}`, folds: [], rest: `${step.title ?? ''} | ${step.say}` })
  }
  return rows.map(({ where, folds, rest }) => `${where}${folds.length > 0 ? `; fold${folds.length > 1 ? 's' : ''}: ${folds.join(', ')}` : ''} | ${rest}`)
}

describe('the stories are told as written here, word for word', () => {
  it.each(BOTH_WAYS)('%s has these stories, in this order, each about what it says', (id) => {
    const own = factoryOf(example(id).doc).scenarios
    expect(own.map((one) => one.name)).toEqual(Object.keys(STORIES[id]))
    for (const one of own) expect(one.about, one.name).toBe(STORIES[id][one.name].about)
  })

  it.each(BOTH_WAYS)('%s: what each story is about is shown whole: the stage cuts none of it at its widest, and with 165 letters at the most the list of stories has room for it on its two lines', (id) => {
    const own = factoryOf(example(id).doc).scenarios
    expect(own.length).toBeGreaterThan(0)
    expect(own.filter((one) => captionCut(one.about) !== null || one.about.length > 165).map((one) => `${one.name}: ${one.about.length} letters`)).toEqual([])
  })

  it.each(BOTH_WAYS.flatMap((id) => Object.keys(STORIES[id]).map((name) => [id, name] as const)))('%s, "%s": every hop, title and caption, and no caption of more than twenty words', (id, name) => {
    expect(told(id, name)).toEqual(STORIES[id][name].steps)
    for (const step of story(id, name).steps) expect(step.say.split(/\s+/).length, step.say).toBeLessThanOrEqual(20)
  })
})

describe('the clocks of the two first stories', () => {
  it('the old night keeps its clock: 8 hours 29 minutes from the notes to main, within five minutes', () => {
    const night = took(lead(OLD, story(OLD, NIGHT)))
    expect(night).toBeGreaterThan(8 * HOUR + 24 * MINUTE)
    expect(night).toBeLessThan(8 * HOUR + 34 * MINUTE)
  })

  it('the note keeps its clock: 56 minutes from the note to main, within two minutes', () => {
    const note = took(lead(FAST, story(FAST, NOTE)))
    expect(note).toBeGreaterThan(54 * MINUTE)
    expect(note).toBeLessThan(58 * MINUTE)
  })
})

describe('the optimization, as relations', () => {
  it('the old night takes more than eight times as long as the note', () => {
    expect(took(lead(OLD, story(OLD, NIGHT)))).toBeGreaterThan(8 * took(lead(FAST, story(FAST, NOTE))))
  })

  it('building is under a fifth of the old night, and over four fifths of the note\'s hour', () => {
    const night = lead(OLD, story(OLD, NIGHT))
    const note = lead(FAST, story(FAST, NOTE))
    expect(workedAt(night, 'builders')).toBeGreaterThan(0)
    expect(workedAt(night, 'builders')).toBeLessThan(took(night) / 5)
    expect(workedAt(note, 'builders')).toBeGreaterThan((took(note) * 4) / 5)
  })

  it('the two old checks together are stored as more than forty times the short check', () => {
    const takes = (id: Way, key: string) => example(id).doc.nodes[`n_${key}`].factory?.takes ?? Number.NaN
    expect(takes(OLD, 'pre_check') + takes(OLD, 'long_check')).toBeGreaterThan(40 * takes(FAST, 'check'))
  })

  it('the built-in day on the old way has room, and little: its one piece of work is done in under 480 minutes and over 430', () => {
    // Whoever makes a station of the old way longer sees the room go: past eight hours the day ends with nothing done.
    const day = took(lead(OLD, BUILT_IN_SCENARIOS[0]))
    expect(day).toBeGreaterThan(430 * MINUTE)
    expect(day).toBeLessThan(480 * MINUTE)
  })
})

/** Every shape and connector of a document: of the main diagram and of each diagram inside. */
const itemsOf = (doc: ArchDocument) => [doc, ...Object.values(doc.diagrams ?? {})].flatMap((content) => [...Object.values(content.nodes), ...Object.values(content.edges)])

describe('the explanations: what a person reads when they ask', () => {
  const TABLES = { [OLD]: OLD_WAY_WORDS, [FAST]: FAST_LANE_WORDS }

  it.each([
    [OLD, 45, 45],
    [FAST, 41, 43],
  ] as const)('%s has %i explanations, shown by %i shapes and lines: each one of its table by the items it names, and no other item shows any', (id, explanations, showing) => {
    const { doc } = example(id)
    expect(TABLES[id]).toHaveLength(explanations)
    expect(Object.keys(doc.explanations ?? {})).toHaveLength(explanations)
    const shown = new Map(itemsOf(doc).filter((item) => item.explainedBy !== undefined).map((item) => [item.id, wordsOf(doc.explanations?.[item.explainedBy as string]?.blocks ?? [])]))
    expect(shown.size).toBe(showing)
    let named = 0
    for (const entry of TABLES[id]) {
      const scope = entry.in === undefined ? '' : `${entry.in}_`
      const ids = [...(entry.shapes ?? []).map((key) => `n_${scope}${key}`), ...(entry.links ?? []).map((key) => `e_${scope}${key}`)]
      named += ids.length
      for (const itemId of ids) for (const part of entry.says) for (const words of typeof part === 'string' ? [part] : [part.title, ...part.points]) expect(shown.get(itemId), itemId).toContain(words)
    }
    expect(named).toBe(showing)
  })

  /** Where the records say a thing otherwise than a first telling did: the shape that says it, and its words. */
  it.each([
    [OLD, 'n_lead', 'it alone lands on main.'],
    [OLD, 'n_builders', 'twelve builders went out at first on the last night, a thirteenth soon after, and fifteen more for fixes.'],
    [OLD, 'n_batch', 'a line of commits that a script picks in order into a checkout kept for that line.'],
    [OLD, 'n_batch', 'The drawing gathers eight pieces: the last landing\'s.'],
    [OLD, 'n_landing', 'Every push is forward only and under a lock that keeps two pushes apart, and every commit is authored as the owner.'],
    [OLD, 'n_seat_pipeline_builder', 'One or more runs of about 75 minutes.'],
    [FAST, 'n_whats_new', 'by 09:13 on 6 December 17 blocks carry one, and 5 name the landing that cured them.'],
    [FAST, 'n_lead', 'a small program that it writes and runs for almost every task that needs agents'],
    [FAST, 'n_readers', 'Read-only agents, an allowance of about 45 minutes, two side by side'],
    [FAST, 'n_landing', 'push under a lock that keeps two pushes apart; never forced.'],
    [FAST, 'n_landing', 'Since 6 December one more command then publishes main\'s tree, as one commit in a history of its own.'],
  ] as const)('%s, %s says: "%s"', (id, itemId, words) => {
    const { doc } = example(id)
    const item = itemsOf(doc).find((one) => one.id === itemId)
    expect(wordsOf(doc.explanations?.[item?.explainedBy ?? '']?.blocks ?? [])).toContain(words)
  })

  it.each(BOTH_WAYS)('%s: every shape and every line of the main diagram shows one, each of under 4,000 letters', (id) => {
    const { doc } = example(id)
    expect([...Object.values(doc.nodes), ...Object.values(doc.edges)].filter((item) => item.explainedBy === undefined).map((item) => item.id)).toEqual([])
    for (const explanation of Object.values(doc.explanations ?? {})) expect(wordsOf(explanation.blocks).length, explanation.id).toBeLessThan(4000)
  })

  it.each(BOTH_WAYS)('%s: two loads give the same ids, written from the keys of what shows them', (id) => {
    const again = loadSample(id, CLASSIC_THEME)
    expect(Object.keys(again?.explanations ?? {})).toEqual(Object.keys(example(id).doc.explanations ?? {}))
    expect(Object.keys(again?.explanations ?? {}).filter((key) => !key.startsWith('x_'))).toEqual([])
  })
})

describe('public words', () => {
  it.each(BOTH_WAYS)('%s: no label, caption, note or explanation holds a run of twelve digits, an "@", a path with a slash, or a number sign before a figure', (id) => {
    const { doc } = example(id)
    const words = [
      ...itemsOf(doc).map((item) => item.label),
      ...factoryOf(doc).scenarios.flatMap((one) => [one.name, one.about, ...one.starts.map((start) => start.label ?? ''), ...one.changes.map((change) => change.say ?? ''), ...one.steps.flatMap((step) => [step.say, step.title ?? '', step.notes ?? ''])]),
      ...Object.values(doc.explanations ?? {}).map((explanation) => wordsOf(explanation.blocks)),
    ]
    expect(words.length).toBeGreaterThan(80)
    expect(words.filter((text) => /\d{12}|@|\w\/\w|#\s?\d/.test(text))).toEqual([])
  })
})


describe('the three true stories of the fast lane', () => {
  /** The connectors the one piece of work travelled, in order, each by the keys of its two shapes. */
  const travelled = (run: FactoryRun): string[] => run.spans.filter((span) => span.kind === 'move').map((span) => keyOf(span.at))

  it('a reader\'s no goes round once: its piece of work comes to the Main branch twice and ends at "What is new", so the cure is a landing of its own', () => {
    const road = travelled(lead(FAST, story(FAST, 'A reader says no after the landing; cured within the hour')))
    expect(road.filter((line) => line === 'landing_to_main')).toHaveLength(2)
    expect(road.at(-1)).toBe('main_to_whats_new')
  })

  it.each([
    ['A builder finds a loss; the cure lands in 25 minutes', 25],
    ['A reader says no after the landing; cured within the hour', 59],
    ['The lead\'s own mistake, and its correction', 13],
  ] as const)('"%s" ends %i minutes after it starts, within two minutes', (name, minutes) => {
    const ended = took(lead(FAST, story(FAST, name)))
    expect(ended).toBeGreaterThan((minutes - 2) * MINUTE)
    expect(ended).toBeLessThan((minutes + 2) * MINUTE)
  })
})

