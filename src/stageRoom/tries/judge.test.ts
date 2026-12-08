import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NO_ROOM_BEGINS, PIN_HOPS, hiddenUnsaid, lieOn, notAtRest, notReached, notWhereSaid, onEachOther, onThePressed, outsideTheStage, saidOfNothing, saysLeftOut, shapesUnderThings, shapesUnderWhatWasSent, undeclared } from './judge.ts'
import type { Box, Room, Said, Shape, Stood, Thing } from './room.ts'

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height })
const thing = (id: string, at: Box, more: Partial<Thing> = {}): Thing => ({ id, name: id, of: 'page', box: at, pressable: true, moves: 'never', controls: 0, reached: 0, notReached: null, ...more })
const shape = (name: string, at: Box, more: Partial<Shape> = {}): Shape => ({ id: name, name, middle: { x: at.x + at.width / 2, y: at.y + at.height / 2 }, box: at, zone: false, selected: false, textSize: 17, under: null, underThing: null, ...more })
const room = (things: Thing[], more: Partial<Room> = {}): Room => ({ window: { width: 1440, height: 820 }, stage: box(52, 80, 1092, 474), flat: true, things, shapes: [], said: [], noRoomKept: [], statusLine: '', ...more })
const said = (found: { rule: number; a: string; b: string }[]): string[] => found.map(({ rule, a, b }) => `${rule}: ${a} / ${b}`)

// The view "Phases" at 1440 x 820 with "Review" pressed, as the reader read it on tmp/built-clerk91b-tip (fault 5).
const BAR = thing('selection-bar', box(182, 406, 953.8, 38))
const REVIEW = shape('Review', box(808.2, 405.2, 46, 53.7))
const PIN = thing('here-marker', box(815, 355, 32, 42), { of: 'drawing', pressable: false, moves: 'hops' })

describe('rules 1, 3 and 10: what the room says it gave', () => {
  const AT = box(182, 280, 954, 38)
  const gave = (more: Partial<Said> = {}): Said => ({ id: 'selection-bar', at: AT, gave: '', folded: false, door: { at: AT, gave: '' }, ...more })
  const bar = (x: number): Thing => thing('selection-bar', box(x, 280, 954, 38))

  it('rule 1 is clear where the bar stands, to half a px, where the page says the room put it and the last pass says the same', () => {
    expect(notWhereSaid(room([bar(182.4)], { said: [gave()] }))).toEqual([])
    expect(notWhereSaid(room([], { said: [gave({ at: null, gave: 'hide', door: { at: null, gave: 'hide' } })] }))).toEqual([])
    expect(notWhereSaid(room([BAR]))).toEqual([])
    // A fixed bar says what it is and is given no place.
    expect(notWhereSaid(room([thing('phases-bar', box(314, 92, 640, 126))], { said: [gave({ id: 'phases-bar', at: null, gave: null, door: null })] }))).toEqual([])
  })

  it('rule 1 finds a bar 2 px from its said place, a hidden bar on the page, and a last pass that says another place, another answer or none', () => {
    const off = notWhereSaid(room([bar(184)], { said: [gave()] }))
    expect(said(off)).toEqual(['1: selection-bar / its place'])
    expect(off[0].px).toBe(2)
    expect(said(notWhereSaid(room([bar(182)], { said: [gave({ at: null, gave: 'hide' })] })))).toEqual(['1: selection-bar / its place'])
    for (const door of [null, { at: box(182, 300, 954, 38), gave: '' }, { at: AT, gave: 'sent' }, { at: null, gave: '' }]) expect(said(notWhereSaid(room([bar(182)], { said: [gave({ door })] })))).toEqual(["1: selection-bar / the room's last pass"])
  })

  it("rule 1 holds a link's plate by its key: 3 px from the place the room's last pass holds, and one the last pass holds no place for", () => {
    const at = box(903, 460.3, 81, 20)
    const plate = (key: string, where: Box): Thing => thing('rim-plate', where, { of: 'drawing', moves: 'hops', key, gave: 'sent' })
    const says = (key: string, where: Box, door: Said['door']): Said => ({ id: 'rim-plate', key, at: where, gave: 'sent', folded: false, door })
    const other = plate('a.source', box(52, 136, 90, 20))
    expect(notWhereSaid(room([other, plate('b.target', at)], { said: [says('a.source', other.box, { at: other.box, gave: 'sent' }), says('b.target', at, { at, gave: 'sent' })] }))).toEqual([])
    expect(said(notWhereSaid(room([other, plate('b.target', at)], { said: [says('b.target', at, { at: box(903, 463.3, 81, 20), gave: 'sent' })] })))).toEqual(["1: rim-plate / the room's last pass"])
    expect(said(notWhereSaid(room([other, plate('b.target', at)], { said: [says('b.target', at, null)] })))).toEqual(["1: rim-plate / the room's last pass"])
    // A plate of another key is not this one, and a thing of the page that says the same id is not a plate.
    expect(said(notWhereSaid(room([other, thing('rim-plate', at)], { said: [says('b.target', at, { at, gave: 'sent' })] })))).toEqual(['1: rim-plate / its place'])
  })

  const NO_ROOM = 'No room here for this selection’s tools. To make room, make the window larger.'
  const HIDDEN = [gave({ at: null, gave: 'hide' })]

  it('rule 3: a thing the room hid is said in the status line, by the sentence of no room and no other; a message on the stage does not say it', () => {
    expect(said(hiddenUnsaid(room([], { said: HIDDEN })))).toEqual(['3: selection-bar / the status line'])
    expect(hiddenUnsaid(room([], { said: HIDDEN, statusLine: `3D${NO_ROOM}7 shapes` }))).toEqual([])
    expect(said(hiddenUnsaid(room([], { said: HIDDEN, statusLine: 'Deleted' })))).toEqual(['3: selection-bar / the status line'])
    const message = thing('messages', box(258, 215, 520, 50), { pressable: false, words: NO_ROOM })
    expect(said(hiddenUnsaid(room([message], { said: HIDDEN })))).toEqual(['3: selection-bar / the status line'])
    expect(readFileSync(new URL('../../ui/stageRoom/noRoomWords.ts', import.meta.url), 'utf8')).toContain(`return \`${NO_ROOM_BEGINS} `)
    expect(hiddenUnsaid(room([], { said: [gave()] }))).toEqual([])
  })

  it('rule 3: the sentence of no room is said only while a thing is hidden: not where the bar stands whole or folded, nor with nothing selected', () => {
    const says = { statusLine: NO_ROOM }
    expect(saidOfNothing(room([], { said: HIDDEN, ...says }))).toEqual([])
    for (const stands of [[gave()], [gave({ folded: true })], []]) expect(said(saidOfNothing(room([], { said: stands, ...says })))).toEqual(['3: the status line / the room'])
    expect(saidOfNothing(room([], { said: [gave({ folded: true })], statusLine: '3D' }))).toEqual([])
  })

  it('rule 10: a bar folded to its one button is not at its first wish: every other shape in sight still takes a press', () => {
    const under = shape('Build', box(500, 300, 46, 54), { under: 'the bar over a selection' })
    expect(shapesUnderWhatWasSent(room([], { shapes: [under], said: [gave()] })).findings).toEqual([])
    expect(said(shapesUnderWhatWasSent(room([], { shapes: [under], said: [gave({ folded: true })] })).findings)).toEqual(['10: Build / the bar over a selection'])
  })

  it('rule 10: under a bar that was sent every other shape still takes a press; at its first wish it may lie over neighbours', () => {
    const shapes = [shape('Review', box(808, 405, 46, 54), { selected: true, under: '"Bold"' }), shape('Production', box(908, 405, 46, 54), { under: '"Bold"' })]
    expect(said(shapesUnderWhatWasSent(room([], { shapes, said: [gave({ gave: 'sent' })] })).findings)).toEqual(['10: Production / "Bold"'])
    expect(said(shapesUnderWhatWasSent(room([], { shapes, said: [gave({ gave: 'shrink' })] })).findings)).toEqual(['10: Production / "Bold"'])
    expect(shapesUnderWhatWasSent(room([], { shapes, said: [gave()] })).findings).toEqual([])
  })
})

describe('two boxes lie on each other', () => {
  it('by more than half a px both ways, and not by less', () => {
    expect(lieOn(box(0, 0, 10, 10), box(9.4, 0, 10, 10))).toEqual({ width: expect.closeTo(0.6), height: 10 })
    expect(lieOn(box(0, 0, 10, 10), box(9.5, 0, 10, 10))).toBeNull()
    expect(lieOn(box(0, 0, 10, 10), box(0, 9.6, 10, 10))).toBeNull()
  })
})

describe('rule 4: nothing on the shape just pressed, nor on its pin', () => {
  it('finds fault 5: the bar over a selection on the pressed shape by 46 x 38 px', () => {
    const found = onThePressed(room([BAR, PIN]), REVIEW)
    expect(said(found)).toEqual(['4: selection-bar / selection-shape'])
    expect(found[0].says).toContain('by 46 x 38 px')
  })

  it('finds a bar on the pin, and is clear where the bar stands over both', () => {
    expect(said(onThePressed(room([thing('selection-bar', box(254, 411, 953.8, 38)), thing('here-marker', box(855.9, 377.1, 32, 42), { of: 'drawing' })]), shape('Review', box(846.6, 450, 50.6, 59.1))))).toEqual(['4: selection-bar / here-marker'])
    expect(onThePressed(room([thing('selection-bar', box(182, 280, 953.8, 38)), PIN]), REVIEW)).toEqual([])
  })

  it('in 3D asks for the shape’s middle, not the box of its eight corners', () => {
    const turned = room([thing('selection-bar', box(182, 380, 953.8, 38))], { flat: false })
    expect(onThePressed(turned, REVIEW)).toEqual([])
    expect(said(onThePressed(turned, shape('Review', box(808.2, 360, 46, 53.7))))).toEqual(['4: selection-bar / selection-shape'])
  })

  it('leaves out the drawing’s own words', () => {
    const name = thing('shape-names', box(815, 420, 33, 16), { of: 'drawing', pressable: false })
    expect(onThePressed(room([name]), REVIEW)).toEqual([])
  })
})

describe('rule 2: no thing that takes a press lies under another thing of the room', () => {
  it('finds fault 7: the bar over a selection under the run’s controls, by 146 x 34 px', () => {
    const found = onEachOther(room([thing('selection-bar', box(160, 448, 728, 38)), thing('playback-bar', box(445, 444, 146, 38))]))
    expect(said(found)).toEqual(['2: selection-bar / playback-bar'])
    expect(found[0].says).toContain('by 146 x 34 px')
  })

  it("finds a link's plate lying on the camera's row: no rule of the links' cut forgives it", () => {
    const found = onEachOther(room([thing('view-bar', box(714, 600, 258, 38)), thing('rim-plate', box(827, 624, 81, 20), { of: 'drawing', moves: 'hops' })]))
    expect(said(found)).toEqual(['2: view-bar / rim-plate'])
    expect(found[0].px).toBe(14)
  })

  it('finds a bar on a link’s plate, which the scene draws', () => {
    expect(said(onEachOther(room([thing('selection-bar', box(248, 235, 728, 38)), thing('rim-plate', box(563.7, 236.8, 123, 20), { of: 'drawing' })])))).toEqual(['2: selection-bar / rim-plate'])
  })

  it('lets the bar over a selection pass over a read thing that takes no press where its row says so, and finds it on one that takes a press', () => {
    const over = box(100, 100, 200, 50)
    expect(onEachOther(room([thing('selection-bar', over), thing('layer-sign', over, { pressable: false })]))).toEqual([])
    expect(said(onEachOther(room([thing('selection-bar', over), thing('layer-eyes', over)])))).toEqual(['2: selection-bar / layer-eyes'])
    expect(said(onEachOther(room([thing('selection-bar', over), thing('voice-sign', over, { pressable: false })])))).toEqual(['2: selection-bar / voice-sign'])
  })

  it('rule 4 lets a thing lie on the pressed shape where its answer says `onShape`, and still not on the pin', () => {
    const bar = thing('selection-bar', box(200, 262, 800, 38))
    const review = shape('Review', box(250, 280, 100, 40), { selected: true })
    const answer = (gave: string): Said => ({ id: 'selection-bar', at: bar.box, gave, folded: false, door: { at: bar.box, gave } })
    expect(said(onThePressed(room([bar], { said: [answer('sent')] }), review))).toEqual(['4: selection-bar / selection-shape'])
    expect(onThePressed(room([bar], { said: [answer('onShape')] }), review)).toEqual([])
    const pin = thing('here-marker', box(290, 250, 20, 30), { of: 'drawing' })
    expect(said(onThePressed(room([bar, pin], { said: [answer('onShape')] }), review))).toEqual(['4: selection-bar / here-marker'])
  })

  it('rule 1 finds a thing the page says is placed and the reader does not read in sight', () => {
    const at = box(200, 262, 800, 38)
    const found = notWhereSaid(room([], { said: [{ id: 'selection-bar', at, gave: '', folded: false, door: { at, gave: '' } }] }))
    expect(found.map((one) => one.says)).toEqual(['the page says the room put selection-bar at 200,262 800 x 38, and no such thing is read in sight on the stage'])
  })

  it('the pin’s hop is the marker’s own `HOP_PX` (src/hereMarker/place.ts), which the rules say a second time', () => {
    const line = /^export const HOP_PX = (\d+)$/m.exec(readFileSync(new URL('../../hereMarker/place.ts', import.meta.url), 'utf8'))
    expect(line?.[1]).toBe(String(PIN_HOPS))
  })

  it('lets lie what may: two that take no press, the drawing’s words, the pin (rule 4’s)', () => {
    const over = box(100, 100, 200, 50)
    expect(onEachOther(room([thing('voice-sign', over, { pressable: false }), thing('phase-plate', over, { pressable: false })]))).toEqual([])

    expect(onEachOther(room([thing('selection-bar', over), thing('shape-names', over, { of: 'drawing', pressable: false }), { ...PIN, box: over }]))).toEqual([])
  })
})

describe('rule 3: every thing whole inside the stage', () => {
  it('finds a link’s plate 111.5 px outside, as main has it, and is clear of a thing at the stage’s edge', () => {
    const stage = { stage: box(52, 80, 932, 614) }
    const found = outsideTheStage(room([thing('rim-plate', box(1014.5, 460.3, 81, 20), { of: 'drawing' })], stage))
    expect(found[0].says).toContain('111.5 px outside')
    expect(outsideTheStage(room([thing('legend', box(52, 660, 154, 34))], stage))).toEqual([])
  })
})

describe('rule 6: a press reaches every control', () => {
  it('finds a thing with controls under another', () => {
    const under = { controls: 22, reached: 10, notReached: '"Blue body" under "Play the story"' }
    expect(notReached(room([thing('selection-bar', box(160, 448, 728, 38), under)]))[0].says).toContain('10 of its 22 controls')

  })
})

describe('rule 7: at rest nothing moves, comes or goes', () => {
  const stood = (things: Partial<Stood['things'][number]>[]): Stood => ({ frames: 121, things: things.map((one) => ({ id: 'selection-bar', name: 'the bar', of: 'page', moves: 'hops', framesSeen: 121, timesMoved: 0, furthest: 0, ...one })) })

  it('finds fault 3: the bar moved eleven times in two seconds', () => {
    expect(notAtRest(stood([{ timesMoved: 11, furthest: 20 }]))[0].says).toContain('moved 11 times, up to 20 px')
    expect(notAtRest(stood([{ furthest: 0.5 }]))).toEqual([])
  })

  it('reads the pin with the room of its hop, and no further', () => {
    expect(notAtRest(stood([{ id: 'here-marker', of: 'drawing', timesMoved: 30, furthest: 8.2 }]))).toEqual([])
    expect(said(notAtRest(stood([{ id: 'here-marker', of: 'drawing', timesMoved: 11, furthest: 20 }])))).toEqual(['7: here-marker / rest'])
  })

  it('finds a thing that left, and leaves out what its row says comes and goes', () => {
    expect(notAtRest(stood([{ id: 'layer-sign', framesSeen: 107 }]))[0].says).toContain('107 of the frames only')
    expect(notAtRest(stood([{ id: 'messages', moves: 'comesAndGoes', framesSeen: 40, furthest: 3.7 }]))).toEqual([])
  })
})

describe('rule 8, as a first sitting reads it', () => {
  it('finds a toolbar of the stage that no row reads, as Basic’s flow bar was', () => {
    expect(said(undeclared(room([BAR, thing('unlisted:flowbar__bar', box(400, 640, 300, 38))])))).toEqual(['8: unlisted:flowbar__bar / the lists'])
  })
})

describe('rule 10, as a first sitting reads it', () => {
  it('finds a shape whose middle a press does not reach', () => {
    const production = shape('Production', box(830, 380, 88, 50), { under: '"Camera"' })
    expect(said(shapesUnderThings(room([], { shapes: [REVIEW, production] })).findings)).toEqual(['10: Production / "Camera"'])
  })

  // The workspace's drawing with phases just made, 1280 x 720, flat, "LLM gateway" pressed, as the reader read it on a built copy: the phases' window keeps no room there and lies over the drawing's top.
  const WINDOW = thing('phases-bar', box(198, 92, 640, 162.3), { name: "the phases' bar" })
  const LEGEND = thing('legend', box(64, 402, 154, 34), { name: 'the legend' })
  const UNDER = [
    shape('Conversation', box(179, 167, 45, 45), { under: '"TodayNextAll phases at onceChange phases"', underThing: 'phases-bar' }),
    shape('Reviewer', box(714, 164, 43, 50), { under: '"Gone from"', underThing: 'phases-bar' }),
    shape('Checkpoint', box(168, 384, 66, 39), { under: '"Legend"', underThing: 'legend' }),
  ]
  const row7 = (more: Partial<Room> = {}): Room => room([WINDOW, LEGEND], { shapes: UNDER, ...more })
  const NO_ROOM_KEPT = { noRoomKept: ['phases-bar'] }
  const LEFT_OUT = 'rule 10 left out 2 middles under the phases\' bar, which keeps no room (`room: \'none\'`): "Conversation", "Reviewer"'

  it('does not hold a middle under a thing that says `room: \'none\'`, holds one under a thing that keeps its room, and says how many it left out and under what', () => {
    const { findings, leftOut } = shapesUnderThings(row7(NO_ROOM_KEPT))
    expect(said(findings)).toEqual(['10: Checkpoint / "Legend"'])
    expect(leftOut).toEqual([
      { shape: 'Conversation', under: "the phases' bar" },
      { shape: 'Reviewer', under: "the phases' bar" },
    ])
    expect(saysLeftOut(leftOut)).toBe(LEFT_OUT)
  })

  it('holds the same middles where the thing over them keeps its room, and then leaves out none', () => {
    const { findings, leftOut } = shapesUnderThings(row7())
    expect(said(findings)).toEqual(['10: Conversation / "TodayNextAll phases at onceChange phases"', '10: Reviewer / "Gone from"', '10: Checkpoint / "Legend"'])
    expect(leftOut).toEqual([])
    expect(saysLeftOut(leftOut)).toBeNull()
  })

  it('where a thing was sent leaves out the same middles, said once however often the row reads them; where none was sent it judges nothing and leaves out nothing', () => {
    const shrunk: Said = { id: 'selection-bar', at: box(431, 321, 512, 38), gave: 'shrink', folded: false, door: null }
    const answer = shapesUnderWhatWasSent(row7({ ...NO_ROOM_KEPT, said: [shrunk] }))
    expect(said(answer.findings)).toEqual(['10: Checkpoint / "Legend"'])
    expect(saysLeftOut([...answer.leftOut, ...answer.leftOut])).toBe(LEFT_OUT)
    expect(shapesUnderWhatWasSent(row7(NO_ROOM_KEPT))).toEqual({ findings: [], leftOut: [] })
  })

  it('says a single middle as one, and each thing that keeps no room by itself', () => {
    expect(saysLeftOut([{ shape: 'Reviewer', under: "the phases' bar" }, { shape: 'Build', under: 'the sign' }])).toBe('rule 10 left out 1 middle under the phases\' bar, which keeps no room (`room: \'none\'`): "Reviewer"; rule 10 left out 1 middle under the sign, which keeps no room (`room: \'none\'`): "Build"')
  })
})

describe('what a checker found unjudged', () => {
  const low = thing('selection-bar', box(182, 462, 953.8, 38))

  it('rule 4 in 3D: a thing on the pressed shape\'s own name, off its middle, is found with its px; on another shape\'s name, or flat, it is not', () => {
    const named = (of: string): Thing => thing('shape-names', box(800, 470, 60, 16), { of: 'drawing', pressable: false, shape: of })
    expect(onThePressed(room([low, named('Review')], { flat: false }), REVIEW)).toEqual([expect.objectContaining({ rule: 4, a: 'selection-bar', b: 'shape-names', px: 16 })])
    expect(onThePressed(room([low, named('Ticket')], { flat: false }), REVIEW)).toEqual([])
    expect(onThePressed(room([low, named('Review')]), REVIEW)).toEqual([])
  })

  it('rule 2: two things of one row on each other are found, with how deep', () => {
    expect(onEachOther(room([thing('view-bar', box(0, 0, 100, 30)), thing('view-bar', box(90, 10, 100, 30))]))).toEqual([expect.objectContaining({ rule: 2, a: 'view-bar', b: 'view-bar', px: 10 })])
  })

  it('rule 6: the controls of a thing whose body takes no press are counted (a message\'s cross)', () => {
    expect(said(notReached(room([thing('messages', box(0, 0, 300, 40), { pressable: false, controls: 2, reached: 1, notReached: '"Dismiss" under "Play"' })])))).toEqual(['6: messages / a press'])
  })
})
