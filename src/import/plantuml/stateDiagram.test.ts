import { describe, expect, it } from 'vitest'
import type { Drawn, End } from '../laid'
import { drawnOf as mermaidDrawnOf } from '../mermaid/read'
import { bytesOf, stateDiagram } from '../mermaid/testing/text'
import { PLANTUML_LIMITS } from './limits'
import { diagramOf, drawnOf, leftOutOfFile, refusalOf } from './testing/text'

type Shape = Drawn['shapes'][number]

const state = (label: string, zone?: number): Shape => ({ kind: 'roundedBox', label, ...(zone !== undefined && { zone }) })
const sign = (look: 'dot' | 'ringedDot', zone?: number): Shape => ({ kind: 'ellipse', label: '', ...(zone !== undefined && { zone }), sign: look })
const start = (zone?: number): Shape => sign('dot', zone)
const end = (zone?: number): Shape => sign('ringedDot', zone)
const FORWARDS = { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' } as const
const ends = (drawn: Drawn): Array<[End, End]> => drawn.connectors.map(({ from, to }) => [from, to])

/** What a drawing holds, whatever the order of its lists: each shape by its kind, words, sign and zone, each connector by the words of its ends. */
function held(drawn: Drawn): { shapes: string[]; connectors: string[] } {
  const said = (at: End): string => ('zone' in at ? `zone ${drawn.zones[at.zone].label}` : `${drawn.shapes[at.shape].sign ?? drawn.shapes[at.shape].label}`)
  const zone = (shape: Shape): string => (shape.zone === undefined ? '' : drawn.zones[shape.zone].label)
  return {
    shapes: drawn.shapes.map((shape) => [shape.kind, shape.label, shape.sign, zone(shape)].join('|')).sort(),
    connectors: drawn.connectors.map((one) => `${said(one.from)} > ${said(one.to)} : ${one.label ?? ''}`).sort(),
  }
}

describe('a PlantUML state diagram, as a drawing with no places', () => {
  it('opens three states with a start, an end and the words of two transitions', () => {
    const drawn = drawnOf(diagramOf('[*] --> Idle', 'Idle --> Busy : a job comes', 'Busy --> Done : the job ends', 'Done --> [*]'))
    expect(drawn.shapes).toEqual([start(), state('Idle'), state('Busy'), state('Done'), end()])
    expect(drawn.zones).toEqual([])
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, style: FORWARDS },
      { from: { shape: 1 }, to: { shape: 2 }, label: 'a job comes', style: FORWARDS },
      { from: { shape: 2 }, to: { shape: 3 }, label: 'the job ends', style: FORWARDS },
      { from: { shape: 3 }, to: { shape: 4 }, style: FORWARDS },
    ])
  })

  it('is told by the word state or by the star at either end of a link, and by nothing else', () => {
    for (const lines of [['[*] --> Idle'], ['state Idle'], ['Idle --> [*]'], ['component Kiln', 'Kiln --> [*]']]) expect(drawnOf(diagramOf(...lines)).shapes.length).toBeGreaterThan(0)
    expect(drawnOf(diagramOf('Idle ..> Busy')).shapes).toEqual([
      { kind: 'box', label: 'Idle' },
      { kind: 'box', label: 'Busy' },
    ])
    // A line of a body, of a note and of a legend tells nothing: the block is read as it was.
    expect(drawnOf(diagramOf('class Gate {', 'state Open', '}', 'note as N', '[*] --> Gate', 'end note', 'legend', 'state Shut', 'end legend')).shapes).toEqual([{ kind: 'box', label: 'Gate\nstate Open' }])
  })

  it('draws the same of the same lines wherever the line that tells the diagram stands', () => {
    const lines = ['Idle --> Busy : a job comes', 'Idle : waits for work', 'component Kiln', '"Cooling down" --> Idle', 'Busy --> Kiln']
    const first = drawnOf(diagramOf('Busy --> [*]', ...lines))
    const last = drawnOf(diagramOf(...lines, 'Busy --> [*]'))
    expect(held(first)).toEqual(held(last))
    expect(held(last).shapes).toEqual(['box|Kiln||', 'ellipse||ringedDot|', 'roundedBox|Busy||', 'roundedBox|Cooling down||', 'roundedBox|Idle\nwaits for work||'])
    expect(leftOutOfFile(diagramOf('Busy --> [*]', ...lines))).toEqual(leftOutOfFile(diagramOf(...lines, 'Busy --> [*]')))
  })

  it('reads the star as the start where the arrow leaves it and as the end where the arrow arrives, and by its side where the arrow has a head at both ends or at none', () => {
    expect(drawnOf(diagramOf('Idle <-- [*]')).shapes).toEqual([state('Idle'), start()])
    expect(drawnOf(diagramOf('[*] <-- Done')).shapes).toEqual([end(), state('Done')])
    expect(drawnOf(diagramOf('[*] -- Idle', 'Idle <--> [*]')).shapes).toEqual([start(), state('Idle'), end()])
    expect(drawnOf(diagramOf('Idle <-- [*]')).connectors).toEqual([{ from: { shape: 0 }, to: { shape: 1 }, style: { arrowStart: 'arrow', arrowEnd: 'none', dash: 'solid' } }])
  })

  it('gives the top and every zone one start and one end at the most, and a sign no name', () => {
    const drawn = drawnOf(diagramOf('[*] --> Idle', '[*] --> Busy', 'Idle --> [*]', 'Busy --> [*]', 'state Busy {', '[*] --> Deep', '[*] --> Deeper', 'Deep --> [*]', '}', 'dot --> Idle', 'ringedDot --> Idle'))
    expect(drawn.shapes).toEqual([start(), state('Idle'), end(), start(0), state('Deep', 0), state('Deeper', 0), end(0), state('dot'), state('ringedDot')])
    expect(drawn.zones).toEqual([{ label: 'Busy' }])
    expect(drawnOf(diagramOf(...Array.from({ length: 1_000 }, () => '[*] --> [*]'))).shapes).toEqual([start(), end()])
  })

  it('names a state by the word state, by an end of a transition and by a line of a description, and keeps the kind of a shape that another word declares', () => {
    const drawn = drawnOf(diagramOf('state Idle', 'state "Waiting for parts" as Waiting', 'state Held as "Held back"', 'Waiting --> "Under way"', 'Parked : nobody asks', 'database Ledger', '[Desk] --> Ledger', 'Ledger --> Idle', 'Held --> Idle'))
    expect(drawn.shapes).toEqual([
      state('Idle'),
      state('Waiting for parts'),
      state('Held back'),
      state('Under way'),
      state('Parked\nnobody asks'),
      { kind: 'cylinder', label: 'Ledger' },
      { kind: 'box', label: 'Desk' },
    ])
    expect(ends(drawn)).toEqual([
      [{ shape: 1 }, { shape: 3 }],
      [{ shape: 6 }, { shape: 5 }],
      [{ shape: 5 }, { shape: 0 }],
      [{ shape: 2 }, { shape: 0 }],
    ])
  })

  it('makes a choice a diamond and a fork and a join a plain box, each with no words, and counts any other mark and a colour as a style', () => {
    const file = diagramOf('state Pick <<choice>>', 'state Split <<fork>>', 'state Meet <<JOIN>>', 'state Door <<entryPoint>>', 'state Hot #ffcc00', 'Pick --> Split', 'Meet --> Door')
    const drawn = drawnOf(file)
    expect(drawn.shapes).toEqual([{ kind: 'diamond', label: '' }, { kind: 'box', label: '' }, { kind: 'box', label: '' }, state('Door'), state('Hot')])
    expect(ends(drawn)).toEqual([
      [{ shape: 0 }, { shape: 1 }],
      [{ shape: 2 }, { shape: 3 }],
    ])
    expect(leftOutOfFile(file)).toEqual({ otherShapes: 2, styles: 2 })
  })

  it('lays the lines of a description under the name in the order of the file, on the line of the word state too', () => {
    const file = diagramOf('state Idle : waits for work', 'Idle --> Busy', 'Idle : wakes on a job', 'Busy : turns the kiln\\nand watches it', 'state "Wide open" as Open', 'Open : lets all pass')
    expect(drawnOf(file).shapes).toEqual([state('Idle\nwaits for work\nwakes on a job'), state('Busy\nturns the kiln\nand watches it'), state('Wide open\nlets all pass')])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('keeps the first twenty lines and the first 200 signs of a line of a description, and counts a state that lost any once, in a kind of its own', () => {
    const lines = Array.from({ length: PLANTUML_LIMITS.memberLines + 5 }, (_, at) => `Idle : line ${at}`)
    const file = diagramOf('[*] --> Idle', ...lines, `Busy : ${'w '.repeat(PLANTUML_LIMITS.memberCharacters)}`, 'Busy : more', 'Calm : short')
    const [, idle, busy, calm] = drawnOf(file).shapes
    expect(idle.label.split('\n')).toEqual(['Idle', ...Array.from({ length: PLANTUML_LIMITS.memberLines }, (_, at) => `line ${at}`)])
    expect(busy.label.split('\n')).toEqual(['Busy', 'w '.repeat(PLANTUML_LIMITS.memberCharacters / 2).trim(), 'more'])
    expect(calm.label).toBe('Calm\nshort')
    expect(leftOutOfFile(file)).toEqual({ descriptions: 2 })
  })

  it('makes a state that is declared again one state, under the name of its last declaration, with the lines of its description', () => {
    const drawn = drawnOf(diagramOf('Idle --> Busy', 'Idle : waits', 'state "Standing by" as Idle', 'state Busy <<choice>>', 'state Busy'))
    expect(drawn.shapes).toEqual([state('Standing by\nwaits'), state('Busy')])
  })

  it('makes a state with braces a zone under its name, with what stands between its braces inside it, a start and an end of its own too', () => {
    const drawn = drawnOf(diagramOf('[*] --> Open', 'state Open {', '[*] --> Reading', 'Reading --> Writing', 'state Writing {', 'Ink --> [*]', '}', 'Writing --> [*]', '}', 'Open --> [*]'))
    expect(drawn.zones).toEqual([{ label: 'Open' }, { label: 'Writing', zone: 0 }])
    expect(drawn.shapes).toEqual([start(), start(0), state('Reading', 0), state('Ink', 1), end(1), end(0), end()])
    expect(ends(drawn)).toEqual([
      [{ shape: 0 }, { zone: 0 }],
      [{ shape: 1 }, { shape: 2 }],
      [{ shape: 2 }, { zone: 1 }],
      [{ shape: 3 }, { shape: 4 }],
      [{ zone: 1 }, { shape: 5 }],
      [{ zone: 0 }, { shape: 6 }],
    ])
  })

  it('makes a state that holds states one zone and never a shape too, whether a line names it before its braces or after them, and leaves out a transition from it to itself', () => {
    const file = diagramOf('Idle --> Open', 'Open --> Open', 'state Open {', 'state Reading', '}', 'Open --> Idle', 'Reading --> Open', 'state Open', 'Open --> Open : again')
    const drawn = drawnOf(file)
    expect(drawn.zones).toEqual([{ label: 'Open' }])
    expect(drawn.shapes).toEqual([state('Idle'), state('Reading', 0)])
    expect(ends(drawn)).toEqual([
      [{ shape: 0 }, { zone: 0 }],
      [{ zone: 0 }, { shape: 0 }],
      [{ shape: 1 }, { zone: 0 }],
    ])
    expect(leftOutOfFile(file)).toEqual({ looseConnectors: 2 })
  })

  it('carries no line of the description of a state with braces, and counts the state once as cut short', () => {
    const file = diagramOf('Open : lets all pass', 'Open : and counts them', 'state Open {', 'state Reading', '}', 'Open : once more', 'state Open : and again', 'state "Long way round" as Loop {', '}')
    const drawn = drawnOf(file)
    expect(drawn.zones).toEqual([{ label: 'Open' }, { label: 'Long way round' }])
    expect(drawn.shapes).toEqual([state('Reading', 0)])
    expect(leftOutOfFile(file)).toEqual({ descriptions: 1 })
  })

  it('counts a state that became a zone once against the most of a drawing', () => {
    const states = Array.from({ length: 999 }, (_, at) => `state s${at}`)
    const drawn = drawnOf(diagramOf('Open --> s0', ...states, 'state Open {', '}'))
    expect(drawn.shapes).toHaveLength(999)
    expect(drawn.zones).toEqual([{ label: 'Open' }])
    expect(refusalOf(diagramOf('Open --> s0', ...states, 'state Open {', '}', 'state Over'))).toEqual({ kind: 'tooMany', shapes: 1_001, connectors: 1, most: 1_000 })
  })

  it('reads a group of today as today inside a state diagram, a link from it to itself too', () => {
    const drawn = drawnOf(diagramOf('package Yard {', 'state Idle', '}', 'Yard --> Yard', '[*] --> Idle'))
    expect(drawn.zones).toEqual([{ label: 'Yard' }])
    expect(drawn.shapes).toEqual([state('Idle', 0), start()])
    expect(ends(drawn)).toEqual([
      [{ zone: 0 }, { zone: 0 }],
      [{ shape: 1 }, { shape: 0 }],
    ])
  })

  it('says what it leaves out: a note, a divider of regions, a line of the preprocessor that it never runs, and what else stands on the line of a state', () => {
    const file = diagramOf('!include /opt/parts/states.puml', '[*] --> Idle', 'note right of Idle : said', 'note left of Idle', '[*] --> Hidden', 'end note', '--', '||', 'state Idle and more', 'Idle', 'hide empty description')
    expect(drawnOf(file).shapes).toEqual([start(), state('Idle')])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 1, notes: 2, notRead: 4 })
  })

  it('opens history as the box that a name in brackets is, and never takes a state diagram for a sequence diagram', () => {
    expect(drawnOf(diagramOf('state Open {', '[H] --> Reading', '}')).shapes).toEqual([{ kind: 'box', label: 'H', zone: 0 }, state('Reading', 0)])
    expect(drawnOf(diagramOf('Idle -> Busy', 'Busy -> Idle', 'state Idle')).connectors).toHaveLength(2)
  })

  it('refuses a state diagram as any other block where it draws nothing, or holds a line of a kind that is not opened', () => {
    expect(refusalOf(diagramOf('state', 'state {'))).toEqual({ kind: 'nothingDrawn' })
    expect(refusalOf(diagramOf('[*] --> Idle', 'participant Bob'))).toEqual({ kind: 'own', key: 'mixed' })
    expect(refusalOf(diagramOf('participant Bob', '[*] --> Idle'))).toEqual({ kind: 'own', key: 'mixed' })
    expect(refusalOf(diagramOf('state Idle', '(*) --> Idle'))).toEqual({ kind: 'own', key: 'activity' })
  })

  it('opens a file of lines of the preprocessor and a note alone where its last line tells a state diagram, counts those lines, and refuses the same file without that line', () => {
    const alone = ['!include /opt/kit/states.puml', '!define KIT', 'note "kept apart" as N1']
    expect(refusalOf(diagramOf(...alone))).toEqual({ kind: 'own', key: 'macros' })
    const oneState = diagramOf(...alone, 'state Idle')
    expect(drawnOf(oneState)).toMatchObject({ shapes: [state('Idle')], zones: [], connectors: [] })
    expect(leftOutOfFile(oneState)).toEqual({ preprocessor: 2, notes: 1 })
    const started = diagramOf(...alone, '[*] --> Idle')
    expect(drawnOf(started).shapes).toEqual([start(), state('Idle')])
    expect(ends(drawnOf(started))).toEqual([[{ shape: 0 }, { shape: 1 }]])
    expect(leftOutOfFile(started)).toEqual({ preprocessor: 2, notes: 1 })
  })

  it('draws the kinds, the signs, the zones and the ends of connectors that the Mermaid reader draws of the same diagram', () => {
    const lines = ['[*] --> Idle', 'Idle --> Open', 'state Open {', '[*] --> Reading', 'Reading --> [*]', '}', 'state Pick <<choice>>', 'Open --> Pick', 'state Split <<fork>>', 'Pick --> Split', 'Split --> [*]']
    const mermaid = mermaidDrawnOf(bytesOf(stateDiagram(lines)))
    if (!('drawn' in mermaid)) throw new Error(`not drawn: ${JSON.stringify(mermaid)}`)
    const own = drawnOf(diagramOf(...lines))
    const looks = (drawn: Drawn): unknown => ({
      shapes: drawn.shapes.map(({ kind, label, sign: look, zone }) => ({ kind, label, look, zone })),
      zones: drawn.zones,
      ends: ends(drawn),
    })
    expect(looks(own)).toEqual(looks(mermaid.drawn))
    expect(own.shapes.map((shape) => shape.kind)).toEqual(['ellipse', 'roundedBox', 'ellipse', 'roundedBox', 'ellipse', 'diamond', 'box', 'ellipse'])
  })
})
