import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { selectionColor } from '../../model/colors'
import { conceptById } from '../../model/defaults'
import type { ArchDocument, ID, StationId } from '../../model/types'
import { loadSample } from '../../samples'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import type { FactoryLens } from '../../store/uiStore'
import { adviseFactory, fixesFor } from '../advice'
import { readFactory } from '../engine'
import type { FactoryGraph, Station } from '../engine'
import { doorway } from '../engine/testcases'
import { factoryDoc } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { askedAt, isRecord, isStore, leavesRecord, LENSES, readLens } from './index'
import { asksInto } from './people'
import type { LensGroup, LensReading } from './index'
import { itByTheClock } from '../../testing/time'

/**
 * What each of the five lenses that read a drawing reads (docs/design/ai-factory-spec.md, 2.7 and 6.1): on the
 * reference ("Agent platform 2027", through `readFactory`), on "Ticket to merged pull request", inside a shape,
 * and on drawings small enough to read.
 *
 * The snapshots of the reference are of the drawing of 7.4 A, which `spec-samples-the-reference` landed in this
 * wave (51 shapes; the first test of that group holds the connectors the lenses read to 7.4's table). They are
 * the groups by the names of their shapes, the lit connectors and the sentences: a change to that drawing shows
 * in them, and they are then written again (`npx vitest run src/factory/lenses -u`) and read. The tests "by rule"
 * hold for any drawing of the reference.
 */

const READING: readonly FactoryLens[] = ['by', 'memory', 'unattended', 'record', 'people']

function read(lens: FactoryLens, doc: ArchDocument, graph: FactoryGraph, scope: StationId = ''): LensReading {
  const reading = readLens(lens, doc, graph, null, scope)
  if (!reading) throw new Error(`the lens ${lens} reads nothing`)
  return reading
}

function groupOf(reading: LensReading, id: string): LensGroup {
  const found = reading.groups.find((one) => one.id === id)
  if (!found) throw new Error(`no group ${id} under ${reading.lens}`)
  return found
}

/** The names of a group's shapes on the stage, as written on them. */
function names(doc: ArchDocument, group: LensGroup): string[] {
  return group.nodes.map((id) => doc.nodes[id].label.replace(/\s+/g, ' '))
}

/** The connectors of a group, as "From > To". */
function hops(doc: ArchDocument, group: LensGroup): string[] {
  return group.edges.map((id) => `${doc.nodes[doc.edges[id].source.nodeId].label} > ${doc.nodes[doc.edges[id].target.nodeId].label}`.replace(/\s+/g, ' '))
}

function drawn(shapes: ReadonlyArray<ShapeSpec & { concept?: string }>, connectors: readonly ConnectorSpec[], inner?: Parameters<typeof factoryDoc>[2]): { doc: ArchDocument; graph: FactoryGraph } {
  const doc = factoryDoc(
    shapes.map(({ concept: _concept, ...shape }) => shape),
    connectors,
    inner,
  )
  for (const shape of shapes) if (shape.concept) doc.nodes[shape.id].concept = shape.concept
  return { doc, graph: readFactory(doc) }
}

const onStage = (graph: FactoryGraph, scope: StationId = ''): Station[] => [...graph.stations.values()].filter((s) => (s.parent ?? '') === scope)

/* ------------------------------------------------------------ the five readings */

describe('readLens: which lenses read the drawing', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)

  it('gives a reading for the lenses that read the drawing and null for those that only print on shapes', () => {
    for (const lens of LENSES) {
      const reading = readLens(lens.id, doc, graph, null, '')
      // What "Teams" reads is held where it is written (src/factory/teams/lens.test.ts).
      if (READING.includes(lens.id) || lens.id === 'teams') expect(reading?.lens, lens.id).toBe(lens.id)
      else expect(reading, lens.id).toBeNull()
    }
  })

  it('gives each group its colour of 2.7, and says which lenses make the rest step back', () => {
    const table = READING.map((lens) => {
      const reading = read(lens, doc, graph)
      return `${lens}${reading.focus ? ' (the rest steps back)' : ''}: ${reading.groups.map((one) => `${one.id} ${one.color}`).join(', ')}`
    })
    expect(table).toEqual([
      'by: agent #8f7df2, code #45b6ff, person #ff7eb6, system #8a94a6',
      'memory (the rest steps back): stores #7fd6e8, reads #7fd6e8, writes #3d6dff',
      'unattended: itself #45b6ff, asks #1fc8b8, person #ff7eb6',
      'record (the rest steps back): leaves #2fc55e, records #8a94a6',
      'people (the rest steps back): people #ff7eb6, asked #ff8a3d, askers #1fc8b8',
    ])
  })

  it('rings no group in the colour of the selection, on a dark diagram (amber) or on a light one', () => {
    // "Where they are asked" was amber #ffb627: on the reference five ringed shapes read as selected.
    const selection = [selectionColor('#0f2440'), selectionColor('#f3f5f9')]
    expect(selection).toEqual(['#ffb627', '#1f55e0'])
    for (const lens of READING) for (const one of read(lens, doc, graph).groups) expect(selection, `${lens}/${one.id}`).not.toContain(one.color)
    expect(groupOf(read('people', doc, graph), 'asked').color).toBe('#ff8a3d')
  })

  it('names only shapes and connectors of the diagram on the stage, each once in a group', () => {
    for (const lens of READING) {
      for (const one of read(lens, doc, graph).groups) {
        for (const id of one.nodes) expect(doc.nodes[id], `${lens}/${one.id}: ${id}`).toBeDefined()
        for (const id of one.edges) expect(doc.edges[id], `${lens}/${one.id}: ${id}`).toBeDefined()
        expect(new Set(one.nodes).size).toBe(one.nodes.length)
        expect(new Set(one.edges).size).toBe(one.edges.length)
        expect(one.count).toBeGreaterThanOrEqual(one.nodes.length)
      }
    }
  })

  it('says one or two sentences under every lens, each ending with a full stop', () => {
    for (const lens of READING) {
      const { says, found } = read(lens, doc, graph)
      expect(says.length, lens).toBeGreaterThanOrEqual(lens === 'memory' ? 0 : 1)
      expect(says.length, lens).toBeLessThanOrEqual(2)
      for (const say of [...says, ...found.map((line) => line.say)]) expect(say, lens).toMatch(/^[A-Z0-9].*\.$/)
    }
  })
})

describe('the reference, by rule (holds for any drawing of it)', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)
  const here = onStage(graph)
  const idsOf = (stations: readonly Station[]): ID[] => stations.map((s) => s.nodeId).sort()
  const called = (label: string): Station => {
    const found = here.find((s) => s.label === label)
    if (!found) throw new Error(`the reference has no shape "${label}"`)
    return found
  }

  it('every shape worked by a person is in People, under "Who does the work" and under "People"', () => {
    const people = idsOf(here.filter((s) => s.role !== 'none' && s.by === 'person'))
    expect(people.length).toBeGreaterThan(0)
    expect([...groupOf(read('by', doc, graph), 'person').nodes].sort()).toEqual(people)
    expect([...groupOf(read('people', doc, graph), 'people').nodes].sort()).toEqual(people)
    expect(names(doc, groupOf(read('people', doc, graph), 'people'))).toContain('Reviewer')
  })

  it('every shape that takes part is in one group of "Who does the work" and one of "What runs by itself"', () => {
    const taking = idsOf(here.filter((s) => s.role !== 'none'))
    for (const lens of ['by', 'unattended'] as const) {
      const all = read(lens, doc, graph).groups.flatMap((one) => one.nodes)
      expect([...all].sort(), lens).toEqual(taking)
    }
  })

  it('every store is in Stores: the shapes of the family Context that take part, the session, the secrets, the checkpoint', () => {
    const stores = here.filter(isStore)
    expect([...groupOf(read('memory', doc, graph), 'stores').nodes].sort()).toEqual(idsOf(stores))
    expect(stores.map((s) => s.concept)).toEqual(expect.arrayContaining(['folder', 'agent-session', 'secret', 'checkpoint']))
    for (const store of stores) expect(store.family === 'Context' || ['agent-session', 'secret', 'checkpoint'].includes(store.concept ?? ''), store.label).toBe(true)
    expect(isStore(called('Client files'))).toBe(true)
  })

  it('Agent console, Traces, Audit log and Budget are Records, and a record is in Records only', () => {
    const reading = read('record', doc, graph)
    const records = groupOf(reading, 'records')
    expect(names(doc, records)).toEqual(expect.arrayContaining(['Agent console', 'Traces', 'Audit log', 'Budget']))
    expect([...records.nodes].sort()).toEqual(idsOf(here.filter(isRecord)))
    const leaves = groupOf(reading, 'leaves')
    for (const id of records.nodes) expect(leaves.nodes).not.toContain(id)
    expect([...leaves.nodes].sort()).toEqual(idsOf(here.filter((s) => leavesRecord(s, graph))))
    // The reference draws its trace through the session (connectors 29 and 30): the agent that writes its session
    // leaves a record, and the session is the record, not a shape that leaves one.
    expect(names(doc, leaves)).toContain('Lead agent')
    expect(names(doc, records)).toContain('Session')
    expect(names(doc, leaves)).not.toContain('Session')
  })

  it('the record stands down one side (7.4 A): Agent console, Traces, Audit log and Budget on one column, at the east end of their layers', () => {
    const records = ['Agent console', 'Traces', 'Audit log', 'Budget'].map((label) => doc.nodes[called(label).nodeId])
    expect(new Set(records.map((node) => node.position.x)).size).toBe(1)
    for (const record of records) {
      // Nothing that takes part stands east of the record on its own layer: the lens lights that side.
      const beside = here.filter((s) => s.role !== 'none' && doc.nodes[s.nodeId].layerId === record.layerId && s.nodeId !== record.id)
      for (const other of beside) expect(doc.nodes[other.nodeId].position.x, `${other.label} beside ${record.label}`).toBeLessThanOrEqual(record.position.x)
    }
  })

  it('the inbox is where people are asked, and a shape is in one group of "People" at most', () => {
    const reading = read('people', doc, graph)
    expect(names(doc, groupOf(reading, 'asked'))).toContain('Inbox')
    expect(askedAt(called('Inbox'), graph)).toBe('inbox')
    const all = reading.groups.flatMap((one) => one.nodes)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('the reference, as 7.4 A draws it: what each lens reads, by the names of its shapes', () => {
  const doc = agentPlatform()
  const graph = readFactory(doc)

  it('is the drawing of 7.4 A where the lenses read it: 51 shapes, and the connectors 15, 22, 28 to 34, 44 and 51 to 53', () => {
    expect(Object.keys(doc.nodes)).toHaveLength(51)
    const drawnAs = (from: string, to: string): string => {
      const found = [...graph.links.values()].filter((link) => graph.stations.get(link.from)?.label === from && graph.stations.get(link.to)?.label === to)
      return found.map((link) => `${link.role}${link.role === 'call' ? ` ${link.carries}` : ''}`).join(' | ')
    }
    expect({
      15: drawnAs('Classify documents', 'Access policy'),
      22: drawnAs('Reviewer approves', 'Inbox'),
      28: drawnAs('Filing system', 'Audit log'),
      29: drawnAs('Lead agent', 'Session'),
      30: drawnAs('Session', 'Traces'),
      31: drawnAs('Lead agent', 'Post to conversation'),
      32: drawnAs('Post to conversation', 'Conversation'),
      33: drawnAs('Lead agent', 'Ask a person'),
      34: drawnAs('Ask a person', 'Inbox'),
      44: drawnAs('Mail agent', 'Access policy'),
      51: drawnAs('Access policy', 'Client files'),
      52: drawnAs('Access policy', 'Secrets'),
      53: drawnAs('Agent console', 'Session'),
    }).toMatchObject({ 15: 'call context', 22: 'call approval', 28: 'call trace', 29: 'call trace', 30: 'call trace', 44: 'call context', 53: 'link' })
    for (const hop of [
      ['Lead agent', 'Post to conversation'],
      ['Post to conversation', 'Conversation'],
      ['Lead agent', 'Ask a person'],
      ['Ask a person', 'Inbox'],
      ['Access policy', 'Client files'],
      ['Access policy', 'Secrets'],
    ]) expect(drawnAs(hop[0], hop[1]), hop.join(' => ')).toMatch(/^call /)
  })
  const shown = (lens: FactoryLens): unknown => {
    const reading = read(lens, doc, graph)
    return {
      groups: reading.groups.map((one) => `${one.name} [${one.count}]: ${names(doc, one).join(', ')}`),
      connectors: reading.groups.filter((one) => one.edges.length > 0).map((one) => `${one.id}: ${hops(doc, one).join('; ')}`),
      says: reading.says,
      found: reading.found,
    }
  }

  it('who does the work', () => {
    expect(shown('by')).toMatchInlineSnapshot(`
      {
        "connectors": [],
        "found": [],
        "groups": [
          "Agents [7]: Classify documents, Explain exceptions, Lead agent, Swarm, Mail agent, Post to conversation, Ask a person",
          "Code [9]: Listener, Filter, Batch, Fetch ledgers, Wait for documents, Reconcile, Reviewer approves, File and notify, Access policy",
          "People [2]: Partner, Reviewer",
          "Systems [21]: Conversation, Inbox, Review app, Client app, Month-end, Mail stream, Monitor, Session, Task board, LLM gateway, AWS Bedrock, Tool gateway, Tools, Traces, Secrets, Client files, Audit log, Checkpoint, Cloud computers, Ledger system, Filing system",
        ],
        "says": [
          "People stand at Partner and Reviewer.",
        ],
      }
    `)
  })

  it('memory and context', () => {
    expect(shown('memory')).toMatchInlineSnapshot(`
      {
        "connectors": [
          "reads: Agent console > Session; Access policy > Secrets; Access policy > Client files; Swarm > Checkpoint; Checkpoint > Cloud computers",
          "writes: Lead agent > Session",
        ],
        "found": [],
        "groups": [
          "Stores [4]: Session, Secrets, Client files, Checkpoint",
          "Read by 4 shapes [4]: Agent console, Swarm, Access policy, Cloud computers",
          "Written by 1 shape [1]: Lead agent",
        ],
        "says": [],
      }
    `)
  })

  it('what runs by itself', () => {
    expect(shown('unattended')).toMatchInlineSnapshot(`
      {
        "connectors": [],
        "found": [],
        "groups": [
          "Runs by itself [33]: Conversation, Inbox, Review app, Client app, Month-end, Mail stream, Listener, Filter, Batch, Monitor, Fetch ledgers, Wait for documents, Classify documents, Reconcile, Explain exceptions, File and notify, Session, Task board, Swarm, Post to conversation, LLM gateway, AWS Bedrock, Tool gateway, Tools, Traces, Secrets, Access policy, Client files, Audit log, Checkpoint, Cloud computers, Ledger system, Filing system",
          "Asks a person [4]: Reviewer approves, Lead agent, Mail agent, Ask a person",
          "A person [2]: Partner, Reviewer",
        ],
        "says": [
          "File and notify is reached only through Reviewer approves, which asks a person.",
          "Swarm is reached only through Lead agent, which can ask a person.",
        ],
      }
    `)
  })

  it('what leaves a record', () => {
    expect(shown('record')).toMatchInlineSnapshot(`
      {
        "connectors": [
          "leaves: Lead agent > Session; Filing system > Audit log",
        ],
        "found": [],
        "groups": [
          "Leaves a record [2]: Lead agent, Filing system",
          "Records [5]: Agent console, Session, Traces, Audit log, Budget",
        ],
        "says": [
          "1 of 7 agents leaves a record.",
          "Classify documents, Explain exceptions, Swarm, Mail agent, Post to conversation and 1 more leave none: select one, press /, type connect to Agent console and press Enter.",
        ],
      }
    `)
  })

  it('people', () => {
    expect(shown('people')).toMatchInlineSnapshot(`
      {
        "connectors": [],
        "found": [],
        "groups": [
          "People [2]: Partner, Reviewer",
          "Where they are asked [5]: Conversation, Inbox, Review app, Client app, Reviewer approves",
          "Who asks them [3]: Lead agent, Mail agent, Ask a person",
        ],
        "says": [
          "Reviewer is asked at Inbox.",
          "Lead agent, Mail agent and Ask a person ask a person.",
        ],
      }
    `)
  })
})

describe('"Ticket to merged pull request"', () => {
  const doc = loadSample('ticket-to-pull-request') as ArchDocument
  const graph = readFactory(doc)

  it('says of each lens what is true of it', () => {
    expect(Object.fromEntries(READING.map((lens) => [lens, { says: read(lens, doc, graph).says, found: read(lens, doc, graph).found }]))).toMatchInlineSnapshot(`
      {
        "by": {
          "found": [],
          "says": [
            "People stand at Reviewer.",
          ],
        },
        "memory": {
          "found": [],
          "says": [],
        },
        "people": {
          "found": [],
          "says": [
            "People read Conversation.",
            "Work is handed to Reviewer.",
          ],
        },
        "record": {
          "found": [],
          "says": [
            "Nothing here keeps a record of what the agents do.",
            "A connector from a shape to a record makes it leave one: select the shape, press /, type Traces and press Enter.",
          ],
        },
        "unattended": {
          "found": [],
          "says": [
            "Main branch is reached only through Reviewer.",
          ],
        },
      }
    `)
  })

  it('has its groups, by the names of their shapes', () => {
    expect(Object.fromEntries(READING.map((lens) => [lens, read(lens, doc, graph).groups.map((one) => `${one.name} [${one.count}]: ${names(doc, one).join(', ')}`)]))).toMatchInlineSnapshot(`
      {
        "by": [
          "Agents [2]: Coding agent, Reviewer agent",
          "Code [1]: CI pipeline",
          "People [1]: Reviewer",
          "Systems [9]: Conversation, New ticket, Pull request, Main branch, Checkpoint, Cloud computers, LLM gateway, AWS Bedrock, Tools",
        ],
        "memory": [
          "Stores [1]: Checkpoint",
          "Read by 1 shape [1]: Coding agent",
          "Written by nothing [0]: ",
        ],
        "people": [
          "People [1]: Reviewer",
          "Where they are asked [1]: Conversation",
          "Who asks them [0]: ",
        ],
        "record": [
          "Leaves a record [0]: ",
          "Records [0]: ",
        ],
        "unattended": [
          "Runs by itself [12]: Conversation, New ticket, Coding agent, Pull request, CI pipeline, Reviewer agent, Main branch, Checkpoint, Cloud computers, LLM gateway, AWS Bedrock, Tools",
          "Asks a person [0]: ",
          "A person [1]: Reviewer",
        ],
      }
    `)
  })
})

describe('the sentences the second check read aloud on the shipped examples', () => {
  const says = (id: string, lens: FactoryLens): string[] => {
    const sample = loadSample(id) as ArchDocument
    return read(lens, sample, readFactory(sample)).says
  }

  it('"The reviewers cannot keep up": the work is handed to the people, and the lens says so', () => {
    expect(says('review-bottleneck', 'people')).toEqual(['Work is handed to Reviewers.'])
  })

  it('"AI software factory": people write into its channels, and a person takes what the agent gave up on', () => {
    expect(says('ai-software-factory', 'people')).toEqual(['Work comes in through Slack, Teams and Email.', 'Work is handed to Developer.'])
  })

  it('the owner\'s two delivery drawings: who the work is handed to, each name once', () => {
    expect(says('dev-workflow', 'people')).toEqual(['Work is handed to ON CALL PERSON (DECISION), PERSON UI FEEDBACK, TRIAGE BY PEOPLE, PERSON WRITING CODE and DEV CODE REVIEW.'])
    expect(says('whiteboard-workflow', 'by')).toEqual(['People stand at 5 shapes named person.'])
  })

  it('the examples in which an agent asks keep their sentences', () => {
    expect(says('emails-filtered', 'people')).toEqual(['Account owner is asked at Inbox.', 'Email agent asks a person.'])
    expect(says('alarm-at-night', 'people')).toEqual(['On-call is asked at Inbox.', 'Incident agent asks a person.'])
  })

  it('no example says that nothing asks a person where it has a place that would count asks', () => {
    for (const id of ['agent-platform-2027', 'ticket-to-pull-request', 'review-bottleneck', 'emails-filtered', 'alarm-at-night', 'ai-software-factory', 'dev-workflow', 'whiteboard-workflow']) {
      const sample = loadSample(id) as ArchDocument
      const graph = readFactory(sample)
      const reading = read('people', sample, graph)
      const counted = onStage(graph).some((s) => {
        const as = askedAt(s, graph)
        return as !== null && asksInto(s, graph, as).length > 0
      })
      if (counted) expect(reading.says, id).not.toContain('Nothing in this diagram asks a person.')
      expect(reading.says.length, id).toBeGreaterThanOrEqual(1)
      expect(reading.says.length, id).toBeLessThanOrEqual(2)
    }
  })
})

/* ------------------------------------------------------------- inside a shape */

describe('a diagram inside a shape (`scope`)', () => {
  const spec = doorway()
  const { doc, graph } = drawn(spec.shapes, spec.connectors, spec.inner)

  it('`nodes` are of the diagram on the stage; `count` counts the whole document, a shared diagram once', () => {
    const main = groupOf(read('by', doc, graph), 'code')
    // Build and Build again on the stage; Compile and Test inside, in one diagram that both open.
    expect(main.nodes.sort()).toEqual(['first', 'second'])
    expect(main.count).toBe(4)
    const inside = groupOf(read('by', doc, graph, 'first'), 'code')
    expect(inside.nodes.sort()).toEqual(['build', 'test'])
    expect(inside.count).toBe(4)
    expect(groupOf(read('by', doc, graph, 'second'), 'code').nodes.sort()).toEqual(['build', 'test'])
  })

  it('no sentence counts the shapes inside any more, and a sentence is about the diagram on the stage', () => {
    for (const lens of READING) for (const say of read(lens, doc, graph).says) expect(say).not.toMatch(/inside \d+ of these/)
    expect(read('by', doc, graph).says).toEqual(['People stand at Someone looks.'])
    expect(read('by', doc, graph, 'first').says).toEqual(['No person works in this diagram.'])
  })

  it('reads the examples that have diagrams inside, in the main diagram and inside each shape', () => {
    const sample = loadSample('ai-software-factory') as ArchDocument
    const whole = readFactory(sample)
    const doors = [...whole.stations.values()].filter((s) => s.inner)
    expect(doors.length).toBeGreaterThan(0)
    for (const lens of READING) {
      const main = read(lens, sample, whole)
      for (const door of doors) {
        const inside = read(lens, sample, whole, door.id)
        const here = new Set(onStage(whole, door.id).map((s) => s.nodeId))
        expect(inside.groups.map((one) => [one.id, one.count])).toEqual(main.groups.map((one) => [one.id, one.count]))
        for (const one of inside.groups) for (const id of one.nodes) expect(here.has(id), `${lens}/${one.id} inside ${door.label}: ${id}`).toBe(true)
      }
    }
  })
})

/* ------------------------------------------------------------------ the rules */

describe('who does the work', () => {
  it('has four groups and no fifth for what takes no part', () => {
    const { doc, graph } = drawn(
      [
        { id: 'chat', role: 'source', by: 'person', every: 600 },
        { id: 'agent', by: 'agent', takes: 60 },
        { id: 'step', by: 'code', takes: 1 },
        { id: 'model', by: 'system', takes: 1 },
        { id: 'note', role: 'none' },
      ],
      [{ id: 'e1', from: 'chat', to: 'agent' }],
    )
    const reading = read('by', doc, graph)
    expect(reading.groups.map((one) => [one.name, one.nodes])).toEqual([
      ['Agents', ['agent']],
      ['Code', ['step']],
      ['People', ['chat']],
      ['Systems', ['model']],
    ])
    expect(reading.focus).toBe(false)
    expect(reading.says).toEqual(['People stand at chat.'])
  })

  it('names five shapes at most, in reading order, then counts the rest', () => {
    const people: ShapeSpec[] = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, label: `Person ${8 - i}`, by: 'person' as const, x: (8 - i) * 200 }))
    const { doc, graph } = drawn([{ id: 'src', role: 'source', by: 'system', every: 600, x: 0 }, ...people], [])
    expect(read('by', doc, graph).says).toEqual(['People stand at Person 1, Person 2, Person 3, Person 4, Person 5 and 3 more.'])
  })

  it('names shapes of one name once, where the first of them stands', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600, x: 0 },
        { id: 'lead', label: 'Lead', by: 'person', x: 200 },
        ...Array.from({ length: 3 }, (_, i) => ({ id: `p${i}`, label: 'person', by: 'person' as const, x: 400 + i * 200 })),
        { id: 'owner', label: 'Owner', by: 'person', x: 1200 },
        ...Array.from({ length: 2 }, (_, i) => ({ id: `n${i}`, by: 'person' as const, x: 1400 + i * 200 })),
      ],
      [],
    )
    expect(read('by', doc, graph).says).toEqual(['People stand at Lead, 3 shapes named person, Owner, n0 and n1.'])
    // Two shapes nobody named go by the name of their kind, as on the stage, and are said once too.
    for (const id of ['n0', 'n1']) doc.nodes[id].label = ' '
    expect(read('by', doc, readFactory(doc)).says).toEqual(['People stand at Lead, 3 shapes named person, Owner and 2 shapes named Box.'])
    // The owner's whiteboard has five small shapes called "person" beside its steps.
    const board = loadSample('whiteboard-workflow') as ArchDocument
    expect(read('by', board, readFactory(board)).says).toEqual(['People stand at 5 shapes named person.'])
  })

  it('says a count above a thousand as the words module does, in a group\'s name and in a sentence', () => {
    const agents: ShapeSpec[] = Array.from({ length: 1200 }, (_, i) => ({ id: `a${i}`, label: `Agent ${i + 1}`, by: 'agent' as const, takes: 60, x: (i % 40) * 200, z: 400 + Math.floor(i / 40) * 250 }))
    const { doc, graph } = drawn(
      [{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'files', label: 'Files', concept: 'folder', by: 'system', x: 400 }, { id: 'log', label: 'Traces', concept: 'traces', by: 'system', x: 800 }, ...agents],
      [{ id: 'in', from: 'src', to: 'a0' }, ...agents.map((agent, i) => ({ id: `r${i}`, from: agent.id, to: 'files', role: 'call' as const, carries: 'context' })), ...agents.slice(0, 1100).map((agent, i) => ({ id: `t${i}`, from: agent.id, to: 'log', role: 'call' as const, carries: 'trace' }))],
    )
    expect(groupOf(read('memory', doc, graph), 'reads').name).toBe('Read by 1,200 shapes')
    expect(read('record', doc, graph).says).toEqual(['1,100 of 1,200 agents leave a record.', 'Agent 1101, Agent 1102, Agent 1103, Agent 1104, Agent 1105 and 95 more leave none: select one, press /, type connect to Traces and press Enter.'])
    const none = structuredClone(doc)
    for (const id of Object.keys(none.edges)) if (id.startsWith('t')) delete none.edges[id]
    expect(read('record', none, readFactory(none)).says).toEqual(['0 of 1,200 agents leave a record.', 'Agent 1, Agent 2, Agent 3, Agent 4, Agent 5 and 1,195 more leave none: select one, press /, type connect to Traces and press Enter.'])
  })

  it('goes by what is stored on a shape, and names a shape on one line', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        // An agent of the catalogue that a person was put in charge of.
        { id: 'lead', label: 'Senior\nreviewer', concept: 'always-on-agent', by: 'person', takes: 60 },
      ],
      [{ id: 'a', from: 'src', to: 'lead' }],
    )
    const reading = read('by', doc, graph)
    expect(groupOf(reading, 'person').nodes).toEqual(['lead'])
    expect(groupOf(reading, 'agent').nodes).toEqual([])
    expect(reading.says).toEqual(['People stand at Senior reviewer.'])
  })

  it('says of the factory only what is true of the factory', () => {
    const spec = doorway()
    const { doc, graph } = drawn(spec.shapes, spec.connectors, spec.inner)
    expect(read('by', doc, graph, 'first').says).toEqual(['No person works in this diagram.'])
    const none = drawn([{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'agent', by: 'agent' }], [{ id: 'e', from: 'src', to: 'agent' }])
    expect(read('by', none.doc, none.graph).says).toEqual(['No person works anywhere in this factory.'])
  })
})

describe('memory and context', () => {
  const { doc, graph } = drawn(
    [
      { id: 'src', role: 'source', by: 'system', every: 600 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
      { id: 'coder', label: 'Coder', by: 'agent', takes: 60 },
      { id: 'files', label: 'Client files', concept: 'folder', by: 'system' },
      { id: 'sessions', label: 'Sessions', concept: 'agent-session', by: 'system' },
      { id: 'notes', label: 'Notes', concept: 'agent-session', by: 'system' },
      { id: 'memory', label: 'Long-term memory', concept: 'long-term-memory', by: 'system' },
      { id: 'console', label: 'Console', concept: 'agent-console', role: 'none' },
    ],
    [
      { id: 'in', from: 'src', to: 'agent' },
      { id: 'on', from: 'agent', to: 'coder' },
      { id: 'reads', from: 'agent', to: 'files', role: 'call', carries: 'context' },
      { id: 'saves', from: 'coder', to: 'files', role: 'call', carries: 'file' },
      { id: 'records', from: 'agent', to: 'sessions', role: 'call', carries: 'trace' },
      { id: 'jots', from: 'coder', to: 'notes', role: 'call', carries: 'trace' },
      { id: 'recalls', from: 'coder', to: 'memory', role: 'call', carries: 'context' },
    ],
  )

  it('rings the stores, lights who reads them and who writes them with their connectors, and steps the rest back', () => {
    const reading = read('memory', doc, graph)
    expect(reading.focus).toBe(true)
    expect(reading.groups.map((one) => ({ name: one.name, nodes: one.nodes, edges: one.edges, count: one.count }))).toEqual([
      { name: 'Stores', nodes: ['files', 'sessions', 'notes', 'memory'], edges: [], count: 4 },
      { name: 'Read by 2 shapes', nodes: ['agent', 'coder'], edges: ['reads', 'recalls'], count: 2 },
      { name: 'Written by 2 shapes', nodes: ['agent', 'coder'], edges: ['saves', 'records', 'jots'], count: 2 },
    ])
  })

  it('has a line for each store that is never read, in 2.7\'s words, each with the id of advice\'s finding', () => {
    expect(read('memory', doc, graph).found).toEqual([
      { say: 'Never read: Sessions.', finding: 'storeNeverRead:sessions' },
      { say: 'Never read: Notes.', finding: 'storeNeverRead:notes' },
    ])
  })

  it('each of those lines names a finding that advice gives, so a click in the legend goes to its row', () => {
    const rows = adviseFactory(doc, graph).map((finding) => finding.id)
    const found = read('memory', doc, graph).found
    expect(found.length).toBe(2)
    for (const line of found) expect(rows, line.say).toContain(line.finding)
    // And advice says it of no store the lens leaves out: one rule of what a store is, what reads it and what writes it.
    expect(rows.filter((id) => id.startsWith('storeNeverRead:')).sort()).toEqual(found.map((line) => line.finding).sort())
  })

  it('says which memory is read and never written', () => {
    expect(read('memory', doc, graph).says).toEqual(['Never written: Long-term memory.'])
  })

  it('a hand-off into a store writes it: who feeds a memory is its writer, not its reader', () => {
    // The owner's own drawing has them so: Dreaming hands to Short-term memory, which hands on to Long-term memory.
    const line = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'dream', label: 'Dreaming', by: 'agent', takes: 60 },
        { id: 'short', label: 'Short-term memory', concept: 'short-term-memory', by: 'system', takes: 1 },
        { id: 'long', label: 'Long-term memory', concept: 'long-term-memory', by: 'system', takes: 1 },
        { id: 'loop', label: 'Self-learning loop', by: 'agent', takes: 60 },
        { id: 'index', label: 'Memory index', concept: 'memory-index', by: 'system', takes: 1 },
      ],
      [
        { id: 'a', from: 'src', to: 'dream' },
        { id: 'b', from: 'dream', to: 'short' },
        { id: 'c', from: 'short', to: 'long' },
        { id: 'd', from: 'long', to: 'loop' },
        { id: 'looks', from: 'loop', to: 'index', role: 'call', carries: 'context' },
      ],
    )
    const reading = read('memory', line.doc, line.graph)
    // Dreaming writes the memory it hands its work into. The hand-off from one memory to the next reads the
    // first and writes the second: it is lit with both groups.
    expect(reading.groups.map((one) => ({ name: one.name, nodes: one.nodes, edges: one.edges }))).toEqual([
      { name: 'Stores', nodes: ['short', 'long', 'index'], edges: [] },
      { name: 'Read by 2 shapes', nodes: ['long', 'loop'], edges: ['c', 'd', 'looks'] },
      { name: 'Written by 2 shapes', nodes: ['dream', 'short'], edges: ['b', 'c'] },
    ])
    expect(groupOf(reading, 'reads').nodes).not.toContain('dream')
    // Only the memory that is looked up by a call and that nothing is handed into is said to be never written.
    expect(reading.says).toEqual(['Never written: Memory index.'])
    expect(reading.found).toEqual([])
  })

  it('on the example "AI software factory" Dreaming is no reader of the memory it feeds: a hand-off into a store writes it', () => {
    const sample = loadSample('ai-software-factory') as ArchDocument
    const whole = read('memory', sample, readFactory(sample))
    // Before that rule: "Read by 8 shapes", "Written by nothing", and Dreaming ringed as a reader.
    expect(whole.groups.map((one) => `${one.name} [${one.count}]: ${names(sample, one).join(', ')}`)).toEqual([
      'Stores [8]: File context, Short-term memory, Long-term memory, RAG DB, AWS context',
      'Read by 4 shapes [4]: Self-learning loop, Long-term memory, LLM gateway',
      'Written by 4 shapes [4]: Coding agent, Infra agent, Dreaming, Short-term memory',
    ])
    expect(whole.groups.map((one) => `${one.id}: ${hops(sample, one).join('; ')}`)).toEqual([
      'stores: ',
      'reads: Short-term memory > Long-term memory; Long-term memory > Self-learning loop; RAG DB > LLM gateway; AWS context > LLM gateway',
      'writes: Dreaming > Short-term memory; Short-term memory > Long-term memory; Coding agent > RAG DB; Infra agent > AWS context',
    ])
    expect(names(sample, groupOf(whole, 'reads'))).not.toContain('Dreaming')
    expect(whole.says).toEqual([])
    expect(whole.found).toEqual([])
  })

  it('does not say "Never written" of a memory that the document shows written under the same name (the third check)', () => {
    // The owner's drawing has both memories twice: in the overview on the line that feeds them, and in the one
    // diagram its six agents open, where the loop looks them up and nothing writes them.
    const sample = loadSample('ai-software-factory') as ArchDocument
    const whole = readFactory(sample)
    for (const agent of ['n_always_on', 'n_chief_of_staff', 'n_orchestrator', 'n_coding_agent', 'n_review_agent', 'n_infra_agent']) {
      const inside = read('memory', sample, whole, agent)
      expect(inside.groups.map((one) => `${one.name}: ${one.nodes.join(', ')}`), agent).toEqual([
        'Stores: n_inside_agent_short_term, n_inside_agent_long_term, n_inside_agent_rag_db',
        'Read by 4 shapes: n_inside_agent_loop',
        'Written by 4 shapes: ',
      ])
      // It read "Never written: Short-term memory and Long-term memory." under "Written by 4 shapes".
      expect(inside.says, agent).toEqual([])
      expect(inside.found, agent).toEqual([])
    }
    // The same diagram in the owner's three delivery drawings, where nothing in the document writes a store of
    // either name: there the sentence is true of the whole drawing, and stays.
    for (const id of ['workflow-3d', 'dev-workflow', 'whiteboard-workflow']) {
      const other = loadSample(id) as ArchDocument
      const inside = read('memory', other, readFactory(other), 'n_agent_coding')
      expect(groupOf(inside, 'writes').name, id).toBe('Written by nothing')
      expect(inside.says, id).toEqual(['Never written: Short-term memory and Long-term memory.'])
    }
  })

  it('goes by the name as it is read: another name is another memory, capitals apart; with no name of its own, the concept\'s', () => {
    // An overview that feeds a memory, and inside the agent the same memory again, looked up by the loop.
    const twice = (inside: string, overview = 'Long-term memory'): { doc: ArchDocument; graph: FactoryGraph } => {
      const { doc } = drawn(
        [
          { id: 'src', label: 'Trigger', role: 'source', by: 'system', every: 600 },
          { id: 'agent', label: 'Agent', by: 'agent', takes: 60, inside: 'loop' },
          { id: 'long', label: overview, concept: 'long-term-memory', by: 'system', takes: 1 },
        ],
        [
          { id: 'a', from: 'src', to: 'agent' },
          { id: 'b', from: 'agent', to: 'long' },
        ],
        {
          loop: {
            shapes: [
              { id: 'start', label: 'Start', role: 'source', by: 'system', every: 5 },
              { id: 'step', label: 'Agent loop', by: 'agent', takes: 60 },
              { id: 'mem', label: inside, by: 'system', takes: 1 },
            ],
            connectors: [
              { id: 'i1', from: 'start', to: 'step' },
              { id: 'looks', from: 'step', to: 'mem', role: 'call', carries: 'context' },
            ],
          },
        },
      )
      const loop = doc.diagrams?.loop
      if (!loop) throw new Error('the drawing has no diagram inside')
      loop.nodes.mem.concept = 'long-term-memory'
      return { doc, graph: readFactory(doc) }
    }
    const saysInside = (inside: string, overview?: string): string[] => {
      const { doc, graph } = twice(inside, overview)
      // The premise: inside, the memory is read by the loop's call and written by nothing; outside it is written.
      const reading = read('memory', doc, graph, 'agent')
      expect(groupOf(reading, 'stores').nodes).toEqual(['mem'])
      expect(groupOf(reading, 'reads').nodes).toEqual(['step'])
      expect(groupOf(reading, 'writes').nodes).toEqual([])
      expect(groupOf(read('memory', doc, graph), 'writes').nodes).toEqual(['agent'])
      return reading.says
    }
    expect(saysInside('Long-term memory')).toEqual([])
    expect(saysInside('Long-Term  Memory')).toEqual([])
    expect(saysInside('Lessons')).toEqual(['Never written: Lessons.'])
    // A memory nobody named reads by its concept's name, "Long-term memory": the twin of one named so, and of none named otherwise.
    expect(saysInside('')).toEqual([])
    expect(saysInside('', 'Lessons learned')).toEqual(['Never written: Long-term memory.'])
    // The overview is told nothing new by it: its memory is written and never read, as before.
    const { doc, graph } = twice('Long-term memory')
    expect(read('memory', doc, graph).says).toEqual([])
    expect(read('memory', doc, graph).found).toEqual([{ say: 'Never read: Long-term memory.', finding: 'storeNeverRead:long' }])
  })

  it('a store that work is handed into and that nothing reads is never read, in the legend and in advice\'s list', () => {
    // What that rule brings with it: handed in is written, so a store at the end of a line is written and never used.
    const end = drawn(
      [
        { id: 'src', label: 'Trigger', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'archive', label: 'Archive', concept: 'folder', by: 'system', takes: 1 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'archive' },
      ],
    )
    const reading = read('memory', end.doc, end.graph)
    expect(reading.groups.map((one) => ({ name: one.name, nodes: one.nodes, edges: one.edges }))).toEqual([
      { name: 'Stores', nodes: ['archive'], edges: [] },
      { name: 'Read by nothing', nodes: [], edges: [] },
      { name: 'Written by 1 shape', nodes: ['agent'], edges: ['b'] },
    ])
    expect(reading.found).toEqual([{ say: 'Never read: Archive.', finding: 'storeNeverRead:archive' }])
    expect(adviseFactory(end.doc, end.graph).filter((finding) => finding.id.startsWith('storeNeverRead:'))).toMatchObject([{ id: 'storeNeverRead:archive', say: 'Nothing reads Archive: work is written to it and never used.' }])
    // The first fix advice offers for it takes the line away: the agent that feeds the store reads it too.
    const [fix] = fixesFor('storeNeverRead', { node: 'archive' }, end.doc, end.graph)
    expect(fix?.label).toBe('Let Agent read it')
    const fixed = structuredClone(end.doc)
    fix.apply(fixed)
    const after = read('memory', fixed, readFactory(fixed))
    expect(after.found).toEqual([])
    expect(after.groups.map((one) => ({ name: one.name, nodes: one.nodes }))).toEqual([
      { name: 'Stores', nodes: ['archive'] },
      { name: 'Read by 1 shape', nodes: ['agent'] },
      { name: 'Written by 1 shape', nodes: ['agent'] },
    ])
  })

  it('a relation reads a store whichever way it was drawn, so a session a console inspects is read', () => {
    const inspected = structuredClone(doc)
    const added = drawn([{ id: 'a' }, { id: 'b' }], [{ id: 'inspects', from: 'a', to: 'b', role: 'link' }]).doc.edges.inspects
    inspected.edges.inspects = { ...added, source: { ...added.source, nodeId: 'console' }, target: { ...added.target, nodeId: 'sessions' } }
    const reading = read('memory', inspected, readFactory(inspected))
    expect(reading.found).toEqual([{ say: 'Never read: Notes.', finding: 'storeNeverRead:notes' }])
    expect(groupOf(reading, 'reads').nodes).toContain('console')
    expect(groupOf(reading, 'reads').edges).toContain('inspects')
  })

  it('leaves out a store that was marked as meant to be so', () => {
    const marked = structuredClone(doc)
    marked.nodes.sessions.factory = { ...marked.nodes.sessions.factory, facts: { 'intended.storeNeverRead': 'yes' } }
    expect(read('memory', marked, readFactory(marked)).found).toEqual([{ say: 'Never read: Notes.', finding: 'storeNeverRead:notes' }])
  })

  it('says so when there is no store, in this diagram or anywhere', () => {
    const none = drawn([{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'agent', by: 'agent' }], [{ id: 'e', from: 'src', to: 'agent' }])
    const reading = read('memory', none.doc, none.graph)
    expect(reading.says).toEqual(['This factory has no store of memory or context.'])
    expect(reading.groups.map((one) => [one.name, one.nodes.length, one.count])).toEqual([
      ['Stores', 0, 0],
      ['Read by nothing', 0, 0],
      ['Written by nothing', 0, 0],
    ])
    const spec = doorway()
    const inside = drawn([...spec.shapes, { id: 'files', concept: 'folder', by: 'system' }], spec.connectors, spec.inner)
    expect(read('memory', inside.doc, inside.graph, 'first').says).toEqual(['No store of memory or context is in this diagram.'])
  })
})

describe('what runs by itself', () => {
  const line = (reviewer: Partial<ShapeSpec>): { doc: ArchDocument; graph: FactoryGraph } =>
    drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60 },
        { id: 'review', label: 'Reviewer', by: 'person', takes: 60, ...reviewer },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'review' },
        { id: 'c', from: 'review', to: 'prod' },
      ],
    )

  it('says an end is reached only through the person every way passes', () => {
    const { doc, graph } = line({})
    const reading = read('unattended', doc, graph)
    expect(reading.says).toEqual(['Production is reached only through Reviewer.'])
    expect(reading.focus).toBe(false)
    expect(reading.groups.map((one) => [one.name, one.nodes])).toEqual([
      ['Runs by itself', ['src', 'agent', 'prod']],
      ['Asks a person', []],
      ['A person', ['review']],
    ])
  })

  it('says an end can be reached without a person when a way avoids them all', () => {
    const { doc, graph } = line({ by: 'code' })
    expect(read('unattended', doc, graph).says).toEqual(['Production can be reached without a person.'])
  })

  it('sees a person who works inside a shape', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'deploy', label: 'Deploy pipeline', by: 'code', inside: 'in' },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'deploy' },
        { id: 'b', from: 'deploy', to: 'prod' },
      ],
      {
        in: {
          shapes: [
            { id: 'build', label: 'Build', role: 'source', by: 'code', every: 5 },
            { id: 'approval', label: 'Approval', by: 'person', takes: 60 },
          ],
          connectors: [{ id: 'i', from: 'build', to: 'approval' }],
        },
      },
    )
    const reading = read('unattended', doc, graph)
    expect(reading.says).toEqual(['Production is reached only through Deploy pipeline, where a person works.'])
    expect(groupOf(reading, 'person').nodes).toEqual(['deploy'])
    expect(groupOf(reading, 'itself').nodes).toEqual(['src', 'prod'])
  })

  it('says which shape asks a person on the only way', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60 },
        { id: 'prod', label: 'Production', by: 'system' },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', takes: 60 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'prod' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
      ],
    )
    const reading = read('unattended', doc, graph)
    expect(reading.says).toEqual(['Production is reached only through Coding agent, which asks a person.'])
    expect(groupOf(reading, 'asks').nodes).toEqual(['agent'])
  })

  it('says of an end that itself asks a person that it asks, as the ring beside it does (the third check)', () => {
    // "Every email, filtered, answered": the agent at the end of the line asks the account owner on every visit.
    const sample = loadSample('emails-filtered') as ArchDocument
    const whole = readFactory(sample)
    const reading = read('unattended', sample, whole)
    expect(names(sample, groupOf(reading, 'asks'))).toEqual(['Email agent'])
    expect(groupOf(reading, 'asks').color).toBe('#1fc8b8')
    // It read "Email agent can be reached without a person." beside the teal ring.
    expect(reading.says).toEqual(['Email agent asks a person.'])
    // The lens People says the same of the same shape.
    expect(read('people', sample, whole).says).toContain('Email agent asks a person.')

    // On a drawing small enough to read: the agent is the end, and asks through an inbox.
    const asksAtEnd = (share: number) =>
      drawn(
        [
          { id: 'src', label: 'Mailbox', role: 'source', by: 'system', every: 600 },
          { id: 'filter', label: 'Filter', by: 'code', takes: 1 },
          { id: 'agent', label: 'Email agent', by: 'agent', takes: 60 },
          { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
          { id: 'owner', label: 'Account owner', by: 'person', takes: 60 },
        ],
        [
          { id: 'a', from: 'src', to: 'filter' },
          { id: 'b', from: 'filter', to: 'agent' },
          { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval', share },
          { id: 'serve', from: 'inbox', to: 'owner' },
        ],
      )
    const every = asksAtEnd(1)
    expect(read('unattended', every.doc, every.graph).says).toEqual(['Email agent asks a person.'])
    expect(groupOf(read('unattended', every.doc, every.graph), 'asks').nodes).toEqual(['agent'])
    // A call only some visits make: it can ask.
    const some = asksAtEnd(0.2)
    expect(read('unattended', some.doc, some.graph).says).toEqual(['Email agent can ask a person.'])
    // With no call, the same end runs by itself, and the sentence is the one as built.
    const none = structuredClone(every.doc)
    delete none.edges.ask
    expect(read('unattended', none, readFactory(none)).says).toEqual(['Email agent can be reached without a person.'])
  })

  it('an end that asks and that is reached only through a person keeps the sentence about the way', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Mailbox', role: 'source', by: 'system', every: 600 },
        { id: 'triage', label: 'Triage', by: 'person', takes: 60 },
        { id: 'agent', label: 'Email agent', by: 'agent', takes: 60 },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'owner', label: 'Account owner', by: 'person', takes: 60 },
      ],
      [
        { id: 'a', from: 'src', to: 'triage' },
        { id: 'b', from: 'triage', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox', role: 'call', carries: 'approval' },
        { id: 'serve', from: 'inbox', to: 'owner' },
      ],
    )
    expect(read('unattended', doc, graph).says).toEqual(['Email agent is reached only through Triage.'])
  })

  it('says "can ask" of a shape whose call only some visits make, or that asks somewhere inside it', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Lead agent', by: 'agent', takes: 60 },
        { id: 'prod', label: 'Production', by: 'system' },
        { id: 'tool', label: 'Ask a person', concept: 'ask-person', by: 'agent', takes: 2 },
        { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', takes: 60 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'prod' },
        // One visit in five needs a sign-off, as connector 33 of the reference.
        { id: 'needs', from: 'agent', to: 'tool', role: 'call', share: 0.2 },
        { id: 'raises', from: 'tool', to: 'inbox', role: 'call' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
      ],
    )
    expect(read('unattended', doc, graph).says).toEqual(['Production is reached only through Lead agent, which can ask a person.'])
    expect(groupOf(read('unattended', doc, graph), 'asks').nodes).toEqual(['agent', 'tool'])
    // Every visit makes the call: it asks.
    const always = structuredClone(doc)
    always.edges.needs.factory = { ...always.edges.needs.factory, share: 1 }
    expect(read('unattended', always, readFactory(always)).says).toEqual(['Production is reached only through Lead agent, which asks a person.'])
    // The call is made by a step inside the shape: not every way through the inside need pass it.
    const inside = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Lead agent', by: 'agent', inside: 'in' },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'prod' },
      ],
      {
        in: {
          shapes: [
            { id: 'plan', label: 'Plan', role: 'source', by: 'agent', every: 5 },
            { id: 'owner', label: 'Owner', by: 'system', takes: 60 },
            { id: 'inbox', label: 'Inbox', role: 'wait', by: 'system' },
            { id: 'reviewer', label: 'Reviewer', by: 'system', takes: 60 },
          ],
          connectors: [
            { id: 'ask', from: 'plan', to: 'inbox', role: 'call' },
            { id: 'serve', from: 'inbox', to: 'reviewer' },
          ],
        },
      },
    )
    const innerDoc = inside.doc
    const diagram = innerDoc.diagrams?.in
    expect(diagram).toBeDefined()
    if (diagram) diagram.nodes.reviewer.factory = { ...diagram.nodes.reviewer.factory, by: 'person' }
    // The person works behind an inbox inside the shape: the shape asks a person, and stands for no person's own work.
    const innerGraph = readFactory(innerDoc)
    const reading = read('unattended', innerDoc, innerGraph)
    expect(reading.says).toEqual(['Production is reached only through Lead agent, where a person works.'])
  })

  it('speaks of two ends at most', () => {
    const ends: ShapeSpec[] = [1, 2, 3].map((n) => ({ id: `end${n}`, label: `End ${n}`, by: 'system' as const }))
    const { doc, graph } = drawn([{ id: 'src', role: 'source', by: 'system', every: 600 }, ...ends], ends.map((end) => ({ id: `to-${end.id}`, from: 'src', to: end.id })))
    expect(read('unattended', doc, graph).says).toEqual(['End 1 can be reached without a person.', 'End 2 can be reached without a person.'])
  })

  /** A router that sends work one of two ways, and the two shapes it sends it to: both lead to Production. */
  const fork = (one: Partial<ShapeSpec>, two: Partial<ShapeSpec>, direct = false): { doc: ArchDocument; graph: FactoryGraph } =>
    drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'router', label: 'Risk router', by: 'code', takes: 1 },
        { id: 'one', label: 'Reviewer one', by: 'person', takes: 60, ...one },
        { id: 'two', label: 'Reviewer two', by: 'person', takes: 60, ...two },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'router' },
        { id: 'b', from: 'router', to: 'one' },
        { id: 'c', from: 'router', to: 'two' },
        { id: 'd', from: 'one', to: 'prod' },
        { id: 'e', from: 'two', to: 'prod' },
        ...(direct ? [{ id: 'f', from: 'router', to: 'prod' }] : []),
      ],
    )

  it('with a way round the person, the end can be reached without one', () => {
    const round = fork({}, { label: 'Linter', by: 'code' })
    expect(read('unattended', round.doc, round.graph).says).toEqual(['Production can be reached without a person.'])
    const straight = fork({}, {}, true)
    expect(read('unattended', straight.doc, straight.graph).says).toEqual(['Production can be reached without a person.'])
  })

  it('with two people to choose from, it is reached only through a person: no one shape is on every way', () => {
    const { doc, graph } = fork({}, {})
    const reading = read('unattended', doc, graph)
    expect(reading.says).toEqual(['Production is reached only through a person.'])
    expect(groupOf(reading, 'person').nodes).toEqual(['one', 'two'])
  })

  it('speaks of no end that no work reaches', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'end', label: 'End A', by: 'system' },
        { id: 'lost', label: 'Lost', by: 'code', takes: 1, x: 2000 },
        { id: 'never', label: 'Never', by: 'system', x: 2200 },
      ],
      [
        { id: 'a', from: 'src', to: 'end' },
        { id: 'b', from: 'lost', to: 'never' },
      ],
    )
    expect(read('unattended', doc, graph).says).toEqual(['End A can be reached without a person.'])
  })

  it('with a way round the shape a person works in, the end can be reached without one', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'ci', label: 'CI pipeline', by: 'code', inside: 'steps' },
        { id: 'prod', label: 'Production', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'ci' },
        { id: 'b', from: 'ci', to: 'prod' },
        { id: 'c', from: 'src', to: 'prod' },
      ],
      { steps: { shapes: [{ id: 'sign', label: 'Sign off', by: 'person', takes: 60 }], connectors: [] } },
    )
    const reading = read('unattended', doc, graph)
    expect(reading.says).toEqual(['Production can be reached without a person.'])
    expect(groupOf(reading, 'person').nodes).toEqual(['ci'])
  })

  it('finds the person two diagrams deep, and says of an end a person works in only that the ways end with a person', () => {
    const { doc, graph } = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'outer', label: 'Outer', by: 'code', inside: 'middle' },
      ],
      [{ id: 'a', from: 'src', to: 'outer' }],
      {
        middle: { shapes: [{ id: 'door', label: 'Door', by: 'code', inside: 'innermost' }], connectors: [] },
        innermost: { shapes: [{ id: 'sign', label: 'Sign off', by: 'person', takes: 60 }], connectors: [] },
      },
    )
    const reading = read('unattended', doc, graph)
    expect(groupOf(reading, 'person').nodes).toEqual(['outer'])
    expect(groupOf(reading, 'itself').nodes).toEqual(['src'])
    expect(reading.says).toEqual(['Every way through this diagram ends with a person.'])
    // One diagram down the door is the shape a person works in; in the innermost the person stands there.
    expect(groupOf(read('unattended', doc, graph, 'outer'), 'person').nodes).toEqual(['door'])
    expect(groupOf(read('unattended', doc, graph, 'outer/door'), 'person').nodes).toEqual(['sign'])
    expect(groupOf(read('unattended', doc, graph, 'outer/door'), 'person').count).toBe(3)
  })
})

describe('what leaves a record', () => {
  const { doc, graph } = drawn(
    [
      { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
      { id: 'lead', label: 'Lead agent', by: 'agent', takes: 60 },
      { id: 'coder', label: 'Coder', by: 'agent', takes: 60 },
      { id: 'tester', label: 'Tester', by: 'agent', takes: 60 },
      { id: 'session', label: 'Session', concept: 'agent-session', by: 'system' },
      { id: 'traces', label: 'Traces', concept: 'traces', by: 'system' },
      { id: 'budget', label: 'Budget', concept: 'budget', role: 'none' },
    ],
    [
      { id: 'a', from: 'src', to: 'lead' },
      { id: 'b', from: 'lead', to: 'coder' },
      { id: 'c', from: 'coder', to: 'tester' },
      { id: 'records', from: 'lead', to: 'session', role: 'call', carries: 'trace' },
      { id: 'ships', from: 'session', to: 'traces', role: 'call', carries: 'trace' },
      { id: 'logs', from: 'coder', to: 'traces', role: 'call' },
    ],
  )

  /** What the legend says after "… keeps a record …" where the document has no record: how a shape comes to leave one, by adding one. */
  const ADD_A_RECORD = 'A connector from a shape to a record makes it leave one: select the shape, press /, type Traces and press Enter.'
  /** What it says after "… leaves no record." of the one agent: the road goes to the record of that name, which stands on the diagram. */
  const connectItTo = (record: string): string => `A connector from it to a record makes it leave one: select it, press /, type connect to ${record} and press Enter.`

  it('has two groups: what leaves a record with its connectors, and the records; a record is in Records only', () => {
    const reading = read('record', doc, graph)
    expect(reading.focus).toBe(true)
    expect(reading.groups.map((one) => ({ name: one.name, color: one.color, nodes: one.nodes, edges: one.edges }))).toEqual([
      { name: 'Leaves a record', color: '#2fc55e', nodes: ['lead', 'coder'], edges: ['records', 'logs'] },
      { name: 'Records', color: '#8a94a6', nodes: ['session', 'traces', 'budget'], edges: [] },
    ])
  })

  it('says how many of the agents leave one, which leaves none, and the road that takes it to the record on the diagram', () => {
    expect(read('record', doc, graph).says).toEqual(['2 of 3 agents leave a record.', 'Tester leaves none: select it, press /, type connect to Session and press Enter.'])
  })

  it('where several agents leave none the road is for one of them at a time', () => {
    const fewer = structuredClone(doc)
    delete fewer.edges.logs
    expect(read('record', fewer, readFactory(fewer)).says).toEqual(['1 of 3 agents leaves a record.', 'Coder and Tester leave none: select one, press /, type connect to Session and press Enter.'])
  })

  it('a second agent is sent to the record the first road added: typed alone again, the name of that record would only find it', () => {
    const agents = [
      { id: 'first', label: 'Agent', by: 'agent', takes: 60 },
      { id: 'second', label: 'Agent', by: 'agent', takes: 60 },
    ] as const
    const traces = { id: 'traces', label: 'Traces', concept: 'traces', by: 'system' } as const
    const none = drawn(agents, [{ id: 'next', from: 'first', to: 'second' }])
    expect(read('record', none.doc, none.graph).says).toEqual(['Nothing here keeps a record of what the agents do.', ADD_A_RECORD])
    const one = drawn([...agents, traces], [{ id: 'next', from: 'first', to: 'second' }, { id: 'kept', from: 'first', to: 'traces' }])
    expect(read('record', one.doc, one.graph).says).toEqual(['1 of 2 agents leaves a record.', 'Agent leaves none: select it, press /, type connect to Traces and press Enter.'])
    const both = drawn([...agents, traces], [{ id: 'next', from: 'first', to: 'second' }, { id: 'kept', from: 'first', to: 'traces' }, { id: 'joined', from: 'second', to: 'traces' }])
    expect(read('record', both.doc, both.graph).says).toEqual(['2 of 2 agents leave a record.'])
  })

  it('says it of the one agent when there is one', () => {
    const one = structuredClone(doc)
    for (const id of ['coder', 'tester']) one.nodes[id].factory = { ...one.nodes[id].factory, by: 'code' }
    expect(read('record', one, readFactory(one)).says).toEqual(['The one agent here leaves a record.'])
    delete one.edges.records
    expect(read('record', one, readFactory(one)).says).toEqual(['The one agent here leaves no record.', connectItTo('Session')])
  })

  it('what the sentence says to draw is what the rule reads: a connector from the agent to a record, and not one from the record to the agent', () => {
    const shapes = [
      { id: 'src', role: 'source', by: 'system', every: 600 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
      { id: 'traces', label: 'Traces', concept: 'traces', by: 'system' },
    ] as const
    const toRecord = drawn(shapes, [{ id: 'e', from: 'src', to: 'agent' }, { id: 'r', from: 'agent', to: 'traces' }])
    expect(read('record', toRecord.doc, toRecord.graph).says).toEqual(['The one agent here leaves a record.'])
    const fromRecord = drawn(shapes, [{ id: 'e', from: 'src', to: 'agent' }, { id: 'r', from: 'traces', to: 'agent' }])
    expect(read('record', fromRecord.doc, fromRecord.graph).says).toEqual(['The one agent here leaves no record.', connectItTo('Traces')])
  })

  it('the road names the record by the word the model gives a new one, which is the word the list of commands finds it by', () => {
    const none = drawn([{ id: 'agent', by: 'agent' }], [])
    expect(read('record', none.doc, none.graph).says[1]).toContain(`type ${conceptById('traces')?.label} and`)
  })

  it('where the records stand in another diagram of the document the road adds one: none stands here to connect to', () => {
    const doc = factoryDoc(
      [
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'platform', label: 'Platform', by: 'code', inside: 'within' },
      ],
      [{ id: 'e', from: 'agent', to: 'platform' }],
      { within: { shapes: [{ id: 'traces', label: 'Traces', by: 'system' }], connectors: [] } },
    )
    const within = doc.diagrams?.within
    if (within) within.nodes.traces.concept = 'traces'
    expect(read('record', doc, readFactory(doc)).says).toEqual(['The one agent here leaves no record.', 'A connector from it to a record makes it leave one: select it, press /, type Traces and press Enter.'])
  })

  it('where several agents work and the records stand in another diagram, the road adds one here for them too', () => {
    const doc = factoryDoc(
      [
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'helper', label: 'Helper', by: 'agent', takes: 60 },
        { id: 'platform', label: 'Platform', by: 'code', inside: 'within' },
      ],
      [
        { id: 'e', from: 'agent', to: 'helper' },
        { id: 'f', from: 'helper', to: 'platform' },
      ],
      { within: { shapes: [{ id: 'traces', label: 'Traces', by: 'system' }], connectors: [] } },
    )
    const within = doc.diagrams?.within
    if (within) within.nodes.traces.concept = 'traces'
    expect(read('record', doc, readFactory(doc)).says).toEqual(['0 of 2 agents leave a record.', 'Agent and Helper leave none: select one, press /, type Traces and press Enter.'])
  })

  it('names a record that nobody named by its kind, as every sentence names such a shape', () => {
    const unnamed = drawn(
      [
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'traces', label: '', concept: 'traces', by: 'system' },
      ],
      [],
    )
    expect(read('record', unnamed.doc, unnamed.graph).says).toEqual(['The one agent here leaves no record.', connectItTo('Traces and evals')])
  })

  it('a record stays a record whatever a connector into it carries, and a connector of any kind to it leaves a record', () => {
    for (const carries of ['memory', 'context', 'file']) {
      const changed = structuredClone(doc)
      changed.edges.logs.factory = { ...changed.edges.logs.factory, carries }
      const reading = read('record', changed, readFactory(changed))
      expect(groupOf(reading, 'records').nodes, carries).toEqual(['session', 'traces', 'budget'])
      // Build's own colouring said a call into a record that was made a read leaves none: 2.7 says "of any kind".
      expect(groupOf(reading, 'leaves').nodes, carries).toEqual(['lead', 'coder'])
    }
    for (const role of ['flow', 'uses', 'link'] as const) {
      const changed = structuredClone(doc)
      changed.edges.logs.factory = { role }
      expect(groupOf(read('record', changed, readFactory(changed)), 'leaves').nodes, role).toEqual(['lead', 'coder'])
    }
  })

  it('says that no agent works here where code leaves a record and no agent works', () => {
    const coded = structuredClone(doc)
    for (const id of ['lead', 'coder', 'tester']) coded.nodes[id].factory = { ...coded.nodes[id].factory, by: 'code' }
    const reading = read('record', coded, readFactory(coded))
    expect(reading.says).toEqual(['No agent works in this diagram.'])
    expect(groupOf(reading, 'leaves').nodes).toEqual(['lead', 'coder'])
  })

  it('says so when nothing keeps a record', () => {
    const none = drawn([{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'agent', by: 'agent' }], [{ id: 'e', from: 'src', to: 'agent' }])
    const reading = read('record', none.doc, none.graph)
    expect(reading.says).toEqual(['Nothing here keeps a record of what the agents do.', ADD_A_RECORD])
    expect(reading.groups.map((one) => one.nodes)).toEqual([[], []])
  })
})

describe('people', () => {
  const { doc, graph } = drawn(
    [
      { id: 'partner', label: 'Partner', role: 'source', by: 'person', every: 3600 },
      { id: 'chat', label: 'Conversation', concept: 'conversation', by: 'system', takes: 1 },
      { id: 'lead', label: 'Lead agent', by: 'agent', takes: 60 },
      { id: 'tool', label: 'Ask a person', concept: 'ask-person', by: 'agent', takes: 2 },
      { id: 'gate', label: 'Reviewer approves', concept: 'approval-gate', by: 'code' },
      { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait', by: 'system' },
      { id: 'reviewer', label: 'Reviewer', concept: 'reviewer', by: 'person', takes: 1200 },
      { id: 'filed', label: 'Filed', by: 'code', takes: 1 },
    ],
    [
      { id: 'a', from: 'partner', to: 'chat' },
      { id: 'b', from: 'chat', to: 'lead' },
      { id: 'c', from: 'lead', to: 'gate' },
      { id: 'd', from: 'gate', to: 'filed' },
      { id: 'asks', from: 'lead', to: 'tool', role: 'call' },
      { id: 'raises', from: 'tool', to: 'inbox', role: 'call' },
      { id: 'signs', from: 'gate', to: 'inbox', role: 'call', carries: 'approval' },
      { id: 'serve', from: 'inbox', to: 'reviewer' },
    ],
  )

  it('has the people, where they are asked (an inbox, a conversation, a gate), and who asks them; the rest steps back', () => {
    const reading = read('people', doc, graph)
    expect(reading.focus).toBe(true)
    expect(reading.groups.map((one) => ({ name: one.name, color: one.color, nodes: one.nodes, count: one.count }))).toEqual([
      { name: 'People', color: '#ff7eb6', nodes: ['partner', 'reviewer'], count: 2 },
      { name: 'Where they are asked', color: '#ff8a3d', nodes: ['chat', 'gate', 'inbox'], count: 3 },
      { name: 'Who asks them', color: '#1fc8b8', nodes: ['lead', 'tool'], count: 2 },
    ])
    expect(askedAt(graph.stations.get('chat') as Station, graph)).toBe('channel')
    expect(askedAt(graph.stations.get('gate') as Station, graph)).toBe('gate')
    expect(askedAt(graph.stations.get('inbox') as Station, graph)).toBe('inbox')
    expect(askedAt(graph.stations.get('lead') as Station, graph)).toBeNull()
  })

  it('says who is asked where, and who asks', () => {
    expect(read('people', doc, graph).says).toEqual(['Reviewer is asked at Inbox.', 'Lead agent and Ask a person ask a person.'])
  })

  it('says that people read the channels the factory posts to when the drawing has no inbox a person serves and no gate', () => {
    const open = structuredClone(doc)
    delete open.edges.serve
    const reading = read('people', open, readFactory(open))
    // Nobody is drawn behind the inbox any more: it is a channel like the conversation, and the gate's call has no person to answer it.
    expect(groupOf(reading, 'asked').nodes).toEqual(['chat', 'inbox'])
    // The tool and the gate still put their requests in the inbox: they ask a person, whoever reads it there.
    expect(groupOf(reading, 'askers').nodes).toEqual(['tool', 'gate'])
    // The partner writes into the conversation and nothing posts to it: the lens does not say that people read it.
    expect(reading.says).toEqual(['People read Inbox.', 'Ask a person and Reviewer approves ask a person.'])
  })

  it('says where work comes in when nothing is posted to the channels, and that nothing is posted to channels that stand alone', () => {
    const through = drawn(
      [
        { id: 'message', label: 'Chat message', role: 'source', by: 'system', every: 600 },
        { id: 'slack', label: 'Slack', concept: 'slack', by: 'system', takes: 1 },
        { id: 'teams', label: 'Teams', concept: 'teams', by: 'system', takes: 1, x: 400 },
        { id: 'agent', label: 'Chief of staff', by: 'agent', takes: 60 },
      ],
      [
        { id: 'a', from: 'message', to: 'slack' },
        { id: 'b', from: 'slack', to: 'agent' },
      ],
    )
    expect(groupOf(read('people', through.doc, through.graph), 'asked').nodes).toEqual(['slack', 'teams'])
    expect(read('people', through.doc, through.graph).says).toEqual(['Work comes in through Slack.', 'Nothing in this diagram asks a person.'])
    const alone = structuredClone(through.doc)
    delete alone.edges.a
    delete alone.edges.b
    expect(read('people', alone, readFactory(alone)).says).toEqual(['Nothing is posted to Slack and Teams.', 'Nothing in this diagram asks a person.'])
    // The agent posts its answer: people read the channel it posts to, and only that one is named.
    const posted = structuredClone(through.doc)
    posted.edges.b = { ...posted.edges.b, source: posted.edges.a.target, target: posted.edges.b.target }
    const answer = drawn([{ id: 'x' }, { id: 'y' }], [{ id: 'post', from: 'x', to: 'y', role: 'call', carries: 'message' }]).doc.edges.post
    posted.edges.post = { ...answer, source: { ...answer.source, nodeId: 'agent' }, target: { ...answer.target, nodeId: 'teams' } }
    expect(read('people', posted, readFactory(posted)).says[0]).toBe('People read Teams.')
  })

  it('says who the work is handed to where a person takes it from the line and nothing asks by a call', () => {
    const line = drawn(
      [
        { id: 'src', label: 'Ticket', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Coding agent', by: 'agent', takes: 60 },
        { id: 'reviewer', label: 'Reviewer', by: 'person', takes: 600 },
        { id: 'main', label: 'Main branch', by: 'system' },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'b', from: 'agent', to: 'reviewer' },
        { id: 'c', from: 'reviewer', to: 'main' },
      ],
    )
    const reading = read('people', line.doc, line.graph)
    expect(reading.groups.map((one) => one.nodes)).toEqual([['reviewer'], [], []])
    // One sentence, and not "People are asked nowhere in this diagram." of a drawing whose every ticket goes to a person.
    expect(reading.says).toEqual(['Work is handed to Reviewer.'])
    // A person who starts the work is handed nothing.
    const started = drawn([{ id: 'user', label: 'User', role: 'source', by: 'person', every: 600 }, { id: 'agent', by: 'agent' }], [{ id: 'a', from: 'user', to: 'agent' }])
    expect(read('people', started.doc, started.graph).says).toEqual(['People are asked nowhere in this diagram.', 'Nothing in this diagram asks a person.'])
  })

  it('a person asked straight by a call is not said to be asked nowhere', () => {
    const direct = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'owner', label: 'Owner', by: 'person', takes: 60 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'owner', role: 'call' },
      ],
    )
    expect(read('people', direct.doc, direct.graph).says).toEqual(['Agent asks a person.'])
  })

  it('never says that nothing asks a person where the lens would count an ask with a run', () => {
    // An inbox that work is handed into, a question put in a conversation by a person, and a question put there by an agent.
    const handedIn = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'inbox', label: 'Inbox', concept: 'inbox', role: 'wait', by: 'system' },
        { id: 'reviewer', label: 'Reviewer', by: 'person', takes: 300 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'ask', from: 'agent', to: 'inbox' },
        { id: 'serve', from: 'inbox', to: 'reviewer' },
      ],
    )
    expect(read('people', handedIn.doc, handedIn.graph).says).toEqual(['Reviewer is asked at Inbox.'])
    const byPerson = drawn(
      [
        { id: 'lead', label: 'Lead', role: 'source', by: 'person', every: 600 },
        { id: 'chat', label: 'Conversation', concept: 'conversation', by: 'system', takes: 1 },
      ],
      [{ id: 'q', from: 'lead', to: 'chat', role: 'call', carries: 'question' }],
    )
    expect(read('people', byPerson.doc, byPerson.graph).says).toEqual(['People read Conversation.'])
    const byAgent = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
        { id: 'chat', label: 'Conversation', concept: 'conversation', by: 'system', takes: 1 },
      ],
      [
        { id: 'a', from: 'src', to: 'agent' },
        { id: 'q', from: 'agent', to: 'chat', role: 'call', carries: 'approval' },
      ],
    )
    const reading = read('people', byAgent.doc, byAgent.graph)
    expect(groupOf(reading, 'askers').nodes).toEqual(['agent'])
    expect(reading.says).toEqual(['People read Conversation.', 'Agent asks a person.'])
    // A message is seen, not answered: who posts one asks nobody.
    const message = structuredClone(byAgent.doc)
    message.edges.q.factory = { ...message.edges.q.factory, carries: 'message' }
    const posted = read('people', message, readFactory(message))
    expect(groupOf(posted, 'askers').nodes).toEqual([])
    expect(posted.says).toEqual(['People read Conversation.', 'Nothing in this diagram asks a person.'])
  })

  it('says where people are asked when several people serve the waiting places', () => {
    const three = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        ...['Ann', 'Bob', 'Cy'].flatMap((name, i) => [
          { id: `q${i}`, label: `Queue ${i + 1}`, role: 'wait' as const, by: 'system' as const, x: 200 + i * 400 },
          { id: `p${i}`, label: name, by: 'person' as const, takes: 60, x: 400 + i * 400 },
        ]),
      ],
      [0, 1, 2].flatMap((i) => [
        { id: `in${i}`, from: 'src', to: `q${i}` },
        { id: `serve${i}`, from: `q${i}`, to: `p${i}` },
      ]),
    )
    expect(read('people', three.doc, three.graph).says[0]).toBe('People are asked at Queue 1, Queue 2 and Queue 3.')
    const two = structuredClone(three.doc)
    delete two.edges.serve2
    expect(read('people', two, readFactory(two)).says[0]).toBe('Ann is asked at Queue 1, and Bob at Queue 2.')
  })

  it('says what is true of a drawing with no person and nothing that asks', () => {
    const none = drawn([{ id: 'src', role: 'source', by: 'system', every: 600 }, { id: 'agent', by: 'agent' }], [{ id: 'e', from: 'src', to: 'agent' }])
    const reading = read('people', none.doc, none.graph)
    expect(reading.says).toEqual(['No person works anywhere in this factory.', 'Nothing in this diagram asks a person.'])
    expect(reading.groups.map((one) => one.nodes)).toEqual([[], [], []])
  })
})

/* ---------------------------------------------------------- a drawing of nothing */

describe('a diagram with no person, no store and no record', () => {
  const { doc, graph } = drawn(
    [
      { id: 'chat', label: 'Chat', role: 'source', by: 'system', every: 600 },
      { id: 'agent', label: 'Agent', by: 'agent', takes: 60 },
    ],
    [{ id: 'e1', from: 'chat', to: 'agent' }],
  )

  it('still answers under every lens, with sentences that are true', () => {
    expect(Object.fromEntries(READING.map((lens) => [lens, read(lens, doc, graph).says]))).toEqual({
      by: ['No person works anywhere in this factory.'],
      memory: ['This factory has no store of memory or context.'],
      unattended: ['Agent can be reached without a person.'],
      record: ['Nothing here keeps a record of what the agents do.', 'A connector from a shape to a record makes it leave one: select the shape, press /, type Traces and press Enter.'],
      people: ['No person works anywhere in this factory.', 'Nothing in this diagram asks a person.'],
    })
  })

  it('answers for an empty drawing too', () => {
    const empty = drawn([], [])
    for (const lens of READING) {
      const reading = read(lens, empty.doc, empty.graph)
      for (const one of reading.groups) expect([one.nodes, one.edges, one.count]).toEqual([[], [], 0])
      expect(reading.says, lens).toEqual(['Nothing here takes part in a run.'])
    }
  })

  it('says the one true thing of a diagram no run goes into: inside a shape that takes no part, or deeper than a run goes', () => {
    // A person is drawn four diagrams down, and inside a note: no run comes to either, so nobody "works" there,
    // and no lens may say of that stage "No person works anywhere in this factory." with a person in sight.
    const inner: NonNullable<Parameters<typeof factoryDoc>[2]> = {}
    for (let level = 1; level <= 4; level++) inner[`d${level}`] = { shapes: [{ id: `door${level}`, label: `Door ${level}`, by: 'code', inside: `d${level + 1}` }], connectors: [] }
    inner.d5 = { shapes: [{ id: 'sign', label: 'Sign off', by: 'person', takes: 60 }], connectors: [] }
    const { doc, graph } = drawn(
      [
        { id: 'src', role: 'source', by: 'system', every: 600 },
        { id: 'outer', label: 'Outer', by: 'code', inside: 'd1' },
        { id: 'note', label: 'A note', role: 'none', inside: 'd5' },
      ],
      [{ id: 'a', from: 'src', to: 'outer' }],
      inner,
    )
    // The graph goes three diagrams down and not into a shape that takes no part.
    expect(graph.stations.has('outer/door1/door2/door3')).toBe(true)
    expect(graph.stations.has('outer/door1/door2/door3/door4')).toBe(false)
    expect(graph.stations.has('note/sign')).toBe(false)
    for (const scope of ['outer/door1/door2/door3', 'note']) {
      for (const lens of READING) {
        const reading = read(lens, doc, graph, scope)
        expect(reading.says, `${lens} in ${scope}`).toEqual(['Nothing here takes part in a run.'])
        expect(reading.groups.flatMap((one) => one.nodes), `${lens} in ${scope}`).toEqual([])
      }
    }
    // One diagram up the lens still reads what is there.
    expect(read('by', doc, graph, 'outer/door1/door2').says).toEqual(['No person works anywhere in this factory.'])
    expect(groupOf(read('by', doc, graph, 'outer/door1/door2'), 'code').nodes).toEqual(['door3'])
  })
})

/* --------------------------------------------------- the budget, and the imports */

describe('the row "What the lens reads" of 5.5', () => {
  itByTheClock('reads the reference in under 5 ms under each lens (the median of twenty)', () => {
    const doc = agentPlatform()
    const graph = readFactory(doc)
    for (const lens of READING) readLens(lens, doc, graph, null, '')
    for (const lens of READING) {
      const took: number[] = []
      for (let i = 0; i < 20; i++) {
        const before = performance.now()
        readLens(lens, doc, graph, null, '')
        took.push(performance.now() - before)
      }
      took.sort((a, b) => a - b)
      expect((took[9] + took[10]) / 2, lens).toBeLessThan(5)
    }
  })
})

// What the folder may import is its row in `src/layering.test.ts`.
describe('the folder is pure', () => {
  it('writes the rules of 2.7 in a file that imports the model\'s and the engine\'s types and nothing else', () => {
    const rules = readFileSync(fileURLToPath(new URL('./rules.ts', import.meta.url)), 'utf8')
    const imports = rules.split('\n').filter((line) => line.startsWith('import'))
    expect(imports).toEqual(["import type { StationId, WorkKindId } from '../../model/types'", "import type { FactoryGraph, Link, Station } from '../engine/types'"])
  })
})
