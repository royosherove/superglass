import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { markWritten } from '../model/formatMarks'
import type { ArchDocument, CameraPose } from '../model/types'
import { CAMERA, CAMERA_LEAST_ZOOM, EXTENT, LIMITS, parseDocument, serializeDocument, WORLD } from '../model/validate'
import { NAME } from '../name.mjs'
import { openAlong } from '../remote/glide'
import { useDoc } from '../store/docStore'
import { TAKE_MOST_MS } from './take'
import type { Take } from './take'
import { readTake, TAKE_MOST_BYTES, TAKE_MOST_EVENTS, TAKE_MOST_PARTS, TAKE_MOST_PLACES, writeTake } from './takeWritten'
import { entriesAt, filmOf, MADE, nested, placed, poseAt, PROTO, refusal, REST, RICH, richTake, seededTake, stillTake, taken, turned, wayOf, withShapes, written, yard } from './takeWrittenTestkit'
import type { Raw } from './takeWrittenTestkit'

const MARK = markWritten('recording')

/** A written still take with these events. */
const withEvents = (events: unknown[]): string => turned(stillTake(), (raw) => void (raw.events = events))

/** The work of reading a text, counted, and the sentence where it is refused. */
function workOf(text: string): Record<'event' | 'drawing' | 'place' | 'part', number> & { said: string } {
  const work = { event: 0, drawing: 0, place: 0, part: 0 }
  // The work of the data flow and of each track has its rows in the file of its own, ./takeWritten<what>.test.ts.
  const answer = readTake(text, (what, many) => void (Object.hasOwn(work, what) && (work[what as keyof typeof work] += many)))
  return { ...work, said: answer.ok ? 'read' : answer.why }
}

/** A text of this many characters, each of them this code point. */
const lettersOf = (many: number, codePoint: number): string => String.fromCodePoint(codePoint).repeat(many)

afterEach(() => vi.restoreAllMocks())

describe('a take as it is written', () => {
  const take = richTake()
  const text = written(take, { width: 1280, height: 720 })
  const raw = JSON.parse(text) as { format: string; version: number; head: Raw; start: Raw; events: Raw[] }

  it('is one JSON text with a format mark, version 1, the head, the start and the events, in that order', () => {
    expect(Object.keys(raw)).toEqual(['format', 'version', 'head', 'start', 'events'])
    expect([raw.format, raw.version]).toEqual([MARK, 1])
    expect(raw.head).toEqual({
      name: 'Yard',
      made: MADE,
      length: 600,
      full: false,
      look: { flat: true, projection: 'perspective', rest: REST.press },
      stage: { width: 1280, height: 720 },
      theme: 'light',
      names: false,
    })
    expect(raw.start).toEqual({ drawing: JSON.parse(serializeDocument(take.drawing, { compact: true })), way: [], pose: poseAt(0) })
  })

  it('writes the events in the order of their times, each with its milliseconds: a move as ids with six numbers, another diagram as the way in, and a whole drawing only where a state is neither', () => {
    expect(raw.events.map((event) => [event.ms, event.kind])).toEqual([
      [RICH.dragged, 'moved'],
      [120, 'look'],
      [RICH.draggedOn, 'moved'],
      [150, 'pose'],
      [RICH.more, 'state'],
      [250, 'look'],
      [RICH.inside, 'diagram'],
      [RICH.movedInside, 'moved'],
      [RICH.moreInside, 'state'],
      [RICH.outside, 'diagram'],
      [500, 'pose'],
    ])
    const { width, depth, height } = take.drawing.nodes.crane.size
    expect(raw.events[0]).toEqual({ ms: RICH.dragged, kind: 'moved', shapes: [['crane', 12, 3, 0, width, depth, height]] })
    expect(raw.events[2]).toEqual({ ms: RICH.draggedOn, kind: 'moved', shapes: [['crane', 24.25, -6, 4, width + 8, depth, height + 8]] })
    expect(raw.events[3]).toEqual({ ms: 150, kind: 'pose', pose: poseAt(4) })
    expect(raw.events[5]).toEqual({ ms: 250, kind: 'look', look: { flat: false, projection: 'orthographic', rest: REST.focus } })
    expect(raw.events[6]).toEqual({ ms: RICH.inside, kind: 'diagram', way: ['shed'] })
    expect([raw.events[8].way, raw.events[9]]).toEqual([['shed'], { ms: RICH.outside, kind: 'diagram', way: [] }])
  })

  it('lays every whole drawing as the writer of a drawing file writes it, to the letter', () => {
    for (const whole of [take.drawing, take.states[2].is, take.states[5].is]) expect(text).toContain(`"drawing":${serializeDocument(whole, { compact: true })},"way":`)
    expect(text.split('"drawing":').length - 1).toBe(3)
  })

  it('writes no key and no text but those of the take: outside its drawings every key is of a closed list and every text is the mark, the name, an id or a word of looking', () => {
    const keys = new Set<string>()
    const texts = new Set<string>()
    const walk = (value: unknown): void => {
      if (typeof value === 'string') texts.add(value)
      if (typeof value !== 'object' || value === null) return
      for (const [key, inner] of Object.entries(value)) {
        if (!Array.isArray(value)) keys.add(key)
        if (key !== 'drawing') walk(inner)
      }
    }
    // The take with a command that was chosen and a shape, a connector and a loop that were pointed at: the hover is the last key that a take writes.
    walk(JSON.parse(written({ ...take, commands: [{ ms: 90, is: { id: 'yard.sweep', byKey: true } }], hover: [{ ms: 95, is: { nodeId: 'crane', edgeId: 'rope', loopId: 'spring' } }] }, { width: 1280, height: 720 })))
    const closed = 'commands drawing events flat focusLayerIds format full gone head height hover kind length look made ms name names phase phaseAt phaseHolds pose position projection rest shapes shownBy shownNodeIds stage start target theme version way width zoom'
    expect([...keys].sort()).toEqual(closed.split(' '))
    const words = ['moved', 'state', 'diagram', 'pose', 'look', 'perspective', 'orthographic', 'light', 'phase', 'person']
    const ids = ['crane', 'dock', 'shed', 'shelf', 'spring', 'rope', 'quay', 'yard.sweep']
    expect([...texts].sort()).toEqual([MARK, 'Yard', ...words, ...ids].sort())
  })

  it('writes nothing that a take carries beside what a take holds', () => {
    const more = { ...take, typed: 'a key that was pressed', look: { ...take.look, field: 'the text of a field', rest: { ...REST.press, title: 'Sweep the yard' } }, pose: { ...poseAt(0), element: 'a button' } }
    expect(written(more as unknown as Take, { width: 1280, height: 720 })).toBe(text)
  })

  it('leaves the size of the stage out where it is handed none, and the theme and the names where the take noted none', () => {
    const head = (JSON.parse(written({ ...take, head: undefined })) as typeof raw).head
    expect(Object.keys(head)).toEqual(['name', 'made', 'length', 'full', 'look'])
  })

  it('writes a state as a whole drawing where more than places and sizes changed, and where a place is past what a drawing holds', () => {
    const press = yard()
    const renamed: ArchDocument = { ...press, nodes: { ...press.nodes, dock: { ...press.nodes.dock, label: 'Pier' } } }
    const turnedToo = placed(press, 'dock', 5, 5)
    turnedToo.nodes.dock = { ...turnedToo.nodes.dock, rotation: 90 }
    const far = placed(press, 'dock', WORLD + 1, 0)
    const kindOf = (after: ArchDocument): unknown => (JSON.parse(written({ ...stillTake(press), states: [{ ms: 10, is: after }] })) as typeof raw).events[0].kind
    expect([renamed, turnedToo, far, withShapes(press, ['gate']), { ...press, name: 'Quay' }].map(kindOf)).toEqual(['state', 'state', 'state', 'state', 'state'])
    expect([placed(press, 'dock', WORLD, -WORLD), { ...press }].map(kindOf)).toEqual(['moved', 'moved'])
  })
})

describe('what is not written', () => {
  const heavy = (letter: number): ArchDocument => {
    const doc = withShapes(yard(), Array.from({ length: 120 }, (_, at) => `h${at}`))
    const nodes = Object.fromEntries(Object.entries(doc.nodes).map(([id, node]) => [id, { ...node, label: lettersOf(LIMITS.label, letter) }]))
    return { ...doc, nodes }
  }
  /** A take of whole states of a heavy drawing: each differs from the one before by a name. */
  const heavyTake = (letter: number, states: number): Take => {
    const press = heavy(letter)
    return { ...stillTake(press), states: Array.from({ length: states }, (_, at) => ({ ms: at, is: { ...press, name: `Yard ${at}` } })) }
  }

  it('refuses a take past 50 MB in a sentence, and counts bytes and not letters', () => {
    const sentence = 'This recording is larger than 50 MB, the most that Superglass keeps.'
    expect(TAKE_MOST_BYTES).toBe(50 * 1024 * 1024)
    // 123 shapes with a label of 10,000 letters: 1.2 million letters a whole state.
    expect(writeTake(heavyTake(0x61, 30), { made: MADE }).ok).toBe(true)
    expect(writeTake(heavyTake(0x61, 45), { made: MADE })).toEqual({ ok: false, why: sentence })
    // The same letters as three bytes each: 15 states are fewer letters than the bound and more bytes.
    expect(writeTake(heavyTake(0x4e2d, 15), { made: MADE })).toEqual({ ok: false, why: sentence })
  })

  it('refuses a drawing that the reader of a drawing file refuses: what is written is read', () => {
    // The yard holds five shapes in all; a drawing holds 20,000 at the most, the diagrams inside with it.
    const shapes = (inAll: number): ArchDocument => withShapes(yard(), Array.from({ length: inAll - 5 }, (_, at) => `s${at}`))
    const most = writeTake(stillTake(shapes(LIMITS.nodes)), { made: MADE })
    expect(most.ok && readTake(most.text).ok).toBe(true)
    expect(writeTake(stillTake(shapes(LIMITS.nodes + 1)), { made: MADE })).toEqual({ ok: false, why: 'The drawing of this recording at 0:00 is one that Superglass cannot open.' })
    const later = { ...stillTake(), states: [{ ms: 72_400, is: shapes(LIMITS.nodes + 1) }] }
    expect(writeTake(later, { made: MADE })).toEqual({ ok: false, why: 'The drawing of this recording at 1:12 is one that Superglass cannot open.' })
  })

  it('refuses a take of more events than a take of ten minutes can hold, one that is too long, and one whose times go back', () => {
    const pose = poseAt(1)
    const many = { ...stillTake(), poses: Array.from({ length: TAKE_MOST_EVENTS + 1 }, (_, at) => ({ ms: at / 100, is: pose })) }
    expect(writeTake(many, { made: MADE })).toEqual({ ok: false, why: 'This recording holds 60,001 events, more than the 60,000 that Superglass keeps.' })
    expect(writeTake({ ...stillTake(), length: TAKE_MOST_MS + 1001 }, { made: MADE })).toEqual({ ok: false, why: 'This recording is longer than 10 minutes.' })
    expect(writeTake({ ...stillTake(), length: TAKE_MOST_MS + 1000 }, { made: MADE }).ok).toBe(true)
    const back = { ...stillTake(), poses: [{ ms: 20, is: pose }, { ms: 10, is: pose }] }
    expect(writeTake(back, { made: MADE })).toEqual({ ok: false, why: 'This recording is damaged: its event 2 is earlier than the one before it.' })
  })

  it('refuses a take whose head, pose or way of looking is not as a take holds them, and never throws', () => {
    const broken: Array<[Partial<Take>, string]> = [
      [{ length: Number.NaN }, 'its head'],
      [{ look: { flat: true, projection: 'isometric' } as never }, 'its head'],
      [{ head: { theme: 'sepia', names: true } as never }, 'its head'],
      [{ pose: { ...poseAt(0), zoom: Number.POSITIVE_INFINITY } }, 'its start'],
      [{ poses: [{ ms: 5, is: { ...poseAt(0), position: [1, 2] as never } }] }, 'its event 1'],
      [{ looks: [{ ms: 5, is: { flat: true, projection: 'perspective', rest: { ...REST.press, shownBy: 'nobody' as never } } }] }, 'its event 1'],
    ]
    for (const [part, said] of broken) expect(writeTake({ ...stillTake(), ...part }, { made: MADE })).toEqual({ ok: false, why: `This recording is damaged: ${said} is not as a recording is written.` })
    expect(writeTake(stillTake(), { made: -1 })).toEqual({ ok: false, why: 'This recording is damaged: its head is not as a recording is written.' })
    expect(writeTake(null as never, { made: MADE })).toEqual({ ok: false, why: 'This recording could not be kept.' })
  })
})

describe('a take read back', () => {
  it('gives the same film: every drawing as its file and its way in, every pose and way of looking, the times, the head, and what stood beside it', () => {
    const take = richTake()
    const answer = readTake(written(take, { width: 1280, height: 720 }))
    if (!answer.ok) throw new Error(answer.why)
    expect(filmOf(answer.take)).toEqual(filmOf(take))
    expect([answer.made, answer.stage]).toEqual([MADE, { width: 1280, height: 720 }])
    // At the main diagram a drawing that is read is the drawing itself, to its last number.
    expect(answer.take.drawing).toEqual(take.drawing)
    expect(answer.take.states[1].is).toEqual(take.states[1].is)
    expect(answer.take.states[4].is.nodes.shelf).toEqual(take.states[4].is.nodes.shelf)
    const bare = readTake(written(take))
    expect(bare.ok && 'stage' in bare).toBe(false)
  })

  it.each([1, 2, 3])('answers what the take answers at every half millisecond of a take of 400 changes drawn by the seed %i', (seed) => {
    const take = seededTake(seed, 400)
    const read = taken(written(take))
    expect(filmOf(read)).toEqual(filmOf(take))
    expect([read.states.length, read.poses.length, read.looks.length]).toEqual([take.states.length, take.poses.length, take.looks.length])
    // The same take with every state written as a whole drawing: a move and a way into a diagram read back as the whole state does.
    const wholes = turned(take, (raw) => {
      let state = 0
      raw.events = (raw.events as Raw[]).map((event) => {
        if (event.kind === 'pose' || event.kind === 'look') return event
        const { ms, is } = take.states[state++]
        return { ms, kind: 'state', drawing: JSON.parse(serializeDocument(is, { compact: true })), way: wayOf(is) }
      })
    })
    const alone = taken(wholes)
    expect((JSON.parse(wholes) as { events: Raw[] }).events.filter((event) => event.kind === 'moved' || event.kind === 'diagram')).toEqual([])
    expect(filmOf(alone)).toEqual(filmOf(read))
    for (let ms = -1; ms <= take.length + 1; ms += 0.5) {
      const shown = entriesAt(take, ms)
      expect([entriesAt(read, ms), entriesAt(alone, ms)], `at ${ms} ms`).toEqual([shown, shown])
    }
  })

  it('reads back the steps of the store itself: two drags as moves, into a diagram, a drag there, out again, and a new label as a whole drawing', () => {
    const store = useDoc.getState
    const theirs = store().doc
    store().setDocument(yard())
    const press = store().doc
    const seen: ArchDocument[] = []
    const step = (does: () => void): void => {
      does()
      seen.push(store().doc)
    }
    step(() => store().apply((draft) => void (draft.nodes.crane.position.x += 30)))
    step(() => store().apply((draft) => void Object.assign(draft.nodes.crane.size, { width: draft.nodes.crane.size.width + 20 })))
    step(() => store().enterDiagram('shed'))
    step(() => store().apply((draft) => void (draft.nodes.shelf.lift = 6)))
    step(() => store().exitDiagram())
    step(() => store().apply((draft) => void (draft.nodes.dock.label = 'Pier')))
    store().setDocument(theirs)
    const take: Take = { ...stillTake(press), states: seen.map((is, at) => ({ ms: (at + 1) * 40, is })) }
    const text = written(take)
    expect((JSON.parse(text) as { events: Raw[] }).events.map((event) => event.kind)).toEqual(['moved', 'moved', 'diagram', 'moved', 'diagram', 'state'])
    expect(filmOf(taken(text))).toEqual(filmOf(take))
  })

  it('reads a take that was made before the head and the rest of looking were noted, and one whose stage had no camera', () => {
    const before = stillTake()
    const read = taken(written(before))
    expect(read).toEqual(before)
    expect(['head' in read, 'rest' in read.look, read.pose]).toEqual([false, false, null])
  })

  it('hands back plain data and reaches no store: the file brings in no store, no stage and no page', () => {
    const read = taken(written(richTake()))
    expect(structuredClone(read)).toEqual(read)
    const source = readFileSync(new URL('./takeWritten.ts', import.meta.url), 'utf8')
    const brought = [...source.matchAll(/^import (type )?.* from '(.*)'$/gm)].filter((line) => line[1] === undefined).map((line) => line[2])
    expect(brought.sort()).toEqual(['../model/colors', '../model/diagrams', '../model/formatMarks', '../model/validate', '../name.mjs', '../persistence/wholeDocument', '../remote/glide', '../sim/topology', './take', './takeCommands', './takeHover', './takeLayer', './takeSelected', './takeStanding', './takeStrength'])
  })

  /** A take with an entry in every track; its keys stand here in another order than in a text. */
  const everyTrack: Take = {
    ...stillTake(),
    length: 1000,
    strengths: [{ ms: 0, is: [{ layer: 'loft', fade: 0.9, fadeTo: 0.4, shown: 1, shownTo: 1 }] }],
    model: [{ ms: 90, is: { shape: 'shed', inHand: false } }],
    card: [{ ms: 100, is: { kind: 'shape', id: 'crane', stands: 'corner', neighbour: null } }, { ms: 700, is: null }],
    layer: [{ ms: 0, is: 'loft' }],
    hover: [{ ms: 80, is: { nodeId: 'winch', edgeId: null, loopId: null } }],
    commands: [{ ms: 120, is: { id: 'yard.sweep', byKey: false } }],
    selection: [{ ms: 100, is: { nodeIds: ['crane'], edgeIds: [] } }],
    pointer: [{ ms: 0, is: { x: 0.25, y: 0.5, down: true } }],
  }
  const TRACKS = ['pointer', 'selection', 'commands', 'hover', 'layer', 'card', 'model', 'strengths']
  const START = ['format', 'version', 'head', 'start', 'events']
  const keysOf = (text: string): string[] => Object.keys(JSON.parse(text) as Raw)

  it('gives every track entry for entry, and the text holds them after the events in one order', () => {
    const text = written(everyTrack)
    expect(keysOf(text)).toEqual([...START, ...TRACKS])
    expect(taken(text)).toEqual(everyTrack)
  })

  it.each(TRACKS.slice(1))('is written without its track "%s" where that is not in the order of its times, and with every other', (wrong) => {
    const [entry] = everyTrack[wrong as 'card'] ?? []
    const text = written({ ...everyTrack, [wrong]: [{ ...entry, ms: 700 }, { ...entry, ms: 100 }] })
    expect(keysOf(text)).toEqual([...START, ...TRACKS.filter((key) => key !== wrong)])
  })
})

describe('a text from anybody', () => {
  const READS = 'This recording is larger than 50 MB, the most that Superglass reads.'
  const NO_JSON = 'This is not a recording: it is not valid JSON.'
  const NO_MARK = `This is not a recording: it does not carry a recording's "format" marker.`
  const damaged = (part: string): string => `This recording is damaged: ${part} is not as a recording is written.`

  it('is refused by its size before it is parsed: by its letters, and by its bytes where they are more', () => {
    const parse = vi.spyOn(JSON, 'parse')
    expect(workOf(lettersOf(TAKE_MOST_BYTES + 1, 0x20))).toEqual({ event: 0, drawing: 0, place: 0, part: 0, said: READS })
    expect(refusal(lettersOf(TAKE_MOST_BYTES / 2, 0x4e2d))).toBe(READS)
    expect(parse).not.toHaveBeenCalled()
    // At the bound itself the text is looked at: spaces alone are no JSON.
    expect(refusal(lettersOf(TAKE_MOST_BYTES, 0x20))).toBe(NO_JSON)
  })

  it('counts the bytes as a file holds them: three for a lone half of a pair, four for a pair', () => {
    const [half, pair, space] = [0xd800, 0x1f600, 0x20]
    // Lone halves up to the bound: 17,476,266 of them and two spaces.
    const halves = lettersOf(Math.floor(TAKE_MOST_BYTES / 3), half) + lettersOf(TAKE_MOST_BYTES % 3, space)
    const pairs = lettersOf(TAKE_MOST_BYTES / 4, pair)
    for (const full of [halves, pairs]) {
      expect(Buffer.byteLength(full)).toBe(TAKE_MOST_BYTES)
      expect(refusal(full)).toBe(NO_JSON)
      expect(refusal(full + lettersOf(1, space))).toBe(READS)
    }
  })

  it('is refused where it is no text, before anything of it is asked: a list of one text, an object that gives a text, the bytes of a text', () => {
    const good = written(stillTake())
    const parse = vi.spyOn(JSON, 'parse')
    const length = vi.fn(() => 1)
    const noTexts: unknown[] = [[good], { length: 0, toString: () => good }, Buffer.from(good), Object.defineProperty({}, 'length', { get: length }), 12, null, undefined]
    for (const value of noTexts) expect(readTake(value as never)).toEqual({ ok: false, why: 'This recording could not be read.' })
    expect(parse).not.toHaveBeenCalled()
    expect(length).not.toHaveBeenCalled()
    expect(readTake(good).ok).toBe(true)
  })

  it('holds a pose to what the camera of a saved view may hold: each number of where it stands and of where it looks, and its zoom', () => {
    const posed = (pose: object): string => withEvents([{ ms: 1, kind: 'pose', pose }])
    const startPosed = (pose: object): string => turned(stillTake(), (raw) => void ((raw.start as Raw).pose = pose))
    const edge: CameraPose = { ...poseAt(0), position: [CAMERA, -CAMERA, 0], target: [-CAMERA, 0, CAMERA], zoom: CAMERA_LEAST_ZOOM }
    const wide: CameraPose = { ...edge, zoom: WORLD }
    expect(taken(posed(edge)).poses[0].is).toEqual(edge)
    expect(taken(startPosed(wide)).pose).toEqual(wide)
    const past: CameraPose[] = [
      { ...edge, position: [CAMERA + 1, 0, 0] },
      { ...edge, position: [0, -CAMERA - 1, 0] },
      { ...edge, target: [0, 0, CAMERA + 1] },
      { ...edge, target: [1e308, 0, 0] },
      { ...edge, zoom: CAMERA_LEAST_ZOOM / 2 },
      { ...edge, zoom: 0 },
      { ...edge, zoom: -1 },
      { ...edge, zoom: WORLD + 1 },
    ]
    for (const pose of past) {
      expect(refusal(posed(pose))).toBe(damaged('its event 1'))
      expect(refusal(startPosed(pose))).toBe(damaged('its start'))
      // The writer holds the same: what it writes is read.
      expect(writeTake({ ...stillTake(), poses: [{ ms: 1, is: pose }] }, { made: MADE })).toEqual({ ok: false, why: damaged('its event 1') })
    }
    expect(writeTake({ ...stillTake(), pose: wide, poses: [{ ms: 1, is: edge }] }, { made: MADE }).ok).toBe(true)
  })

  it('names the product in its sentences as the one declaration of the name says it', () => {
    expect(refusal(turned(stillTake(), (raw) => void (raw.version = 2)))).toBe(`This recording was written by a newer version of ${NAME.display} (format version 2); this one reads version 1.`)
    expect(refusal(withEvents([{ ms: 5, kind: 'state', drawing: [], way: [] }]))).toBe(`The drawing of this recording at 0:00 is one that ${NAME.display} cannot open.`)
  })

  it('is refused in a sentence where it is no JSON, and where it is JSON and no recording', () => {
    for (const text of ['', 'Yard', '{"format":', written(stillTake()).slice(0, -1)]) expect(refusal(text), text.slice(0, 20)).toBe(NO_JSON)
    for (const text of ['[]', '12', 'null', '"a text"', 'true', '{}', '{"format":"recording"}', serializeDocument(yard()), JSON.stringify([JSON.parse(written(stillTake()))])]) expect(refusal(text), text.slice(0, 20)).toBe(NO_MARK)
  })

  it('is refused in a sentence, with no throw, where 10,000 lists lie in one another: at its top, in its head, in its start, in a drawing and in an event', () => {
    const nest = `${lettersOf(10_000, 0x5b)}${lettersOf(10_000, 0x5d)}`
    const take = richTake()
    const good = written(take)
    expect(refusal(nest)).toBe(NO_MARK)
    expect(refusal(good.replace('"look":{', `"look":${nest},"was":{`))).toBe(damaged('its head'))
    expect(refusal(good.replace('"way":[]', `"way":${nest}`))).toBe(damaged('its start'))
    expect(refusal(good.replace('"drawing":{', `"drawing":${nest},"was":{`))).toBe('The drawing of this recording at 0:00 is one that Superglass cannot open.')
    expect(refusal(good.replace('"kind":"pose","pose":{', `"kind":"pose","pose":${nest},"was":{`))).toBe(damaged('its event 4'))
    expect(refusal(good.replace('"shapes":[', `"shapes":[${nest},`))).toBe(damaged('its event 1'))
    // Inside a drawing the reader of a drawing file answers: it leaves out what is no shape.
    expect(Object.keys(taken(good.replace('"nodes":{', `"nodes":{"deep":${nest},`)).drawing.nodes)).toEqual(['crane', 'dock', 'shed'])
    // In a part that the reader does not know, the lists are never walked.
    expect(filmOf(taken(good.replace('"events":[', `"later":${nest},"events":[{"ms":0,"kind":"sound","is":${nest}},`)))).toEqual(filmOf(take))
  })

  it('is refused where it says a newer version, in one sentence that names the version, and where it says none that is one', () => {
    const versioned = (version: unknown): string => turned(stillTake(), (raw) => void (raw.version = version))
    expect(refusal(versioned(2))).toBe('This recording was written by a newer version of Superglass (format version 2); this one reads version 1.')
    expect(refusal(versioned(31))).toBe('This recording was written by a newer version of Superglass (format version 31); this one reads version 1.')
    for (const version of [0, -1, 1.5, '1', null, [1]]) expect(refusal(versioned(version)), String(version)).toBe(damaged('its format version'))
    expect(refusal(turned(stillTake(), (raw) => void delete raw.version))).toBe(damaged('its format version'))
  })

  it('passes over an event of a kind that it does not know, whatever the event holds, and shows the same film', () => {
    const take = richTake()
    const more = turned(take, (raw) => {
      const events = raw.events as Raw[]
      events.splice(3, 0, { ms: 133.5, kind: 'pointer', at: [0.5, 0.25], down: true }, { ms: 140, kind: 'stage', width: 900, height: 500 }, { ms: 140, kind: 'toString' }, { ms: 140, kind: 7, shapes: 'x' }, { ms: 140 })
      events.push({ ms: 599, kind: 'sound', is: { deep: [[[{}]]] } })
    })
    expect(filmOf(taken(more))).toEqual(filmOf(take))
    // What is passed over still has a time, and its time may not go back.
    expect(refusal(withEvents([{ ms: 50, kind: 'pointer' }, { ms: 40, kind: 'pointer' }]))).toBe('This recording is damaged: its event 2 is earlier than the one before it.')
    expect(refusal(withEvents([{ kind: 'pointer' }]))).toBe(damaged('its event 1'))
  })

  it('passes over a key of the text that it does not know, wherever the key stands and whatever it holds, and reads the same take', () => {
    const take = richTake()
    const plain = taken(written(take))
    const more = turned(take, (raw) => {
      raw.gestures = [[5, 'pinch', 1], [9]]
      raw.menus = { open: ['file'], deep: [[[{}]]] }
      raw.later = null
    })
    expect(taken(more)).toEqual(plain)
    expect(taken(JSON.stringify({ gestures: 'none', ...(JSON.parse(written(take)) as Raw) }))).toEqual(plain)
    expect(filmOf(taken(more))).toEqual(filmOf(take))
  })

  it('takes every whole drawing as the reader of a drawing file gives it: mended where it mends, and the take refused in one sentence where it refuses', () => {
    const mended = taken(turned(stillTake(), (raw) => void (((raw.start as Raw).drawing as { nodes: Record<string, Raw> }).nodes.crane.lift = 'high')))
    expect(mended.drawing.nodes.crane.lift).toBe(0)
    const noDrawing = { format: 'something else', nodes: {} }
    expect(refusal(turned(stillTake(), (raw) => void ((raw.start as Raw).drawing = noDrawing)))).toBe('The drawing of this recording at 0:00 is one that Superglass cannot open.')
    expect(refusal(withEvents([{ ms: 72_400, kind: 'state', drawing: 12, way: [] }]))).toBe('The drawing of this recording at 1:12 is one that Superglass cannot open.')
    const tooMany = { ...JSON.parse(serializeDocument(yard(), { compact: true })), diagrams: Object.fromEntries(Array.from({ length: LIMITS.diagrams + 1 }, (_, at) => [`d${at}`, {}])) }
    expect(refusal(withEvents([{ ms: 5, kind: 'state', drawing: tooMany, way: [] }]))).toBe('The drawing of this recording at 0:00 is one that Superglass cannot open.')
  })

  it('goes into a diagram only as far as the way exists in the drawing', () => {
    const lost = taken(withEvents([{ ms: 5, kind: 'diagram', way: ['shed', 'nothing'] }, { ms: 6, kind: 'diagram', way: ['dock'] }]))
    expect(lost.states.map((state) => [typeof state.is.openDiagramId, Object.keys(state.is.nodes)])).toEqual([
      ['string', ['shelf', 'bench']],
      ['undefined', ['crane', 'dock', 'shed']],
    ])
  })

  it('is refused where its head, its start or an event is not as a recording is written', () => {
    const still = stillTake()
    const headTurned = (turn: (head: Raw) => void): string => turned(still, (raw) => turn(raw.head as Raw))
    const startTurned = (turn: (start: Raw) => void): string => turned(still, (raw) => turn(raw.start as Raw))
    const heads: Array<(head: Raw) => void> = [
      (head) => void (head.made = '2031'),
      (head) => void (head.made = -5),
      (head) => void (head.length = null),
      (head) => void (head.full = 'no'),
      (head) => void delete head.look,
      (head) => void (head.look = { flat: 1, projection: 'perspective' }),
      (head) => void (head.look = { flat: true, projection: 'perspective', rest: { ...REST.press, phaseAt: 12 } }),
      (head) => void (head.look = { flat: true, projection: 'perspective', rest: { ...REST.press, focusLayerIds: [PROTO] } }),
      (head) => void (head.look = { flat: true, projection: 'perspective', rest: { phaseAt: null } }),
      (head) => void (head.theme = 'dark'),
      (head) => void Object.assign(head, { theme: 'dark', names: 1 }),
      (head) => void (head.stage = { width: 0, height: 720 }),
      (head) => void (head.stage = [1280, 720]),
    ]
    heads.forEach((turn, at) => expect(refusal(headTurned(turn)), `head ${at}`).toBe(damaged('its head')))
    for (const head of [undefined, null, 5, [], 'head']) expect(refusal(turned(still, (raw) => void (raw.head = head)))).toBe(damaged('its head'))
    const starts: Array<(start: Raw) => void> = [
      (start) => void (start.way = 'shed'),
      (start) => void (start.way = [5]),
      (start) => void (start.way = Array.from({ length: LIMITS.diagrams + 1 }, () => 'shed')),
      (start) => void delete start.pose,
      (start) => void (start.pose = { ...poseAt(0), target: [0, 0, '0'] }),
      (start) => void (start.pose = { ...poseAt(0), projection: 'flat' }),
    ]
    starts.forEach((turn, at) => expect(refusal(startTurned(turn)), `start ${at}`).toBe(damaged('its start')))
    for (const start of [undefined, null, [], 'start']) expect(refusal(turned(still, (raw) => void (raw.start = start)))).toBe(damaged('its start'))
    for (const events of [undefined, null, {}, 'events', 5]) expect(refusal(turned(still, (raw) => void (raw.events = events)))).toBe(damaged('its list of events'))
    const size = [120, 80, 40]
    const events: unknown[] = [
      null,
      [],
      'event',
      { ms: '5', kind: 'pose', pose: poseAt(1) },
      { ms: -1, kind: 'pose', pose: poseAt(1) },
      { ms: 5, kind: 'pose' },
      { ms: 5, kind: 'pose', pose: { ...poseAt(1), zoom: null } },
      { ms: 5, kind: 'look', look: { flat: true } },
      { ms: 5, kind: 'diagram' },
      { ms: 5, kind: 'state', drawing: JSON.parse(serializeDocument(yard(), { compact: true })) },
      { ms: 5, kind: 'moved' },
      { ms: 5, kind: 'moved', shapes: { crane: [1, 2, 0, ...size] } },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, 2, 0, ...size, 9]] },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, 2, 0, 120, 80]] },
      { ms: 5, kind: 'moved', shapes: [['nothing', 1, 2, 0, ...size]] },
      { ms: 5, kind: 'moved', shapes: [['toString', 1, 2, 0, ...size]] },
      { ms: 5, kind: 'moved', shapes: [[PROTO, 1, 2, 0, ...size]] },
      { ms: 5, kind: 'moved', shapes: [['crane', WORLD + 1, 2, 0, ...size]] },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, 2, EXTENT + 1, ...size]] },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, 2, 0, 0.5, 80, 40]] },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, 2, 0, 120, 80, -1]] },
      { ms: 5, kind: 'moved', shapes: [['crane', 1, '2', 0, ...size]] },
    ]
    events.forEach((event, at) => expect(refusal(withEvents([{ ms: 1, kind: 'pose', pose: poseAt(0) }, event])), `event ${at}`).toBe(damaged('its event 2')))
  })

  it('holds a number that JSON reads past every number for no number', () => {
    const past = (key: string): string => written(richTake()).replace(new RegExp(`"${key}":[-0-9.]+`), `"${key}":1e999`)
    expect([refusal(past('made')), refusal(past('length')), refusal(past('zoom')), refusal(past('ms'))]).toEqual([damaged('its head'), damaged('its head'), damaged('its start'), damaged('its event 1')])
  })

  it('is refused where it is longer than ten minutes and one second, holds more events than a take can, or its times go back', () => {
    const lasting = (length: number): string => turned(stillTake(), (raw) => void ((raw.head as Raw).length = length))
    expect(refusal(lasting(TAKE_MOST_MS + 1001))).toBe('This recording is longer than 10 minutes.')
    expect(readTake(lasting(TAKE_MOST_MS + 1000)).ok).toBe(true)
    expect(refusal(withEvents([{ ms: TAKE_MOST_MS + 1001, kind: 'pointer' }]))).toBe('This recording is longer than 10 minutes.')
    const pose = poseAt(2)
    expect(refusal(withEvents([{ ms: 10, kind: 'pose', pose }, { ms: 10, kind: 'pose', pose }, { ms: 9.5, kind: 'pose', pose }]))).toBe('This recording is damaged: its event 3 is earlier than the one before it.')
    const many = withEvents(Array.from({ length: TAKE_MOST_EVENTS + 1 }, () => ({ ms: 1, kind: 'pointer' })))
    expect(refusal(many)).toBe('This recording holds 60,001 events, more than the 60,000 that Superglass reads.')
    // The count is asked before any event is read, and before the drawing is.
    expect(workOf(many)).toMatchObject({ event: 0, drawing: 0, place: 0 })
  })

  it('does a bounded work, held by counting: one look an event, one reading a whole drawing, and the places of a move', () => {
    const full = withEvents(Array.from({ length: TAKE_MOST_EVENTS }, (_, at) => ({ ms: at / 100, kind: at % 2 === 0 ? 'pointer' : 'sound' })))
    expect(workOf(full)).toEqual({ event: TAKE_MOST_EVENTS, drawing: 1, place: 0, part: 8, said: 'read' })
    // The rich take: three moves, and into the one diagram inside and out of it again.
    expect(workOf(written(richTake()))).toEqual({ event: 11, drawing: 3, place: 3 + 3 + 2 + 2 + 2, part: 8 + 9 + 10, said: 'read' })
    // A whole drawing is read once, the smallest too: as many readings as whole states and the start, and the events bound them.
    const smallest = { format: markWritten('drawing'), version: 1 }
    expect(workOf(withEvents(Array.from({ length: 2000 }, (_, at) => ({ ms: at, kind: 'state', drawing: smallest, way: [] }))))).toEqual({ event: 2000, drawing: 2001, place: 0, part: 8, said: 'read' })
    // A move costs the shapes on the stage, however few it moves: 1,000 moves of nothing on 3 shapes.
    expect(workOf(withEvents(Array.from({ length: 1000 }, () => ({ ms: 1, kind: 'moved', shapes: [] }))))).toEqual({ event: 1000, drawing: 1, place: 3000, part: 8, said: 'read' })
  })

  it('refuses a text whose moves would copy more places than the bound, at the bound and not after it', () => {
    const large = withShapes(yard(), Array.from({ length: 997 }, (_, at) => `n${at}`))
    const moves = (many: number): string => turned(stillTake(large), (raw) => void (raw.events = Array.from({ length: many }, () => ({ ms: 1, kind: 'moved', shapes: [] }))))
    expect(TAKE_MOST_PLACES / 1000).toBe(5000)
    expect(workOf(moves(5000))).toEqual({ event: 5000, drawing: 1, place: TAKE_MOST_PLACES, part: 1005, said: 'read' })
    expect(workOf(moves(5001))).toEqual({ event: 5001, drawing: 1, place: TAKE_MOST_PLACES, part: 1005, said: 'This recording moves the shapes of a large drawing more often than Superglass reads.' })
    // The writer holds the same count: what it writes is read.
    const dragged = (many: number): Take => {
      const states = [large]
      for (let at = 0; at < many; at += 1) states.push({ ...states[at] })
      return { ...stillTake(large), states: states.slice(1).map((is) => ({ ms: 1, is })) }
    }
    expect(writeTake(dragged(5000), { made: MADE }).ok).toBe(true)
    expect(writeTake(dragged(5001), { made: MADE })).toEqual({ ok: false, why: 'This recording moves the shapes of a large drawing more often than Superglass keeps.' })
  })

  it('counts a change of diagram before it is made: the diagrams inside the drawing, the levels left, and the trail copied at each level gone into', () => {
    const goes = (way: string[]): object => ({ ms: 1, kind: 'diagram', way })
    // The yard holds one diagram inside. Into it: 1 + 0 + 1. Out of it: 1 + 1 + 0. A way is counted by its length, wherever it leads: 1 + 0 + (1 + 2 + 3).
    expect(workOf(withEvents([goes(['shed'])])).place).toBe(2)
    expect(workOf(withEvents([goes(['shed']), goes([])])).place).toBe(2 + 2)
    expect(workOf(withEvents([goes(['dock', 'nothing', 'shed'])])).place).toBe(7)
    // 1,000 diagrams in one another: 1,000 + 0 + 500,500 to go all the way in, 1,000 + 1,000 + 0 to come out.
    const { drawing, way } = nested(1000)
    expect(workOf(turned(stillTake(drawing), (raw) => void (raw.events = [goes(way), goes([])]))).place).toBe(501_500 + 2000)
  })

  it('refuses a text whose changes of diagram would copy more places than the bound, in a sentence of its own, at the bound and not after it', () => {
    const { drawing, way } = nested(1000)
    const goes = (many: number): string => turned(stillTake(drawing), (raw) => void (raw.events = Array.from({ length: many }, () => ({ ms: 1, kind: 'diagram', way }))))
    // The first from the main diagram, each later one from the innermost: 501,500 + 8 * 502,500.
    expect(workOf(goes(9))).toEqual({ event: 9, drawing: 1, place: 4_521_500, part: 3001, said: 'read' })
    expect(workOf(goes(10))).toEqual({ event: 10, drawing: 1, place: 4_521_500, part: 3001, said: 'This recording goes in and out of the diagrams of a large drawing more often than Superglass reads.' })
    // Moves and changes of diagram are one count of places.
    const large = withShapes(drawing, Array.from({ length: 999 }, (_, at) => `m${at}`))
    const both = turned(stillTake(large), (raw) => void (raw.events = [...Array.from({ length: 4500 }, () => ({ ms: 1, kind: 'moved', shapes: [] })), { ms: 1, kind: 'diagram', way }]))
    expect(workOf(both)).toMatchObject({ place: 4_500_000, said: 'This recording goes in and out of the diagrams of a large drawing more often than Superglass reads.' })
    // The writer holds the same count: what it writes is read.
    const inAndOut = (times: number): Take => {
      const states = Array.from({ length: times }, (_, at) => (at % 2 === 0 ? openAlong(drawing, way) : drawing))
      return { ...stillTake(drawing), states: states.map((is, at) => ({ ms: at, is })) }
    }
    expect(workOf(written(inAndOut(18))).place).toBe(9 * 501_500 + 9 * 2000)
    expect(writeTake(inAndOut(19), { made: MADE })).toEqual({ ok: false, why: 'This recording goes in and out of the diagrams of a large drawing more often than Superglass keeps.' })
  })

  it('counts the parts of every whole drawing before the reader of a drawing is asked: the shapes, connectors, layers and saved views of each diagram, and each diagram inside a shape', () => {
    // The yard: three shapes and a layer; inside the shed a diagram (one) of two shapes and a layer.
    expect(workOf(written(stillTake())).part).toBe(3 + 1 + 1 + 2 + 1)
    const startTurned = (turn: (drawing: Raw) => unknown): string => turned(stillTake(), (raw) => void ((raw.start as Raw).drawing = turn((raw.start as Raw).drawing as Raw)))
    // A table counts the same as a list and by ids, and the tables of a diagram inside count as those of the main one.
    expect(workOf(startTurned((drawing) => ({ ...drawing, nodes: Object.values(drawing.nodes as Raw), diagrams: Object.values(drawing.diagrams as Raw) }))).part).toBe(8)
    const three = { a: {}, b: {}, c: {} }
    expect(workOf(startTurned((drawing) => ({ ...drawing, edges: three, views: [{}, {}], diagrams: { g: { nodes: three, edges: three, layers: three, views: three } } }))).part).toBe(3 + 3 + 1 + 2 + 1 + 12)
    // A whole drawing is an object, as the writer lays it: a drawing as a text cannot be counted and is not read.
    expect(workOf(startTurned((drawing) => JSON.stringify(drawing)))).toEqual({ event: 0, drawing: 0, place: 0, part: 0, said: 'The drawing of this recording at 0:00 is one that Superglass cannot open.' })
  })

  it('refuses a text whose whole drawings hold more parts than the bound, before the drawing that would pass it is read', () => {
    const tableOf = (many: number): Raw => Object.fromEntries(Array.from({ length: many }, (_, at) => [`c${at}`, {}]))
    const state = (connectors: number): object => ({ ms: 1, kind: 'state', drawing: { format: markWritten('drawing'), version: 1, edges: tableOf(connectors) }, way: [] })
    expect(TAKE_MOST_PARTS).toBe(200_000)
    // The yard at the start holds 8; four drawings of 40,000 connectors and one of the rest fill the bound.
    const full = [...Array.from({ length: 4 }, () => state(LIMITS.edges)), state(TAKE_MOST_PARTS - 4 * LIMITS.edges - 8)]
    expect(workOf(withEvents(full))).toEqual({ event: 5, drawing: 6, place: 0, part: TAKE_MOST_PARTS, said: 'read' })
    expect(workOf(withEvents([...full, state(1)]))).toEqual({ event: 6, drawing: 6, place: 0, part: TAKE_MOST_PARTS, said: 'This recording changes a large drawing more often than Superglass reads.' })
    // The writer holds the same count: what it writes is read. 312 diagrams of one layer and the layer of the main one: 625 parts a drawing, 320 times.
    const many = parseDocument({ format: markWritten('drawing'), version: 1, diagrams: Object.fromEntries(Array.from({ length: 312 }, (_, at) => [`g${at}`, {}])) }).doc
    const renamed = (states: number): Take => ({ ...stillTake(many), states: Array.from({ length: states }, (_, at) => ({ ms: at, is: { ...many, name: `Yard ${at}` } })) })
    expect(workOf(written(renamed(319)))).toEqual({ event: 319, drawing: 320, place: 0, part: TAKE_MOST_PARTS, said: 'read' })
    expect(writeTake(renamed(320), { made: MADE })).toEqual({ ok: false, why: 'This recording changes a large drawing more often than Superglass keeps.' })
  })

  it('is not fooled by keys that every object has: nothing reaches a prototype, and none is in the take', () => {
    const pollution = `{"polluted":"yes","names":false,"theme":"light"}`
    const take = richTake()
    const text = written(take)
      .replace('{"format"', `{"${PROTO}":${pollution},"constructor":{"prototype":${pollution}},"format"`)
      .replace('"head":{', `"head":{"${PROTO}":${pollution},`)
      .replace('"start":{', `"start":{"${PROTO}":${pollution},`)
      .replace('"rest":{', `"rest":{"${PROTO}":${pollution},`)
      .replace('{"ms":100,', `{"${PROTO}":${pollution},"ms":100,`)
    expect(text.split(PROTO).length - 1).toBe(5)
    const read = taken(text)
    const fresh: Raw = {}
    expect([fresh.polluted, fresh.names, fresh.theme, Object.keys(Object.prototype)]).toEqual([undefined, undefined, undefined, []])
    expect(filmOf(read)).toEqual(filmOf(take))
    expect(JSON.stringify(read)).not.toMatch(/polluted/)
    // A head that says a theme and names only under such a key says none.
    expect(taken(written(stillTake()).replace('"head":{', `"head":{"${PROTO}":${pollution},`)).head).toBeUndefined()
  })

  it('answers in a sentence where something inside it throws: no throw reaches the caller', () => {
    const answer = readTake(written(richTake()), () => {
      throw new Error('a counter that throws')
    })
    expect(answer).toEqual({ ok: false, why: 'This recording could not be read.' })
  })
})
