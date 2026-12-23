import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { readByRow, roadOf } from '../door'
import type { Drawn } from '../laid'
import { leftOutOf } from '../leftOut'
import type { Imported } from '../result'
import { keptSays, openedSays, refusedSays } from '../words'
import { mermaid } from './format'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { NO_MESSAGE } from './sequence'
import { block, message, sequenceDiagram, sequenceWalked } from './testing/sequenceText'
import { address, bytesOf, tag } from './testing/text'

const walked = (statements: readonly string[], header?: string): unknown => sequenceWalked(sequenceDiagram(statements, header))

/** The drawing of the statements of a sequence diagram, and the count of each kind that was left out of it. */
function read(statements: readonly string[], header?: string): { drawn: Drawn; left: Record<string, number> } {
  const out = sequenceWalked(sequenceDiagram(statements, header))
  if (!('drawn' in out)) throw new Error(`not drawn: ${JSON.stringify(out)}`)
  return { drawn: out.drawn, left: Object.fromEntries(leftOutOf(out.tally).map((one) => [one.kind, one.count])) }
}

const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)
const people = (drawn: Drawn): string[] => drawn.shapes.filter((shape) => shape.kind === 'person').map((shape) => shape.label)
/** Each connector as its two ends, with its words where it wears them and whether it is dashed. */
const lines = (drawn: Drawn): string[] =>
  drawn.connectors.map(({ from, to, label, style }) => {
    const [one, other] = [from, to].map((end) => ('shape' in end ? drawn.shapes[end.shape].label : '?'))
    return `${one} > ${other}${style?.dash === 'dashed' ? ' (dashed)' : ''}${label === undefined ? '' : `: ${label}`}`
  })

describe('a Mermaid sequence diagram', () => {
  it('opens the first example of the page of its grammar: a box for each participant in the order of the file and one connector for each sender and receiver', () => {
    const { drawn, left } = read(['    Alice->>John: Hello John, how are you?', '    John-->>Alice: Great!', '    Alice-)John: See you later!'])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Alice' },
      { kind: 'box', label: 'John' },
    ])
    expect(drawn.zones).toEqual([])
    expect(lines(drawn)).toEqual(['Alice > John', 'John > Alice (dashed): Great!'])
    expect(left).toEqual({ arrowKinds: 1 })
  })

  it('stands a declared participant where it is declared, before one that a message names first, and draws an actor as a person', () => {
    const { drawn, left } = read(['participant Till', 'actor Guest', message('Cook', 'Till'), message('Guest', 'Cook', 'order')])
    expect(labels(drawn)).toEqual(['Till', 'Guest', 'Cook'])
    expect(people(drawn)).toEqual(['Guest'])
    expect(lines(drawn)).toEqual(['Cook > Till: go', 'Guest > Cook: order'])
    expect(left).toEqual({})
  })

  it('shows the words after `as` and knows the participant by its id, whenever it is declared', () => {
    const { drawn } = read(['participant T as The till', message('T', 'C'), 'actor C as Cook of the day', 'participant Plain as '])
    expect(labels(drawn)).toEqual(['The till', 'Cook of the day', 'Plain'])
    expect(people(drawn)).toEqual(['Cook of the day'])
    expect(lines(drawn)).toEqual(['The till > Cook of the day: go'])
  })

  it('reads a name of several words and one with a dash, and blanks around an arrow', () => {
    const { drawn } = read(['Front desk ->> back-office : sort', 'back-office-->>Front desk: sorted'])
    expect(labels(drawn)).toEqual(['Front desk', 'back-office'])
    expect(lines(drawn)).toEqual(['Front desk > back-office: sort', 'back-office > Front desk (dashed): sorted'])
  })

  it.each([
    ['->', false, 1],
    ['-->', true, 1],
    ['->>', false, 0],
    ['-->>', true, 0],
    ['<<->>', false, 1],
    ['<<-->>', true, 1],
    ['-x', false, 1],
    ['--x', true, 1],
    ['-)', false, 1],
    ['--)', true, 1],
  ])('reads %s as a message from the left name to the right one', (arrow, dotted, kinds) => {
    const { drawn, left } = read([message('Till', 'Cook', 'fry', arrow)])
    expect(lines(drawn)).toEqual([`Till > Cook${dotted ? ' (dashed)' : ''}: fry`])
    expect(left).toEqual({ ...(kinds > 0 && { arrowKinds: kinds }) })
  })

  it('reads a message that ends at the middle of a lifeline as the message between its two names, and counts its arrow', () => {
    const { drawn, left } = read(['Till->>()Cook: one', 'Till()->>Cook: two', 'Cook()-->>()Till: three'])
    expect(labels(drawn)).toEqual(['Till', 'Cook'])
    expect(lines(drawn)).toEqual(['Till > Cook', 'Cook > Till (dashed): three'])
    expect(left).toEqual({ arrowKinds: 3 })
  })

  it('draws no connector for a message of a participant to itself', () => {
    const { drawn, left } = read([message('Cook', 'Cook', 'taste'), message('Cook', 'Till')])
    expect(labels(drawn)).toEqual(['Cook', 'Till'])
    expect(lines(drawn)).toEqual(['Cook > Till: go'])
    expect(left).toEqual({})
  })

  it('reads the messages inside blocks where they stand, and counts each block once whatever its branches', () => {
    const { drawn, left } = read([
      ...block('alt is open', [message('Guest', 'Till'), 'else is shut', message('Guest', 'Door')]),
      ...block('opt hungry', block('loop every dish', [message('Till', 'Cook')])),
      ...block('par to the cook', [message('Till', 'Cook'), 'and to the bar', message('Till', 'Bar')]),
      ...block('critical the bill', [message('Till', 'Bank'), 'option no line', message('Till', 'Till')]),
      ...block('break', [message('Bank', 'Till')]),
    ])
    expect(labels(drawn)).toEqual(['Guest', 'Till', 'Door', 'Cook', 'Bar', 'Bank'])
    expect(lines(drawn)).toEqual(['Guest > Till: go', 'Guest > Door: go', 'Till > Cook', 'Till > Bar: go', 'Till > Bank: go', 'Bank > Till: go'])
    expect(left).toEqual({ blocks: 6 })
  })

  it('counts a coloured background as a style and closes it by its `end`, so that the `end` of the block around it still closes that block', () => {
    const { drawn, left } = read(block('loop daily', [...block('rect rgb(0, 255, 0)', [message('Till', 'Cook')]), message('Cook', 'Till')]).concat('end'))
    expect(lines(drawn)).toEqual(['Till > Cook: go', 'Cook > Till: go'])
    expect(left).toEqual({ styles: 1, blocks: 1, notRead: 1 })
  })

  it('counts a note on a side of a participant and one over two, and stands a participant that a note names first where the note is', () => {
    const { drawn, left } = read(['Note right of Cook: hot', 'note left of Till: cold', 'Note over Till,Bar: both', message('Bar', 'Cook'), 'Note under Bar: no such side', 'Note over Till,Bar,Cook: too many', 'Note right of Till,Bar: one side'])
    expect(labels(drawn)).toEqual(['Cook', 'Till', 'Bar'])
    expect(left).toEqual({ notes: 3, notRead: 3 })
  })

  it('counts an activation by its statement and by the plus after an arrow, and nothing for its end', () => {
    const { drawn, left } = read(['Till->>+Cook: fry', 'activate Cook', 'Cook-->>-Till: fried', 'deactivate Cook'])
    expect(lines(drawn)).toEqual(['Till > Cook: fry', 'Cook > Till (dashed): fried'])
    expect(left).toEqual({ activations: 2 })
  })

  it('counts the numbering once for each statement that asks for it', () => {
    expect(read(['autonumber', message('Till', 'Cook'), 'autonumber 10 5']).left).toEqual({ numbering: 2 })
  })

  it('draws a participant that is created on the way from the start, and counts it and one that is destroyed', () => {
    const { drawn, left } = read([message('Till', 'Cook'), 'create participant Runner', message('Cook', 'Runner'), 'create actor H as Helper', message('Runner', 'H'), 'destroy Runner', 'create Runner'])
    expect(labels(drawn)).toEqual(['Till', 'Cook', 'Runner', 'Helper'])
    expect(people(drawn)).toEqual(['Helper'])
    expect(left).toEqual({ created: 2, destroyed: 1, notRead: 1 })
  })

  it('counts a box around participants as a group and draws its participants like the others', () => {
    const { drawn, left } = read(['box Aqua Kitchen', 'participant Cook', 'actor Chef', 'end', 'box rgb(33,66,99)', 'participant Till', 'end', message('Till', 'Cook'), 'end'])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Cook' },
      { kind: 'person', label: 'Chef' },
      { kind: 'box', label: 'Till' },
    ])
    expect(left).toEqual({ groups: 2, notRead: 1 })
  })

  it('closes a block inside a box before the box, and opens no box inside a box', () => {
    const { left } = read(['box Kitchen', 'loop daily', 'end', 'box Bar', 'end', 'end', message('Till', 'Cook')])
    expect(left).toEqual({ blocks: 1, groups: 1, notRead: 2 })
  })

  it('steps over the settings in braces after an id, as far as their line, and never reads a word of them', () => {
    const { drawn, left } = read(['participant Till@{ "type" : "boundary" }', 'actor Store@{ "type": "database", "alias": "Never shown" } as Cold store', 'participant Bar@{ "type": "queue" } and more', message('Till', 'Store')])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Till' },
      { kind: 'person', label: 'Cold store' },
    ])
    expect(left).toEqual({ settings: 2, notRead: 1 })
  })

  it('ends the braces of a participant with their line: one that closes further down is not read, and the messages between are', () => {
    const { drawn, left } = read(['participant Till@{', message('Till', 'Cook', 'one'), message('Cook', 'Bar', 'two'), '}', message('Bar', 'Door', 'three')])
    expect(labels(drawn)).toEqual(['Till', 'Cook', 'Bar', 'Door'])
    expect(lines(drawn)).toEqual(['Till > Cook: one', 'Cook > Bar: two', 'Bar > Door: three'])
    expect(left).toEqual({ notRead: 2 })
  })

  it('counts a link of a participant, one or several in braces, and keeps no word and no address of it', () => {
    const { drawn, left } = read(['participant Till', `link Till: Board @ ${address('board')}`, `links Till: {"Board": "${address('a;b')}", "Cook->>Till": "x"}`, message('Till', 'Cook')])
    expect(labels(drawn)).toEqual(['Till', 'Cook'])
    expect(lines(drawn)).toEqual(['Till > Cook: go'])
    expect(left).toEqual({ links: 2 })
    expect(JSON.stringify(drawn)).not.toContain('example')
  })

  it('reads two statements on one line that a semicolon parts, and a written semicolon as a sign of the words', () => {
    const { drawn, left } = read(['Till->>Cook: fry; Cook-->>Till: fried #59; salted'])
    expect(lines(drawn)).toEqual(['Till > Cook: fry', 'Cook > Till (dashed): fried ; salted'])
    expect(left).toEqual({})
  })

  it('reads the words of its grammar in any case of letters, and a name as it is written', () => {
    const { drawn, left } = read(['PARTICIPANT till', 'Actor Till', ...block('LOOP daily', ['NOTE OVER till: open', message('till', 'Till')]).slice(0, -1), 'END'])
    expect(labels(drawn)).toEqual(['till', 'Till'])
    expect(people(drawn)).toEqual(['Till'])
    expect(left).toEqual({ notes: 1, blocks: 1 })
  })

  it('reads a name that begins with a word of the grammar where the statement is a message', () => {
    const { drawn, left } = read(['End user->>Note taker: write', 'Note taker-->>End user: written'])
    expect(labels(drawn)).toEqual(['End user', 'Note taker'])
    expect(left).toEqual({})
  })

  it.each([
    ['participant', 'participant Host Guest->>Porter: knock'],
    ['actor', 'actor Host Guest->>Porter: knock'],
    ['the word in capitals', 'PARTICIPANT Host Guest->>Porter: knock'],
    ['create before the word', 'create participant Host Guest->>Porter: knock'],
    ['create before the word, each in its own case of letters', 'Create ACTOR Host Guest->>Porter: knock'],
    ['actor alone before a blank and an arrow', 'actor ->>Porter: knock'],
    ['participant alone before a blank and an arrow', 'participant ->>Porter: knock'],
  ])('sends the message of a line that begins with %s and holds an arrow: the words before the arrow name its sender', (_what, statement) => {
    const sender = statement.slice(0, statement.indexOf('->>')).trim()
    const { drawn, left } = read([message('Till', 'Bar'), statement, message('Bar', 'Till', 'back')])
    expect(labels(drawn)).toEqual(['Till', 'Bar', sender, 'Porter'])
    expect(lines(drawn)).toEqual(['Till > Bar: go', `${sender} > Porter: knock`, 'Bar > Till: back'])
    expect(left).toEqual({})
  })

  it.each([
    ['names with a blank that are declared nowhere', ['Actor 1->>Actor 2: ask', 'Actor 2->>Actor 1: answer'], ['Actor 1', 'Actor 2'], ['Actor 1 > Actor 2: ask', 'Actor 2 > Actor 1: answer']],
    [
      'declared names that begin with the word',
      ['participant Participant A', 'participant Participant B', 'Participant A->>Participant B: ask'],
      ['Participant A', 'Participant B'],
      ['Participant A > Participant B: ask'],
    ],
    ['the word, a name, blanks and an arrow', ['actor User ->> System: login'], ['actor User', 'System'], ['actor User > System: login']],
    ['the word and two names', ['participant a b->>c: d'], ['participant a b', 'c'], ['participant a b > c: d']],
  ])('opens a file whose every message begins with participant or actor: %s', (_what, statements, shapes, connectors) => {
    const { drawn, left } = read(statements)
    expect(labels(drawn)).toEqual(shapes)
    expect(lines(drawn)).toEqual(connectors)
    expect(left).toEqual({})
  })

  it.each([
    ['participant alone', 'participant'],
    ['actor alone', 'actor'],
    ['the word in capitals alone', 'ACTOR'],
    ['create before the word and no name', 'create participant'],
    ['settings that are never closed', 'participant Host @{ "type": "queue"'],
    ['two names with a comma between them', 'actor Host, Guest'],
    ['an arrow and no words after a colon', 'participant Host->>Porter'],
  ])('counts a line that begins with participant or actor and sends nothing as a thing that was not read: %s', (_what, statement) => {
    const { drawn, left } = read([message('Till', 'Bar'), statement, message('Bar', 'Till', 'back')])
    expect(labels(drawn)).toEqual(['Till', 'Bar'])
    expect(lines(drawn)).toEqual(['Till > Bar: go', 'Bar > Till: back'])
    expect(left).toEqual({ notRead: 1 })
  })

  it('sends the message of a name that is glued to its arrow, or that begins with a word that declares nobody', () => {
    const { drawn, left } = read(['actor->>Porter: knock', 'Create order->>Porter: stamp', 'Activate desk->>Porter: ring'])
    expect(labels(drawn)).toEqual(['actor', 'Porter', 'Create order', 'Activate desk'])
    expect(lines(drawn)).toEqual(['actor > Porter: knock', 'Create order > Porter: stamp', 'Activate desk > Porter: ring'])
    expect(left).toEqual({})
  })

  it('makes text of a label: a tag is taken off, a line break breaks the line and a code is its sign', () => {
    const { drawn } = read([`participant T as ${tag('b')}Till${tag('/b')}${tag('br/')}two #35;1`, `T->>Cook: ${tag('i')}fry${tag('/i')}`])
    expect(labels(drawn)).toEqual(['Till\ntwo #1', 'Cook'])
    expect(lines(drawn)).toEqual(['Till\ntwo #1 > Cook: fry'])
  })

  it('steps over a comment, a directive, a line that begins with a hash and a description, and reads none of them', () => {
    const plain = read([message('Till', 'Cook')])
    expect(read(['%% Bar->>Till: no', '%%{init: {"theme": "dark"}}%%', '# Bar->>Till: no', 'accTitle: Bar->>Till', 'accDescr {', 'Bar->>Till: no', '}', message('Till', 'Cook')])).toEqual(plain)
  })

  it.each([
    ['a half arrow', 'Till-|\\Cook: fry'],
    ['a message without its colon', 'Till->>Cook'],
    ['two arrows in a row', 'Till->>Cook->>Bar: fry'],
    ['a message from nobody', '->>Cook: fry'],
    ['a message to nobody', 'Till->>: fry'],
    ['a title', 'title The evening'],
    ['an `end` that closes nothing', 'end'],
    ['a branch of no block', 'else otherwise'],
    ['a name longer than an id may be', message('Till', 'c'.repeat(MERMAID_LIMITS.id + 1))],
    ['a declared name longer than an id may be', `participant ${'c'.repeat(MERMAID_LIMITS.id + 1)}`],
  ])('counts %s as a thing that was not read, and draws nothing of it', (_what, statement) => {
    const { drawn, left } = read([message('Till', 'Bar'), statement])
    expect(labels(drawn)).toEqual(['Till', 'Bar'])
    expect(lines(drawn)).toEqual(['Till > Bar: go'])
    expect(left).toEqual({ notRead: 1 })
  })

  it('reads a name of the longest id', () => {
    const long = 'c'.repeat(MERMAID_LIMITS.id)
    expect(labels(read([message('Till', long)]).drawn)).toEqual(['Till', long])
  })

  it('answers the same drawing and the same counts for the same text, read twice', () => {
    const statements = ['actor Guest', ...block('alt', [message('Guest', 'Till'), 'Note over Till: busy']), 'Till--)Guest: wait', 'autonumber']
    expect(read(statements)).toEqual(read(statements))
  })
})

describe('a text under the header of a sequence diagram that holds no message', () => {
  it.each([
    ['nothing more', []],
    ['a comment alone', ['%% Till->>Cook: fry']],
    ['participants alone', ['participant Till', 'actor Guest']],
    ['a note and a block alone', ['Note over Till: shut', ...block('loop', [])]],
    ['lines that are no message', ['Dear reader', 'colour=green']],
  ])('is refused in words of its own where it holds %s', (_what, statements) => {
    expect(walked(statements)).toEqual({ refused: NO_MESSAGE })
  })

  it('is said in one sentence, where it is opened and where a drop keeps it', async () => {
    const bytes = bytesOf(sequenceDiagram(['participant Till']))
    const out = await importer.read(bytes, 'evening.mmd')
    if (!('refused' in out)) throw new Error('opened')
    expect(out.refused).toEqual({ kind: 'own', key: 'sequenceNoMessage' })
    expect(refusedSays(mermaid, { name: 'evening.mmd', bytes: bytes.length }, out.refused, 'opened', importer)).toBe('“evening.mmd” is a Mermaid sequence diagram that holds no message, so nothing was opened.')
    expect(keptSays(mermaid, bytes.length, out.refused, importer)).toBe('It is a Mermaid sequence diagram that holds no message, so it was kept as a file.')
  })
})

describe('a Mermaid sequence file that is opened', () => {
  const EVENING = sequenceDiagram([
    'actor Guest',
    'participant Till',
    'Guest->>+Till: A table for two',
    ...block('alt a table is free', ['Till->>Floor: Seat two', 'Floor-->>Till: Table 4', 'else the house is full', 'Till-->>Guest: Come back at nine']),
    'Note over Till,Floor: The floor decides',
    'Till-->>-Guest: This way',
  ])
  const open = async (): Promise<Extract<Imported, { doc: ArchDocument }>> => {
    const out = await importer.read(bytesOf(EVENING), 'evening.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    return out
  }

  it('is a diagram that the app reads back whole: a shape for each participant, a person for an actor, a connector for each pair', async () => {
    const made = await open()
    expect(made.counts).toEqual({ parts: 1, shapes: 3, connectors: 4 })
    expect(made.laidOut).toBe(true)
    const nodes = Object.values(made.doc.nodes)
    expect(nodes.map((node) => node.label)).toEqual(['Guest', 'Till', 'Floor'])
    expect(nodes.map((node) => node.kind)).toEqual(['person', 'box', 'box'])
    expect(Object.values(made.doc.edges).map((edge) => edge.label ?? '')).toEqual(['A table for two', 'Seat two', 'Table 4', ''])
    expect(parseDocument(JSON.parse(JSON.stringify(made.doc)))).toMatchObject({ doc: made.doc, warnings: [] })
  })

  it('tells its messages, the heads of its block and its note in the order of the file as the steps of one story, named after the file', async () => {
    const made = await open()
    expect(made.storySteps).toBe(8)
    expect(made.doc.factory?.scenarios).toMatchObject([
      {
        id: 's1',
        name: 'evening',
        steps: [
          { id: 'st1', hops: [{ edge: 'e1' }], say: 'Guest to Till: A table for two' },
          { id: 'st2', hops: [], say: 'If a table is free:', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
          { id: 'st3', hops: [{ edge: 'e2' }], say: 'Till to Floor: Seat two' },
          { id: 'st4', hops: [{ edge: 'e3' }], say: 'Floor to Till: Table 4' },
          { id: 'st5', hops: [], say: 'Else if the house is full:', at: { node: 'n2' }, lights: [{ node: 'n2' }] },
          { id: 'st6', hops: [{ edge: 'e4' }], say: 'Till to Guest: Come back at nine' },
          { id: 'st7', hops: [], say: 'Note at Till and Floor: The floor decides', at: { node: 'n2' }, lights: [{ node: 'n2' }, { node: 'n3' }] },
          { id: 'st8', hops: [{ edge: 'e4' }], say: 'Till to Guest: This way', startsAgain: true },
        ],
      },
    ])
  })

  it('says after opening that its steps are a story, and what was left out, each kind with its count', async () => {
    const made = await open()
    expect(made.leftOut).toEqual([
      { kind: 'activations', count: 1 },
      { kind: 'blocks', count: 1 },
    ])
    expect(openedSays(mermaid, 'evening.mmd', made, importer)).toBe(
      'Opened “evening.mmd” as a new diagram, laid out by Superglass in its own colours. Its 8 steps are a story: press Play to walk them, and open Story to read their words. Left out: 1 activation; 1 block, read as one run of messages. The Mermaid file stays as it is.',
    )
  })

  it('goes by the door that the command and the tool of an agent share: the Mermaid reader makes the same diagram, the story has its line and its key, and each kind that was left out has its line', async () => {
    const bytes = bytesOf(EVENING)
    const road = roadOf(bytes, bytes.length, 'evening.mmd')
    if (road.to !== 'reader' || !road.format.load) throw new Error(`no reader: ${road.to}`)
    expect(road.format).toBe(mermaid)
    const read = await readByRow(road.format, road.format.load, bytes, 'evening.mmd', 'evening.mmd')
    if ('refused' in read) throw new Error(read.refused)
    expect(Object.values(read.doc.nodes).map((node) => node.label)).toEqual(['Guest', 'Till', 'Floor'])
    expect(Object.keys(read.doc.edges)).toHaveLength(4)
    expect(read.lines).toEqual(['Read “evening.mmd”: 1 diagram, 3 shapes, 4 connectors.', 'Its 8 steps are a story.', 'Left out: 1 activation.', 'Left out: 1 block, read as one run of messages.'])
    expect(read.json).toMatchObject({ format: mermaid.word, parts: [{ number: 1, shapes: 3, connectors: 4 }], partsNotRead: 0, story: { steps: 8 }, leftOut: [{ kind: 'activations', count: 1, says: '1 activation' }, { kind: 'blocks' }] })
  })
})

describe('the notes and the blocks of a Mermaid sequence file in its story', () => {
  const told = async (statements: readonly string[]): Promise<{ says: string[]; left: Record<string, number> }> => {
    const out = await importer.read(bytesOf(sequenceDiagram(statements)), 'bakery.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    return { says: (out.doc.factory?.scenarios[0]?.steps ?? []).map((step) => step.say), left: Object.fromEntries(out.leftOut.map((one) => [one.kind, one.count])) }
  }

  it('tells a note on a side, a note over two and a note that names its participant before any message, each where it stands in the file', async () => {
    const { says, left } = await told(['Note right of Oven: Lit at four', 'Baker->>Oven: Loaves in', 'Note left of Baker: Flour on the floor', 'Note over Oven,Baker: Forty minutes', 'Oven-->>Baker: Loaves out'])
    expect(says).toEqual(['Note at Oven: Lit at four', 'Baker to Oven: Loaves in', 'Note at Baker: Flour on the floor', 'Note at Oven and Baker: Forty minutes', 'Oven to Baker: Loaves out'])
    expect(left).toEqual({})
  })

  it('tells the head of each kind of block and of each further branch as a sentence, and counts each block once', async () => {
    const { says, left } = await told([
      ...block('loop every hour', [message('Baker', 'Oven', 'Look')]),
      ...block('par the shop opens', [message('Baker', 'Shop', 'Bread'), 'and the van leaves', message('Baker', 'Van', 'Crates')]),
      ...block('critical the dough rises', [message('Baker', 'Oven', 'Bake'), 'option it does not', message('Baker', 'Shop', 'Sorry')]),
      ...block('opt', [message('Shop', 'Baker', 'More')]),
      ...block('break the oven is cold', [message('Oven', 'Baker', 'Stop')]),
    ])
    expect(says.filter((caption) => caption.endsWith(':'))).toEqual([
      'Repeat, every hour:',
      'At the same time, the shop opens:',
      'And, the van leaves:',
      'Critical, the dough rises:',
      'Option, it does not:',
      'Optionally:',
      'Break, the oven is cold:',
    ])
    expect(says).toHaveLength(14)
    expect(left).toEqual({ blocks: 5 })
  })
})
