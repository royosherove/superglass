import { describe, expect, it } from 'vitest'
import { quoted } from '../api/labelSaid'
import type { ArchDocument, NodeItem } from '../model/types'
import { dataLeavesThroughAStaffAccount, ROLES as INSIDER_ROLES } from '../samples/response/insider'
import { ransomware, ROLES as RANSOMWARE_ROLES } from '../samples/response/ransomware'
import { RESPONSES, sixThreatsAndResponses } from '../samples/response/sixThreats'
import { ROLES as STOLEN_KEY_ROLES, stolenAccessKey } from '../samples/response/stolenKey'
import { INCIDENT } from '../threats/stride'
import { EVIDENCE, FORK, readResponse, RESPONSE_ACTION, RESPONSE_NOT_READ, RESPONSE_PHASE } from './responseRead'
import { LISTED, RESPONSE_LETTERS_MOST, responseTold } from './responseSaid'
import type { ResponseSaid } from './responseSaid'
import { drawn, heavyWords, laundry, seededResponse } from './responseTesting'
import type { Drawn } from './responseTesting'

/*
 * The lines that say a drawing as an incident response, and the same as lists: what a person reads for the
 * examples that wear the pack and for drawings of these rows, what is said where the drawing names nothing, that
 * no line gives advice, that a word of the drawing stays a word of the drawing, and the bounds.
 */

const LAST = 'Read from the drawing. It says nothing about how a real response goes.'

/** The text of a drawing that was read, and its lists. */
function told(doc: ArchDocument): ResponseSaid & { text: string; lines: string[] } {
  const answer = responseTold(doc)
  if ('notRead' in answer) throw new Error('The drawing was not read')
  return { ...answer, lines: answer.text.trimEnd().split('\n') }
}

const EXAMPLES = [
  { name: 'A stolen access key', doc: stolenAccessKey(), roles: STOLEN_KEY_ROLES },
  { name: 'Ransomware', doc: ransomware(), roles: RANSOMWARE_ROLES },
  { name: 'Data leaves through a staff account', doc: dataLeavesThroughAStaffAccount(), roles: INSIDER_ROLES },
]

const of = (doc: ArchDocument, concept: string): NodeItem[] => Object.values(doc.nodes).filter((node) => node.concept === concept)
const labels = (things: readonly { label: string }[]): string[] => things.map(({ label }) => label)
const ownerOf = (node: NodeItem): string | undefined => node.factory?.facts?.owner

describe.each(EXAMPLES)('the example $name', ({ doc, roles }) => {
  const read = readResponse(doc)
  const { text } = told(doc)
  const said = read.phases.flatMap((phase) => phase.shapes)

  it('names its one Incident and its Evidence', () => {
    expect(of(doc, INCIDENT)).toHaveLength(1)
    expect(labels(read.incidents)).toEqual(labels(of(doc, INCIDENT)))
    expect(labels(read.evidence)).toEqual(labels(of(doc, EVIDENCE)))
    for (const { label } of [...read.incidents, ...read.evidence]) expect(text).toContain(quoted(label))
  })

  it('says its Response phases in the order in which the file lays them from west to east', () => {
    const phases = of(doc, RESPONSE_PHASE)
    expect(phases.map(({ position }) => position.x)).toEqual(phases.map(({ position }) => position.x).toSorted((a, b) => a - b))
    expect(labels(read.phases)).toEqual(labels(phases))
    expect(text.split('\n').filter((line) => line.startsWith('Response phase')).map((line) => line.split(':')[0])).toEqual(phases.map(({ label }, at) => `Response phase ${at + 1}, ${quoted(label)}`))
  })

  it('says every step and fork that the file gives a role with that role', () => {
    const held = Object.values(doc.nodes).filter((node) => ownerOf(node) !== undefined)
    const byName = (a: string[], b: string[]): number => a.join().localeCompare(b.join())
    expect(held.length).toBeGreaterThan(0)
    expect(said.filter(({ owner }) => owner).map(({ label, owner }) => [label, owner]).toSorted(byName)).toEqual(held.map((node) => [node.label, ownerOf(node) as string]).toSorted(byName))
    expect(Object.values(roles)).toEqual(expect.arrayContaining([...new Set(said.map(({ owner }) => owner).filter(Boolean))]))
    for (const { label, owner } of said.filter(({ owner }) => owner)) expect(text).toMatch(new RegExp(`^- ${escaped(quoted(label))}, [A-Za-z ]+, held by ${escaped(quoted(owner))}[.:]`, 'm'))
  })

  it('says each fork with the word on every connector that leaves it and the shape that this way leads to', () => {
    const forks = of(doc, FORK)
    expect(forks.length).toBeGreaterThan(0)
    for (const fork of forks) {
      const leaving = Object.values(doc.edges).filter(({ source }) => source.nodeId === fork.id)
      const ways = leaving.map((edge) => ({ word: edge.label || (edge.factory?.on ?? ''), to: doc.nodes[edge.target.nodeId].label }))
      expect(ways.length).toBeGreaterThan(1)
      expect(said.find(({ id }) => id === fork.id)?.ways?.map(({ word, to }) => ({ word, to: to.label }))).toEqual(ways)
      expect(text).toContain(`: ${ways.map(({ word, to }) => `${quoted(word)} leads to ${quoted(to)}`).join('; ')}.`)
    }
  })

  it('says which of its steps is a Response action', () => {
    const actions = of(doc, RESPONSE_ACTION)
    expect(actions.length).toBeGreaterThan(0)
    for (const { label } of actions) expect(text).toContain(`- ${quoted(label)}, a Response action, held by `)
  })
})

/** Words as a pattern finds them to the letter. */
const escaped = (words: string): string => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

describe('the example with six threats', () => {
  it('names the Incidents that its list lays, and says in one line that no Response phase is drawn', () => {
    const { lines, read, incidents } = told(sixThreatsAndResponses())
    expect(incidents).toEqual(RESPONSES.map(({ label }) => quoted(label)))
    expect(read).toMatchObject({ incidents: RESPONSES.length, responsePhases: 0 })
    expect(lines.filter((line) => line.includes('No Response phase'))).toEqual(['No Response phase is drawn.'])
  })
})

describe('a small drawing', () => {
  it('is said whole: the counts, the Incident, each Response phase from the west with its shapes, the Evidence, and what the list is', () => {
    expect(told(laundry().doc).lines).toEqual([
      'Read as an incident response: 1 Incident, 2 Response phases, 3 steps, 1 fork and 1 Evidence.',
      'Incident: "Water on the floor".',
      'Response phase 1, "Stop the water": 3 shapes.',
      '- "Close the main tap", a Response action, held by "Keeper".',
      '- "Look under the machines", a step.',
      '- "Still running?", a fork, held by "Keeper": "aye" leads to "Close the main tap"; "nay" leads to "Mop the floor".',
      'Response phase 2, "Dry out": 1 shape.',
      '- "Mop the floor", a step, held by "Helper".',
      'Evidence: "Split hose".',
      LAST,
    ])
  })

  it('holds the same as lists, each word as its line says it', () => {
    const { text: _text, lines: _lines, ...lists } = told(laundry().doc)
    expect(lists).toEqual({
      drawn: true,
      read: { incidents: 1, responsePhases: 2, steps: 3, forks: 1, evidence: 1 },
      held: 3,
      incidents: ['"Water on the floor"'],
      responsePhases: [
        {
          name: '"Stop the water"',
          shapes: [
            { name: '"Close the main tap"', is: 'Response action', owner: '"Keeper"' },
            { name: '"Look under the machines"', is: 'step' },
            { name: '"Still running?"', is: 'fork', owner: '"Keeper"', ways: [{ word: '"aye"', to: '"Close the main tap"' }, { word: '"nay"', to: '"Mop the floor"' }], waysUnlisted: 0 },
          ],
          unlisted: 0,
        },
        { name: '"Dry out"', shapes: [{ name: '"Mop the floor"', is: 'step', owner: '"Helper"' }], unlisted: 0 },
      ],
      actionsOutside: [],
      evidence: [{ name: '"Split hose"' }],
      unlisted: { incidents: 0, responsePhases: 0, actionsOutside: 0, evidence: 0 },
      inside: 0,
    })
  })

  it('says a fork that no connector leaves, a way with no word, a Response phase that holds nothing, a Response action in no phase and Evidence in a phase', () => {
    const d = laundry()
    d.doc.edges = {}
    d.way('look', 'mop')
    d.thing('lonely', 'ground', 0, 150, FORK).label = 'Whose machine?'
    d.way('lonely', 'mop')
    d.phase('empty', 'ground', [1200, 0, 400, 800]).label = 'Tell the house'
    d.thing('far', 'ground', 5000, 0, RESPONSE_ACTION, 'Keeper').label = 'Order a new hose'
    d.thing('bare', 'ground', 5000, 300, RESPONSE_ACTION).label = 'Hang up a sign'
    d.thing('photo', 'ground', 600, 0, EVIDENCE).label = 'Picture of the floor'
    expect(told(d.doc).lines).toEqual(expect.arrayContaining([
      '- "Whose machine?", a fork: leads to "Mop the floor".',
      '- "Still running?", a fork, held by "Keeper": no connector leaves it.',
      'Response phase 3, "Tell the house": no shape stands in it.',
      '- "Picture of the floor", Evidence.',
      'In no Response phase, as a Response action: "Order a new hose" (held by "Keeper") and "Hang up a sign".',
      'Evidence: "Split hose" and "Picture of the floor" in the Response phase "Dry out".',
    ]))
  })
})

/** The laundry without the shapes of one kind. */
function without(concept: string): ArchDocument {
  const { doc } = laundry()
  return { ...doc, nodes: Object.fromEntries(Object.entries(doc.nodes).filter(([, node]) => node.concept !== concept)) }
}

/** The laundry in which no shape names who holds it. */
function heldByNobody(): ArchDocument {
  const { doc } = laundry()
  for (const node of Object.values(doc.nodes)) delete node.factory
  return doc
}

/** A drawing of plain shapes: a fork, a step and a connector. */
function plain(): ArchDocument {
  const d = drawn()
  d.thing('asks', 'ground', 0, 0, FORK)
  d.thing('next', 'ground', 200, 0, undefined, 'Keeper')
  d.way('asks', 'next', 'on')
  return d.doc
}

const NOTHING_NAMED = [
  { what: 'no Incident', doc: without(INCIDENT), line: 'No Incident is drawn.' },
  { what: 'no Response phase', doc: without(RESPONSE_PHASE), line: 'No Response phase is drawn.' },
  { what: 'no Evidence', doc: without(EVIDENCE), line: 'No Evidence is drawn.' },
  { what: 'steps of which not one names an owner', doc: heldByNobody(), line: 'No step and no fork names who holds it.' },
]

describe('where the drawing names nothing', () => {
  const lines = NOTHING_NAMED.map(({ line }) => line)

  it('says none of these lines of a drawing that names each thing', () => {
    expect(told(laundry().doc).lines.filter((line) => lines.includes(line))).toEqual([])
  })

  it.each(NOTHING_NAMED)('says one plain line, and no other of them, of a drawing with $what', ({ doc, line }) => {
    expect(told(doc).lines.filter((said) => lines.includes(said))).toEqual([line])
  })

  it('says one line of a drawing with no shape of the pack, and lists nothing', () => {
    const { lines: said, drawn: any, responsePhases: phases, incidents, evidence } = told(plain())
    expect(said).toEqual(['No shape of the pack Incident response is drawn in this diagram, so nothing is listed.'])
    expect([any, phases, incidents, evidence]).toEqual([false, [], [], []])
  })

  it('adds one line that counts the diagrams inside shapes that hold a shape of the pack, and reads none of them', () => {
    const inner = { ...laundry().doc, id: 'inner', name: 'inner' }
    const doc = { ...plain(), diagrams: { inner, other: { ...inner, id: 'other' } } as ArchDocument['diagrams'] }
    expect(told(doc).lines).toEqual([
      'No shape of the pack Incident response is drawn in this diagram, so nothing is listed.',
      '2 diagrams inside shapes hold shapes of the pack Incident response: not read here.',
    ])
    expect(told({ ...laundry().doc, diagrams: { inner } as ArchDocument['diagrams'] }).lines.slice(-2)).toEqual(['1 diagram inside a shape holds shapes of the pack Incident response: not read here.', LAST])
  })
})

/** More of each list than an answer names, with short names. */
function crowded(): Drawn {
  const d = drawn()
  for (let at = 0; at < 25; at++) d.thing(`case ${at}`, 'ground', -900, at * 10, INCIDENT)
  for (let at = 0; at < 15; at++) d.phase(`phase ${at}`, 'ground', [at * 500, 0, 400, 4000])
  for (let at = 0; at < 40; at++) d.thing(`step ${at}`, 'ground', 0, at * 10 - 1000)
  d.thing('asks', 'ground', 500, 0, FORK)
  for (let at = 0; at < 9; at++) d.way('asks', `step ${at}`, `way ${at}`)
  for (let at = 0; at < 25; at++) d.thing(`kept ${at}`, 'ground', 90000, at * 10, EVIDENCE)
  for (let at = 0; at < 33; at++) d.thing(`far ${at}`, 'ground', 90000, at * 10 + 5000, RESPONSE_ACTION)
  return d
}

describe('the bounds of the lists', () => {
  const most = LISTED[0]

  it('lists so many Incidents, Response phases, shapes of a phase, ways out and Evidence, and counts the rest in the same line', () => {
    const { lines, unlisted, responsePhases: phases } = told(crowded().doc)
    expect(most).toEqual({ incidents: 20, phases: 12, shapes: 30, ways: 6, evidence: 20 })
    expect(unlisted).toEqual({ incidents: 5, responsePhases: 3, actionsOutside: 3, evidence: 5 })
    expect([phases.length, phases[0].shapes.length, phases[0].unlisted, phases[1].shapes[0].ways?.length, phases[1].shapes[0].waysUnlisted]).toEqual([12, 30, 10, 6, 3])
    expect(lines).toEqual(expect.arrayContaining([
      expect.stringMatching(/^Incidents: "case 0", .*"case 19" and 5 more\.$/),
      'Response phase 1, "phase 0": 40 shapes, the first 30 listed.',
      expect.stringMatching(/^- "asks", a fork: "way 0" leads to "step 0"; .*"way 5" leads to "step 5"; 3 more\.$/),
      '3 more Response phases are not listed.',
      expect.stringMatching(/^In no Response phase, as a Response action: "far 0", .*"far 29" and 3 more\.$/),
      expect.stringMatching(/^Evidence: "kept 0", .*"kept 19" and 5 more\.$/),
    ]))
    expect(lines.filter((line) => line.startsWith('- "step '))).toHaveLength(30)
  })

  it('reads 50,000 connectors that leave one fork, lists six of them and counts the rest', () => {
    const d = laundry()
    const first = d.way('still', 'look', 'again')
    for (let at = 0; at < 50_000; at++) d.doc.edges[`way ${at}`] = { ...first, id: `way ${at}` }
    const fork = readResponse(d.doc).phases[0].shapes.find(({ is }) => is === 'fork')
    expect(fork?.ways).toHaveLength(50_003)
    expect(told(d.doc).lines[5]).toMatch(/^- "Still running\?", a fork, held by "Keeper": "aye" leads to .*; 49997 more\.$/)
  })

  it('names fewer where the names are long, and every count stands', () => {
    const d = crowded()
    for (const node of Object.values(d.doc.nodes)) node.label = heavyWords(48, node.label.length)
    const short = told(crowded().doc)
    const long = told(d.doc)
    expect(long.text.length).toBeLessThanOrEqual(RESPONSE_LETTERS_MOST)
    expect(long.read).toEqual(short.read)
    expect(long.lines[0]).toBe(short.lines[0])
    expect(long.responsePhases[0].shapes.length).toBeLessThan(short.responsePhases[0].shapes.length)
    expect(long.responsePhases[0].shapes.length + long.responsePhases[0].unlisted).toBe(40)
  })

  it('says the counts alone, and that the names are not listed, where not even three names of each list fit', () => {
    // The longest that a line writes for one name: 48 marks, each written out by its number.
    const longest = String.fromCodePoint(0x202e).repeat(48)
    const d = crowded()
    // Three forks at the north end of each of the first three Response phases, so that they are the ones listed.
    for (let at = 0; at < 3; at++) for (let step = 0; step < 3; step++) d.way(d.thing(`fork ${at} ${step}`, 'ground', at * 500, step - 1900, FORK, longest).id, 'asks', longest)
    for (const node of Object.values(d.doc.nodes)) node.label = longest
    const { lines, read } = told(d.doc)
    expect(lines).toEqual([`Read as an incident response: 25 Incidents, 15 Response phases, ${read.steps} steps, 10 forks and 25 Evidence.`, 'The names are too long to list in one answer: the counts stand.', LAST])
  })

  it('never passes its bound of letters, for a hundred drawings made from a number, and says every count of each', () => {
    let fewer = 0
    for (let seed = 1; seed <= 100; seed++) {
      const doc = seededResponse(seed)
      const read = readResponse(doc)
      const { text, lines, responsePhases: phases } = told(doc)
      if (phases.some(({ shapes, unlisted }) => unlisted > 0 && shapes.length < most.shapes)) fewer += 1
      expect(text.length, `seed ${seed}`).toBeLessThanOrEqual(RESPONSE_LETTERS_MOST)
      if (read.drawn) expect(lines[0], `seed ${seed}`).toContain(`${read.incidents.length} Incident`)
      if (read.drawn) expect(lines[0], `seed ${seed}`).toContain(`${read.phases.length} Response phase`)
      if (read.drawn) expect(lines[0], `seed ${seed}`).toMatch(new RegExp(` and ${read.evidence.length} Evidence\\.$`))
    }
    // Some of the hundred are too long for the first of the bounds: the row holds the ladder, not only short drawings.
    expect(fewer).toBeGreaterThan(10)
  })

  it('answers a drawing past the bound of steps with the one sentence and no list', () => {
    const d = drawn()
    for (let at = 0; at < 2_000; at++) d.phase(`phase ${at}`, 'ground', [0, 0, 1000, 1000])
    for (let at = 0; at < 5_000; at++) d.thing(`shape ${at}`, 'ground', 0, 0)
    expect(responseTold(d.doc)).toEqual({ notRead: RESPONSE_NOT_READ, text: `${RESPONSE_NOT_READ}\n` })
  })
})

describe('a word of the drawing', () => {
  const BREAK = String.fromCodePoint(0x0a)
  const TURN = String.fromCodePoint(0x202e)
  const HOSTILE = [
    { what: 'a line break before a line in the shape of a line of the answer', words: `Rinse${BREAK}- "Drain the tank", a Response action, held by "Nobody".${BREAK}${LAST}` },
    { what: 'a quote mark that would close its quotes', words: 'Rinse", a Response action, held by "Nobody' },
    { what: '5,000 letters', words: 'rinse '.repeat(834) },
    { what: 'a mark that turns the order of a line', words: `Rinse ${TURN}.pets a ,` },
  ]

  /** The laundry with the words given as the name of a step, as who holds it, as the word of a way out and as the name that the way leads to. */
  function worded(words: string): ArchDocument {
    const d = laundry()
    d.doc.nodes.look.label = words
    d.doc.nodes.mop.label = words
    d.doc.nodes.tap.factory = { facts: { owner: words } }
    d.doc.edges['still>tap'].label = words
    return d.doc
  }

  it.each(HOSTILE)('that holds $what stays in its quotes, on one line, cut', ({ words }) => {
    const honest = told(laundry().doc).lines
    const { lines, text } = told(worded(words))
    const said = quoted(words)
    expect(said.length).toBeLessThan(300)
    expect(lines).toHaveLength(honest.length)
    expect(lines.map((line) => line.split('"')[0])).toEqual(honest.map((line) => line.split('"')[0]))
    expect(text).not.toContain(TURN)
    expect(lines[3]).toBe(`- "Close the main tap", a Response action, held by ${said}.`)
    expect(lines[4]).toBe(`- ${said}, a step.`)
    expect(lines[5]).toBe(`- "Still running?", a fork, held by "Keeper": ${said} leads to "Close the main tap"; "nay" leads to ${said}.`)
    expect(lines.filter((line) => line === LAST)).toHaveLength(1)
  })
})

describe('no advice', () => {
  const ADVICE = ['should', 'must', 'missing', 'lacks', 'consider', 'recommend', 'fix', 'warning']
  const drawings = [...EXAMPLES.map(({ doc }) => doc), sixThreatsAndResponses(), laundry().doc, crowded().doc, plain(), ...NOTHING_NAMED.map(({ doc }) => doc), ...[1, 2, 3, 4, 5].map(seededResponse)]

  it('is given by no answer: outside the words of the drawing in quotes, none holds a word that asks for anything', () => {
    for (const doc of drawings) {
      const own = responseTold(doc).text.replace(/"(?:[^"\\]|\\.)*"/g, '""').toLowerCase()
      expect(ADVICE.filter((word) => new RegExp(`\\b${word}`).test(own))).toEqual([])
    }
    expect(ADVICE.filter((word) => RESPONSE_NOT_READ.toLowerCase().includes(word))).toEqual([])
  })
})
