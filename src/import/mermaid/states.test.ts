import { describe, expect, it } from 'vitest'
import { KINDS } from '../../model/defaults'
import type { Drawn } from '../laid'
import { leftOutOf } from '../leftOut'
import { importer } from './index'
import { MERMAID_LIMITS } from './limits'
import { drawnOf } from './read'
import { NO_STATEMENT } from './states'
import { SIGN, address, bytesOf, holding, stateDiagram, tag, transition } from './testing/text'

/** The drawing of the statements of a state diagram, and the count of each kind that was left out of it. */
function read(statements: readonly string[], header?: string): { drawn: Drawn; left: Record<string, number> } {
  const walked = drawnOf(bytesOf(stateDiagram(statements, header)))
  if (!('drawn' in walked)) throw new Error(`not drawn: ${JSON.stringify(walked)}`)
  return { drawn: walked.drawn, left: Object.fromEntries(leftOutOf(walked.tally).map((one) => [one.kind, one.count])) }
}

const state = (label: string, zone?: number): Drawn['shapes'][number] => ({ kind: 'roundedBox', label, ...(zone !== undefined && { zone }) })
const sign = (look: 'dot' | 'ringedDot', zone?: number): Drawn['shapes'][number] => ({ kind: 'ellipse', label: '', ...(zone !== undefined && { zone }), sign: look })
const start = (zone?: number): Drawn['shapes'][number] => sign('dot', zone)
const end = (zone?: number): Drawn['shapes'][number] => sign('ringedDot', zone)
const arrow = { style: { arrowEnd: 'arrow' } } as const
const labels = (drawn: Drawn): string[] => drawn.shapes.map((shape) => shape.label)

describe('a text under the header of a state diagram', () => {
  const walked = (statements: readonly string[], header?: string): unknown => drawnOf(bytesOf(stateDiagram(statements, header)))

  it.each([
    ['lines of one word', ['Dear', 'reader'], undefined],
    ['a key and its value on each line with no colon', ['colour=green', 'berth=/opt/pier/7'], undefined],
    ['a name with a colon and no words, and a note beside it', ['Pier :', 'note right of Pier : damp'], undefined],
    ['one word after the header on its line', [], 'stateDiagram-v2 LR'],
  ])('is no diagram where it holds %s: no transition, no state with its description, no declared state and no state that holds states', (_, statements, header) => {
    expect(walked(statements, header)).toEqual({ refused: NO_STATEMENT })
  })

  it.each([
    ['a transition', transition('Idle', 'Busy')],
    ['a state with its description', 'Idle : waits for work'],
    ['a declared state', 'state Idle'],
    ['a state that holds states', 'state Idle {'],
  ])('is a diagram where one line is %s, and its lines of one word are states', (_, line) => {
    expect(walked(['Dear', line, 'reader'])).toMatchObject({ drawn: { shapes: expect.arrayContaining(['Dear', 'reader'].map((label) => expect.objectContaining({ label }))) } })
  })
})

describe('a state diagram, read into shapes, zones and connectors', () => {
  it.each(['stateDiagram-v2', 'stateDiagram'])('reads a state under the header %s by its id alone, by words in quotes before its id and by words after a colon: a rounded box each', (header) => {
    expect(read(['Idle', 'state "Waits for work" as Waiting', 'Busy : Works on it'], header)).toEqual({
      drawn: { shapes: [state('Idle'), state('Waits for work'), state('Works on it')], zones: [], connectors: [], direction: 'down' },
      left: {},
    })
  })

  it('keeps one shape for an id that is written again, under the words that are written last', () => {
    const { drawn } = read(['Busy : first', transition('Busy', 'Idle'), 'state "second" as Busy', 'Idle', 'Busy : last'])
    expect(drawn.shapes).toEqual([state('last'), state('Idle')])
  })

  it('reads a transition as a connector with an arrow at its end and its words as the label, in the order of the file, and keeps one from a state to itself', () => {
    const { drawn, left } = read([transition('Idle', 'Busy', 'work comes'), transition('Busy', 'Busy'), 'Busy-->Idle:done'])
    expect(drawn.shapes).toEqual([state('Idle'), state('Busy')])
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, label: 'work comes', ...arrow },
      { from: { shape: 1 }, to: { shape: 1 }, ...arrow },
      { from: { shape: 1 }, to: { shape: 0 }, label: 'done', ...arrow },
    ])
    expect(left).toEqual({})
  })

  it('ends a statement at the line end alone: a semicolon and a colon are signs of the words of a transition', () => {
    const { drawn } = read([transition('Idle', 'Busy', 'first; then: the rest')])
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'first; then: the rest', ...arrow }])
  })

  it('reads the sign before the arrow as the start, a dot, and after it as the end, a ringed dot: a small ellipse each with no words, one of each at the most', () => {
    const { drawn } = read([transition(SIGN, 'Idle'), transition(SIGN, 'Busy'), transition('Idle', SIGN), transition('Busy', SIGN), transition(SIGN, SIGN)])
    expect(drawn.shapes).toEqual([start(), state('Idle'), state('Busy'), end()])
    expect(drawn.connectors.map(({ from, to }) => [from, to])).toEqual([
      [{ shape: 0 }, { shape: 1 }],
      [{ shape: 0 }, { shape: 2 }],
      [{ shape: 1 }, { shape: 3 }],
      [{ shape: 2 }, { shape: 3 }],
      [{ shape: 0 }, { shape: 3 }],
    ])
  })

  it('reads a state that holds states as a zone under its words, with its states inside it and a start and an end of its own', () => {
    const inside = [transition(SIGN, 'Reading'), transition('Reading', 'Writing'), transition('Writing', SIGN)]
    const { drawn, left } = read([transition(SIGN, 'Open'), ...holding('Open', inside, 'Open for work'), transition('Open', SIGN)])
    expect(drawn.zones).toEqual([{ label: 'Open for work' }])
    expect(drawn.shapes).toEqual([start(), start(0), state('Reading', 0), state('Writing', 0), end(0), end()])
    expect(drawn.connectors.map(({ from, to }) => [from, to])).toEqual([
      [{ shape: 0 }, { zone: 0 }],
      [{ shape: 1 }, { shape: 2 }],
      [{ shape: 2 }, { shape: 3 }],
      [{ shape: 3 }, { shape: 4 }],
      [{ zone: 0 }, { shape: 5 }],
    ])
    expect(left).toEqual({})
  })

  it('reads states that hold states one in another: each zone under its id, after the one around it', () => {
    const { drawn } = read(holding('Outer', ['Near', ...holding('Inner', ['Deep'])]))
    expect(drawn.zones).toEqual([{ label: 'Outer' }, { label: 'Inner', zone: 0 }])
    expect(drawn.shapes).toEqual([state('Near', 0), state('Deep', 1)])
  })

  it('makes a state that holds states one zone and never a shape too, whether a transition names it before its braces or after them, and leaves out one from it to itself', () => {
    const { drawn, left } = read([transition('Idle', 'Open'), transition('Open', 'Open'), ...holding('Open', ['Reading']), transition('Open', 'Idle'), transition('Reading', 'Open')])
    expect(drawn.zones).toEqual([{ label: 'Open' }])
    expect(drawn.shapes).toEqual([state('Idle'), state('Reading', 0)])
    expect(drawn.connectors.map(({ from, to }) => [from, to])).toEqual([
      [{ shape: 0 }, { zone: 0 }],
      [{ zone: 0 }, { shape: 0 }],
      [{ shape: 1 }, { zone: 0 }],
    ])
    expect(left).toEqual({ looseConnectors: 1 })
  })

  it('stands a state in the one in which it is first named, and a state that holds states where its braces are first written', () => {
    const { drawn } = read(['Late', ...holding('Room', ['Late', transition('Early', 'Shelf')]), ...holding('Shelf', ['Book'])])
    expect(drawn.zones).toEqual([{ label: 'Room' }, { label: 'Shelf' }])
    expect(drawn.shapes).toEqual([state('Late'), state('Early', 0), state('Book', 1)])
    expect(drawn.connectors).toEqual([{ from: { shape: 1 }, to: { zone: 1 }, ...arrow }])
  })

  it('reads a choice as a diamond with no words, and a fork and a join as a plain box with no words that is counted once as an other shape', () => {
    const { drawn, left } = read(['state Which <<choice>>', 'state Split <<fork>>', 'state Split <<fork>>', 'state Meet <<join>>', transition('Which', 'Split', 'both'), 'Which : never shown'])
    expect(drawn.shapes).toEqual([
      { kind: 'diamond', label: '' },
      { kind: 'box', label: '' },
      { kind: 'box', label: '' },
    ])
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'both', ...arrow }])
    expect(left).toEqual({ otherShapes: 2 })
  })

  it.each([
    ['LR', 'right', {}],
    ['TB', 'down', {}],
    ['RL', 'right', { layoutHints: 1 }],
    ['BT', 'down', { layoutHints: 1 }],
  ] as const)('runs as `direction %s` at the top of the diagram asks: to the %s', (asked, direction, left) => {
    expect(read([`direction ${asked}`, 'state Idle'])).toMatchObject({ drawn: { direction }, left })
  })

  it('counts a direction inside a state that holds states as a hint, and does not read one that names no way', () => {
    expect(read(holding('Room', ['direction LR', 'Idle']))).toMatchObject({ drawn: { direction: 'down' }, left: { layoutHints: 1 } })
    expect(read(['direction sideways', 'state Idle'])).toMatchObject({ drawn: { direction: 'down' }, left: { notRead: 1 } })
  })

  it('leaves a note out and counts it, on one line and on lines of its own up to the line that closes it: none of its lines is read', () => {
    const { drawn, left } = read(['Idle', 'note right of Idle : Rest --> Never', 'note left of Idle', 'Ghost --> Idle', '  end  note  ', 'note "Free --> Words" as Aside', transition('Idle', 'Busy')])
    expect(labels(drawn)).toEqual(['Idle', 'Busy'])
    expect(drawn.connectors).toHaveLength(1)
    expect(left).toEqual({ notes: 3 })
  })

  it('counts the divider of regions as a hint for the layout: the states of both sides stand in the one zone', () => {
    const { drawn, left } = read(holding('Room', ['Left', '--', 'Right']))
    expect(drawn.shapes).toEqual([state('Left', 0), state('Right', 0)])
    expect(left).toEqual({ layoutHints: 1 })
  })

  it('counts the statements of styles and a class after an id as styles and a click as a link, and reads past a description, a comment and a directive', () => {
    const { drawn, left } = read([
      'classDef hot fill:#f00',
      'class Idle hot',
      'style Idle fill:#f00',
      'Idle:::hot --> Busy:::hot : go',
      `click Idle href "${address('page')}"`,
      'accTitle: Ghost --> Idle',
      'accDescr {',
      'Ghost --> Busy',
      '}',
      '%% Ghost --> Idle',
      '%%{init: {"theme": "dark"}}%%',
      'Busy',
    ])
    expect(drawn.shapes).toEqual([state('Idle'), state('Busy')])
    expect(drawn.connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, label: 'go', ...arrow }])
    expect(left).toEqual({ styles: 5, links: 1 })
  })

  it('ends a description in braces at its own closing brace: the statements after it are drawn, those on its line too', () => {
    const { drawn, left } = read(['accDescr { Ghost --> Lost }', transition('Idle', 'Busy'), ...holding('Room', [transition('In', 'Out')]), 'accDescr {', 'Ghost', '} Busy --> Idle'])
    expect(drawn.shapes).toEqual([state('Idle'), state('Busy'), state('In', 0), state('Out', 0)])
    expect(drawn.zones).toEqual([{ label: 'Room' }])
    expect(drawn.connectors).toHaveLength(3)
    expect(left).toEqual({})
  })

  it('counts a statement that it does not read, keeps nothing of it, and reads the next', () => {
    const long = 'a'.repeat(MERMAID_LIMITS.id)
    const { drawn, left } = read(['One --> Two --> Three', 'state Four : words', SIGN, '}', 'state "Five" Six', `${long}a --> Seven`, `${long} --> Eight`])
    expect(labels(drawn)).toEqual([long, 'Eight'])
    expect(left).toEqual({ notRead: 6 })
  })

  it('keeps words as text: a tag is taken off and its words kept, a break breaks the line, and no address stays', () => {
    const { drawn } = read([
      `Idle : ${tag('b')}Rest${tag('/b')}${tag('br')}a while`,
      transition('Idle', 'Busy', `${tag(`a href='${address('more')}'`)}go${tag('/a')}`),
      ...holding('Room', ['Busy'], `${tag('script')}hidden()${tag('/script')}Plain`),
    ])
    expect(labels(drawn)).toEqual(['Rest\na while', 'Busy'])
    expect(drawn.connectors[0].label).toBe('go')
    expect(drawn.zones).toEqual([{ label: 'Plain' }])
    expect(JSON.stringify(drawn)).not.toContain('example.com')
  })
})

describe('a Mermaid state diagram at the reader', () => {
  it('opens as a diagram that is laid out here', async () => {
    const text = stateDiagram([transition(SIGN, 'Idle'), transition('Idle', 'Busy', 'work comes'), transition('Busy', 'Idle', 'work ends'), transition('Busy', SIGN)])
    const out = await importer.read(bytesOf(text), 'door.mmd')
    expect('refused' in out ? out.refused : { laidOut: 'laidOut' in out && out.laidOut, counts: out.counts }).toEqual({ laidOut: true, counts: { parts: 1, shapes: 4, connectors: 4 } })
  })

  it('opens under the name of the file with each state a rounded box, the start and the end at the least size of an ellipse, a state that holds states a layer zone and a choice a diamond, and says what it left out', async () => {
    const text = stateDiagram([transition(SIGN, 'Idle'), ...holding('Open', [transition('Reading', 'Which')]), 'state Which <<choice>>', transition('Idle', 'Open', 'work comes'), 'note right of Idle : rests', transition('Open', SIGN)])
    const out = await importer.read(bytesOf(text), 'door.mmd')
    if ('refused' in out) throw new Error(`refused: ${out.refused.kind}`)
    const shapes = Object.values(out.doc.nodes)
    const { width, depth } = KINDS.ellipse.minSize
    expect(out.doc.name).toBe('door')
    expect(shapes.filter((one) => one.kind === 'ellipse').map(({ label, size }) => [label, size.width, size.depth])).toEqual([
      ['', width, depth],
      ['', width, depth],
    ])
    expect(shapes.filter((one) => one.kind !== 'ellipse').map(({ kind, label }) => `${kind} ${label}`).sort()).toEqual(['diamond ', 'roundedBox Idle', 'roundedBox Reading', 'zone Open']) // prettier-ignore
    expect(Object.values(out.doc.edges).map((edge) => edge.label).sort()).toEqual(['', '', '', 'work comes'])
    expect(out).toMatchObject({ counts: { parts: 1, shapes: 6, connectors: 4 }, leftOut: [{ kind: 'notes', count: 1 }], laidOut: true })
  })
})
