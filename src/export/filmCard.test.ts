import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import type { ArchDocument, ID } from '../model/types'
import { POINTER_MARK } from '../record/pointerMark'
import type { At, PointerPlace, Take } from '../record/take'
import type { CardNoted } from '../record/takeCard'
import { into, poseAt, REST, stillTake, yard } from '../record/takeWrittenTestkit'
import { declarations, sheet as styles } from '../styles/testing/sheet'
import type { Hover } from '../store/canvasToolsHidden'
import type { Box } from '../ui/kit/placement'
import { boxesOverlap } from '../ui/kit/placement'
import { HOVER_DELAY } from '../ui/kit/Tooltip'
import { USUAL_STAY_MS } from '../ui/whatIs/staysFor'
import { CARD_COLOURS, CARD_SIZES, cardAt, cardDrawer, someCard } from './filmCard'
import type { FilmCard } from './filmCard'
import type { LabelPen } from './filmLabel'

/** The yard with a shape of a kind of the Library, a connector that shows an explanation, one that shows none, and a sticky note. */
const drawing: ArchDocument = (() => {
  const doc = applyOps(yard(), [
    { op: 'addShape', id: 'press', kind: 'cylinder', concept: 'database', label: 'Orders' },
    { op: 'addShape', id: 'memo', kind: 'note', label: 'Sweep on Friday' },
    { op: 'connect', id: 'rope', from: 'crane', to: 'dock' },
    { op: 'connect', id: 'chain', from: 'dock', to: 'press' },
  ]).doc
  const explanations: ArchDocument['explanations'] = { why: { id: 'why', blocks: [{ block: 'text', runs: [{ text: 'It is wet.' }] }] } }
  return { ...doc, explanations, edges: { ...doc.edges, rope: { ...doc.edges.rope, explainedBy: 'why' } } }
})()

const on = (ms: number, nodeId: ID | null, edgeId: ID | null = null): At<Hover> => ({ ms, is: { nodeId, edgeId, loopId: null } })
const hand = (ms: number, x: number, y = 0.5, down = false): At<PointerPlace> => ({ ms, is: { x, y, down } })
const off = (ms: number): At<null> => ({ ms, is: null })
/** The hand comes onto the crane at 1000 and leaves it at 3000. */
const HOVER = [on(1000, 'crane'), on(3000, null)]
const HAND = [hand(960, 0.3), hand(1000, 0.4), hand(3000, 0.6)]
const taken = (more: Partial<Take> = {}): Take => ({ ...stillTake(drawing), length: 5000, hover: HOVER, pointer: HAND, ...more })
/** The names that stand in a take, each with the milliseconds at which it came and went, looked at every ten. */
function stood(take: Take): Array<[name: string, came: number, gone: number]> {
  const all: Array<[string, number, number]> = []
  for (let ms = 0; ms <= take.length; ms += 10) {
    const name = cardAt(take, ms)?.name
    const last = all.at(-1)
    if (name !== undefined && last?.[0] === name && last[2] === ms) last[2] = ms + 10
    else if (name !== undefined) all.push([name, ms, ms + 10])
  }
  return all
}
const CAME = 1000 + HOVER_DELAY

/** How long the card of the canvas stays once the pointer has left, for whoever chose no other time. */
const STAYS = USUAL_STAY_MS

describe('the card of a take that notes which card stood', () => {
  const noted = (ms: number, id: ID, more: Partial<CardNoted> = {}): At<CardNoted> => ({ ms, is: { kind: 'shape', id, stands: 'corner', neighbour: null, ...more } })

  it('stands from the first note of it to the one that says that it went, whenever the pointer came and left', () => {
    const take = taken({ card: [noted(1700, 'crane'), off(4200)] })
    expect(stood(take)).toEqual([['Crane', 1700, 4200]])
    expect([cardAt(take, 1699), cardAt(take, 4199)?.came, cardAt(take, 4200)]).toEqual([null, 1700, null])
  })

  it('gives its place to the next at the moment that the next is noted, and stands to the end of a take that notes no more', () => {
    expect(stood(taken({ card: [noted(1700, 'crane'), noted(2300, 'dock')] }))).toEqual([
      ['Crane', 1700, 2300],
      ['Dock', 2300, 5010],
    ])
  })

  it('is one card while the hand points at one neighbour and another in it, and a new one where it comes again', () => {
    const take = taken({ card: [noted(1700, 'crane'), noted(1900, 'crane', { neighbour: 'dock' }), noted(2100, 'crane'), off(2500), noted(3000, 'crane'), off(3500)] })
    expect([1800, 2000, 2400, 3200].map((ms) => cardAt(take, ms)?.came)).toEqual([1700, 1700, 1700, 3000])
  })

  it('is none where the take notes that none ever stood', () => {
    expect([stood(taken({ card: [off(0)] })), someCard(taken({ card: [off(0)] }))]).toEqual([[], null])
  })

  it('stood as it is noted, for the item that is noted', () => {
    expect(cardAt(taken({ card: [noted(1700, 'crane', { stands: 'beside' })] }), 1700)).toMatchObject({ item: { node: 'crane' }, stands: 'beside' })
    expect(cardAt(taken({ card: [noted(1700, 'rope', { kind: 'connector' })] }), 1700)).toMatchObject({ item: { connector: 'rope' }, stands: 'corner' })
  })

  it('has the place where the pointer was as it came, where it left the canvas before that, and the middle where the take holds none', () => {
    const at = (pointer: Take['pointer']) => cardAt(taken({ pointer, card: [noted(1700, 'crane')] }), 1800)!.at
    expect([at([...HAND.slice(0, 2), hand(1750, 0.9)]).x, at([HAND[1], off(1500)]).x, at(undefined).x]).toEqual([0.4, 0.4, 0.5])
  })

  it('is none of a shape that the drawing does not hold', () => {
    expect(stood(taken({ card: [noted(1700, 'gone'), noted(2000, 'constructor'), noted(2300, 'crane', { kind: 'connector' })] }))).toEqual([])
  })
})

describe('which card stands at a millisecond of a take that was made before cards were noted', () => {
  it('is the card of a shape from when the pointer has been on it for as long as a tooltip waits until a second after it left, in the corner', () => {
    expect(stood(taken())).toEqual([['Crane', CAME, 3000 + STAYS]])
    expect([cardAt(taken(), CAME - 1), cardAt(taken(), CAME)?.stands, cardAt(taken(), 3000 + STAYS)]).toEqual([null, 'corner', null])
  })

  it('says whose card it is: the shape or the connector', () => {
    expect(cardAt(taken(), CAME)?.item).toEqual({ node: 'crane' })
    expect(cardAt(taken({ hover: [on(1000, null, 'rope')] }), CAME)?.item).toEqual({ connector: 'rope' })
  })

  it('is none where the pointer left before that', () => {
    expect(stood(taken({ hover: [on(1000, 'crane'), on(1000 + HOVER_DELAY, null)] }))).toEqual([])
  })

  it('counts anew for each shape that the pointer goes on to, and the card that comes within that second takes the place of the one before', () => {
    expect(stood(taken({ hover: [on(1000, 'crane'), on(1300, 'dock'), on(2500, 'shed'), on(3500, null)], pointer: [hand(1000, 0.4), hand(1300, 0.5), hand(2500, 0.6), hand(3500, 0.7)] }))).toEqual([
      ['Dock', 1300 + HOVER_DELAY, 2500 + HOVER_DELAY],
      ['Shed', 2500 + HOVER_DELAY, 3500 + STAYS],
    ])
  })

  it('goes on counting where a loop lights up or is picked meanwhile', () => {
    const lit = { ms: 1200, is: { ...HOVER[0].is, litLoopId: 'round' } }
    expect(stood(taken({ hover: [HOVER[0], lit, HOVER[1]] }))).toEqual([['Crane', CAME, 3000 + STAYS]])
  })

  it('stands while the pointer moves over the shape', () => {
    expect(stood(taken({ pointer: [...HAND.slice(0, 2), hand(1100, 0.41), hand(1900, 0.42), HAND[2]] }))).toEqual([['Crane', CAME, 3000 + STAYS]])
  })

  it.each<[string, Partial<Take>]>([
    ['a take that holds no pointer', { pointer: undefined }],
    ['a take that holds nothing of what was under the pointer', { hover: undefined }],
    ['a button that is down as the pointer comes onto the shape', { pointer: [hand(960, 0.3, 0.5, true), hand(1000, 0.4, 0.5, true), hand(1100, 0.4), hand(1200, 0.41)] }],
    ['a press before the card came', { pointer: [...HAND.slice(0, 2), hand(1200, 0.4, 0.5, true), hand(1300, 0.4), hand(2000, 0.41)] }],
    ['a key that ran a command before the card came', { commands: [{ ms: 1200, is: { id: 'edit.undo', byKey: true } }] }],
    ['a camera that began to move before the card came', { poses: [{ ms: 1300, is: poseAt(4) }] }],
    ['a shape that came under a pointer at rest', { pointer: [hand(500, 0.4)] }],
    ['a pointer that is off the canvas', { pointer: [hand(960, 0.4), off(1000)] }],
    ['a sticky note, which has no card', { hover: [on(1000, 'memo'), on(3000, null)] }],
    ['a connector that shows no explanation, which has no card in Basic', { hover: [on(1000, null, 'chain'), on(3000, null)] }],
    ['a shape that the drawing does not hold', { hover: [on(1000, 'gone'), on(3000, null)] }],
    ['a shape named as a thing that every object has', { hover: [on(1000, 'constructor'), on(3000, null)] }],
  ])('is none for %s', (_, more) => {
    expect([stood(taken(more)), someCard(taken(more))]).toEqual([[], null])
  })

  it.each<[string, Partial<Take>]>([
    ['a press', { pointer: [...HAND.slice(0, 2), hand(2000, 0.4, 0.5, true), hand(2050, 0.4), HAND[2]] }],
    ['a key that runs a command', { commands: [{ ms: 2000, is: { id: 'edit.undo', byKey: true } }] }],
    ['a camera that begins to move', { poses: [{ ms: 2000, is: poseAt(4) }] }],
  ])('goes at %s, and none comes until the pointer has left the shape', (_, more) => {
    expect(stood(taken(more))).toEqual([['Crane', CAME, 2000]])
  })

  it.each<[string, Partial<Take>]>([
    ['a press', { pointer: [...HAND, hand(3400, 0.7, 0.5, true)] }],
    ['a key that runs a command', { commands: [{ ms: 3400, is: { id: 'edit.undo', byKey: true } }] }],
    ['a camera that begins to move', { poses: [{ ms: 3400, is: poseAt(4) }] }],
  ])('goes at %s within the second after the pointer left', (_, more) => {
    expect(stood(taken(more))).toEqual([['Crane', CAME, 3400]])
  })

  it('does not come back where a click made the shape lost for a moment under a hand that did not move, also as the hand then moves on the shape', () => {
    const hover = [on(1000, 'crane'), on(2000, null), on(2070, 'crane'), on(4000, null)]
    const click = [...HAND.slice(0, 2), hand(2000, 0.4, 0.5, true), hand(2040, 0.4), hand(2900, 0.41)]
    expect(stood(taken({ hover, pointer: click }))).toEqual([['Crane', CAME, 2000]])
  })

  it('comes back where the hand took the pointer off the shape after a press and onto it again', () => {
    const hover = [on(1000, 'crane'), on(2200, null), on(2400, 'crane'), on(4000, null)]
    const away = [...HAND.slice(0, 2), hand(2000, 0.4, 0.5, true), hand(2040, 0.4), hand(2200, 0.6), hand(2390, 0.42)]
    expect(stood(taken({ hover, pointer: away }))).toEqual([
      ['Crane', CAME, 2000],
      ['Crane', 2400 + HOVER_DELAY, 4000 + STAYS],
    ])
  })

  it('stays where a command was chosen without a key', () => {
    expect(stood(taken({ commands: [{ ms: 2000, is: { id: 'edit.undo', byKey: false } }] }))).toEqual([['Crane', CAME, 3000 + STAYS]])
  })

  it('waits for a camera that was on its way as the pointer came to stand still', () => {
    expect(stood(taken({ poses: [900, 1000, 1100, 1250].map((ms, at) => ({ ms, is: poseAt(at) })) }))).toEqual([['Crane', 1250 + HOVER_DELAY, 3000 + STAYS]])
  })

  it('counts from the next move of the hand for a shape that came under a pointer at rest', () => {
    expect(stood(taken({ pointer: [hand(500, 0.4), hand(1600, 0.41)] }))).toEqual([['Crane', 1600 + HOVER_DELAY, 3000 + STAYS]])
  })

  it('stays for that second where the pointer leaves the canvas, and is the same card where it is back on the shape by then', () => {
    const backAt = (ms: number): Take => taken({ pointer: [...HAND.slice(0, 2), off(1700), hand(ms, 0.4), HAND[2]] })
    expect(stood(backAt(2000))).toEqual([['Crane', CAME, 3000 + STAYS]])
    expect(cardAt(backAt(2000), 2900)?.came).toBe(CAME)
    expect(stood(backAt(1700 + STAYS))).toEqual([['Crane', CAME, 1700 + STAYS]])
  })

  it('stands to the end of a take that stopped with the pointer on the shape', () => {
    expect(stood(taken({ hover: [HOVER[0]] }))).toEqual([['Crane', CAME, 5010]])
  })
})

/** The drawing with two phases, the second of which gives the crane another name and holds the stage from 2500 on. */
const SPRING = {
  drawing: {
    ...drawing,
    phases: [{ id: 'winter', name: 'Winter' }, { id: 'spring', name: 'Spring' }],
    nodes: { ...drawing.nodes, crane: { ...drawing.nodes.crane, later: [{ from: 'spring', label: 'Electric crane' }] } },
  } as ArchDocument,
  looks: [{ ms: 2500, is: { flat: true, projection: 'perspective' as const, rest: { ...REST.phase, phaseHolds: { phase: 'spring', shapes: ['crane'], gone: [] } } } }],
}

/** The ids of the shapes and of the connectors that were read of a drawing. */
interface Read {
  shapes: ID[]
  connectors: ID[]
}

/** A drawing that notes which of its shapes and connectors are read. */
function readsOf(doc: ArchDocument): { doc: ArchDocument; read: () => Read } {
  const noting = <T>(items: Record<ID, T>): [Record<ID, T>, () => ID[]] => {
    const ids = new Set<ID>()
    const get = (from: Record<ID, T>, id: string): T => (ids.add(id), from[id])
    return [new Proxy(items, { get }), () => [...ids].sort()]
  }
  const [nodes, shapes] = noting(doc.nodes)
  const [edges, connectors] = noting(doc.edges)
  return { doc: { ...doc, nodes, edges }, read: () => ({ shapes: shapes(), connectors: connectors() }) }
}

describe('what the card says', () => {
  const words = (take: Take, ms = 2000): [string, string] | null => {
    const card = cardAt(take, ms)
    return card && [card.name, card.kind]
  }

  it('is the name of a shape, and the name of its kind where it is of the Library', () => {
    expect([words(taken()), words(taken({ hover: [on(1000, 'press'), on(3000, null)] }))]).toEqual([
      ['Crane', ''],
      ['Orders', 'Database'],
    ])
  })

  it('is what an explained connector is called: the two shapes it joins, or its own words', () => {
    const hover = [on(1000, null, 'rope'), on(3000, null)]
    const named = { ...drawing, edges: { ...drawing.edges, rope: { ...drawing.edges.rope, label: 'lifts\nby noon' } } }
    expect([words(taken({ hover })), words(taken({ hover, drawing: named }))]).toEqual([
      ['Crane to Dock', ''],
      ['lifts', ''],
    ])
  })

  it('is the shape where a connector is under the pointer too', () => {
    expect(words(taken({ hover: [on(1000, 'crane', 'rope'), on(3000, null)] }))).toEqual(['Crane', ''])
  })

  it('is of the drawing as it stands at that moment', () => {
    const renamed = { ...drawing, nodes: { ...drawing.nodes, crane: { ...drawing.nodes.crane, label: 'Big crane' } } }
    const take = taken({ states: [{ ms: 2200, is: renamed }] })
    expect([words(take, 2199), words(take, 2200)]).toEqual([
      ['Crane', ''],
      ['Big crane', ''],
    ])
  })

  it('is the name that the phase that holds the stage gives the shape', () => {
    const take = taken(SPRING)
    expect([words(take, 2400), words(take, 2500)]).toEqual([
      ['Crane', ''],
      ['Electric crane', ''],
    ])
  })

  it('calls an explained connector by the name that the phase that holds the stage gives a shape at its end', () => {
    const take = taken({ ...SPRING, hover: [on(1000, null, 'rope'), on(3000, null)] })
    expect([words(take, 2400), words(take, 2500)]).toEqual([
      ['Crane to Dock', ''],
      ['Electric crane to Dock', ''],
    ])
  })

  it.each<[string, Hover, Read]>([
    ['the shape alone', on(1000, 'crane').is, { shapes: ['crane'], connectors: [] }],
    ['the connector and the two shapes it joins', on(1000, null, 'rope').is, { shapes: ['crane', 'dock'], connectors: ['rope'] }],
  ])('is worked out from %s, and from no other item of the drawing, while a phase holds the stage', (_, is, own) => {
    const { doc, read } = readsOf(SPRING.drawing)
    expect(cardAt(taken({ ...SPRING, drawing: doc, hover: [{ ms: 1000, is }] }), 2500)?.name).toMatch(/^Electric crane/)
    expect(read()).toEqual(own)
  })

  it('is of the diagram inside a shape while that diagram is on the stage', () => {
    const take = taken({ states: [{ ms: 500, is: into(drawing, 'shed') }], hover: [on(1000, 'shelf'), on(3000, null)] })
    expect(words(take)).toEqual(['Shelf', ''])
  })
})

describe('the card drawn into the frame of a film', () => {
  const STAGE = { width: 1000, height: 600 }
  const WHOLE = { scale: 1, left: 0, top: 0 }
  const card = (more: Partial<FilmCard> = {}): FilmCard => ({ item: { node: 'press' }, name: 'Orders', kind: 'Database', at: { x: 0.4, y: 0.3, down: false }, came: 1, stands: 'corner', ...more })
  interface Drawn {
    box: Box | null
    words: string[]
    ink: string[]
    fonts: string[]
  }
  /** A pen that keeps the last panel and the lines; a letter is half as wide as its font is high. */
  function sheet(): { pen: LabelPen; drawn: Drawn } {
    const drawn: Drawn = { box: null, words: [], ink: [], fonts: [] }
    const size = (): number => Number(/([\d.]+)px/.exec(pen.font)?.[1])
    const pen = {
      font: '',
      fillStyle: '',
      beginPath: () => {},
      roundRect: (left: number, top: number, width: number, height: number) => void (drawn.box = { left, top, width, height }),
      fill: () => void drawn.ink.push(pen.fillStyle),
      stroke: () => {},
      fillText: (text: string) => void (drawn.words.push(text), drawn.ink.push(pen.fillStyle), drawn.fonts.push(pen.font)),
      measureText: (text: string) => ({ width: text.length * size() * 0.5 }),
    }
    return { pen: pen as unknown as LabelPen, drawn }
  }
  const arrowAt = (x: number, y: number): Box => ({ left: x, top: y, width: POINTER_MARK.arrow * 0.6, height: POINTER_MARK.arrow })
  const within = (box: Box, room: Box): boolean => box.left >= room.left && box.top >= room.top && box.left + box.width <= room.left + room.width && box.top + box.height <= room.top + room.height

  it('is a panel with the name over the kind, in the colours of the card in the dark theme, right of the pointer and below it', () => {
    const { pen, drawn } = sheet()
    cardDrawer(STAGE, WHOLE)(pen, card(), null, null)
    expect(drawn.words).toEqual(['Orders', 'Database'])
    expect(drawn.ink).toEqual([CARD_COLOURS.paper, CARD_COLOURS.ink, CARD_COLOURS.muted])
    expect([drawn.box!.left > 400, drawn.box!.top > 180, boxesOverlap(drawn.box!, arrowAt(400, 180))]).toEqual([true, true, false])
  })

  it('draws nothing where no card stands', () => {
    const { pen, drawn } = sheet()
    cardDrawer(STAGE, WHOLE)(pen, null, null, null)
    expect(drawn.box).toBeNull()
  })

  it('is one line where no kind is said', () => {
    const { pen, drawn } = sheet()
    cardDrawer(STAGE, WHOLE)(pen, card({ kind: '' }), null, null)
    expect(drawn.words).toEqual(['Orders'])
  })

  it('is as large beside the drawing as on the screen, in the box in which the film holds the stage', () => {
    const [small, large] = [sheet(), sheet()]
    cardDrawer(STAGE, WHOLE)(small.pen, card(), null, null)
    cardDrawer(STAGE, { scale: 2, left: 60, top: 10 })(large.pen, card(), null, null)
    const { left, top, width, height } = small.drawn.box!
    expect(large.drawn.box).toEqual({ left: 60 + 2 * left, top: 10 + 2 * top, width: 2 * width, height: 2 * height })
    expect(large.drawn.fonts[0]).toContain(`${2 * CARD_SIZES.name}px`)
  })

  it.each([
    ['a stage of 1000 by 600', STAGE],
    ['a stage of 420 by 480', { width: 420, height: 480 }],
  ])('is whole on %s, off the arrow and off the label, wherever the pointer rests and however long the name is', (_, stage) => {
    const label: Box = { left: stage.width / 2 - 100, top: stage.height * 0.84, width: 200, height: stage.height * 0.1 }
    const misses: string[] = []
    for (const name of ['Orders', 'A long name of many words that goes on '.repeat(6), 'w'.repeat(500)]) {
      for (let x = 0; x <= 1; x += 0.05) {
        for (let y = 0; y <= 1; y += 0.05) {
          const { pen, drawn } = sheet()
          cardDrawer(stage, WHOLE)(pen, card({ name, at: { x, y, down: false } }), { x, y }, label)
          const box = drawn.box
          if (!box || !within(box, { left: 0, top: 0, ...stage }) || boxesOverlap(box, label) || boxesOverlap(box, arrowAt(x * stage.width, y * stage.height))) misses.push(`${name.slice(0, 6)} ${x} ${y}`)
        }
      }
    }
    expect(misses).toEqual([])
  })

  it('cuts a name that is longer than three lines with three dots', () => {
    const { pen, drawn } = sheet()
    cardDrawer(STAGE, WHOLE)(pen, card({ name: 'A long name of many words that goes on '.repeat(12), kind: '' }), null, null)
    expect([drawn.words.length, drawn.words[2].endsWith('…')]).toEqual([3, true])
  })

  it('keeps its place while the pointer moves on beside it, and takes another where the arrow comes onto it', () => {
    const { pen, drawn } = sheet()
    const draw = cardDrawer(STAGE, WHOLE)
    draw(pen, card(), { x: 0.4, y: 0.3 }, null)
    const first = drawn.box!
    draw(pen, card(), { x: 0.38, y: 0.28 }, null)
    expect(drawn.box).toEqual(first)
    const onIt = { x: (first.left + 10) / STAGE.width, y: (first.top + 10) / STAGE.height }
    draw(pen, card(), onIt, null)
    expect(drawn.box).not.toEqual(first)
    expect(boxesOverlap(drawn.box!, arrowAt(first.left + 10, first.top + 10))).toBe(false)
  })

  it('gives way to a label that comes onto it', () => {
    const { pen, drawn } = sheet()
    const draw = cardDrawer(STAGE, WHOLE)
    draw(pen, card({ at: { x: 0.4, y: 0.75, down: false } }), null, null)
    const label = { ...drawn.box! }
    draw(pen, card({ at: { x: 0.4, y: 0.75, down: false } }), null, label)
    expect(boxesOverlap(drawn.box!, label)).toBe(false)
  })

  it('hands the letters of a name to the pen as they are', () => {
    const { pen, drawn } = sheet()
    cardDrawer(STAGE, WHOLE)(pen, card({ name: '<b>Orders</b>' }), null, null)
    expect(drawn.words[0]).toBe('<b>Orders</b>')
  })

  it('has the colours and the letters of the sheet of the card', () => {
    const tokens = styles('styles/tokens.css')
    const dark = declarations(tokens, "[data-theme='dark']")
    expect(['--bg-raised', '--text', '--text-muted'].map((token) => dark.get(token))).toEqual([CARD_COLOURS.paper, CARD_COLOURS.ink, CARD_COLOURS.muted])
    const root = declarations(tokens, ':root')
    expect([root.get('--text-md'), root.get('--text-sm')]).toEqual([`${CARD_SIZES.name}px`, `${CARD_SIZES.kind}px`])
  })
})
