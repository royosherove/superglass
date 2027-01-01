import { describe, expect, it, vi } from 'vitest'
import { freshSession } from '../../store/uiStore'
import type { Box } from '../factory/plateLayout'
import { namesStillArriving, sayNamesArriving } from './index'
import {
  atRest,
  awaitsSize,
  boxesMeet,
  cameraTaken,
  captureIsClip,
  forcedNames,
  layOutNames,
  lingers,
  looksForTabs,
  namesArriving,
  NAME_AIR_MOVING,
  NAME_CLEAR,
  NAME_FADE,
  NAME_GONE,
  NAME_LINGER,
  NAME_ON_NAME,
  NAME_ON_SIGN,
  NAME_ORDER,
  NAME_REFRESH,
  NAME_REST,
  NAME_SIZE_WAITS,
  NAME_STEP_MOST,
  NAME_TIE_INTO,
  NAME_TIE_LENGTH,
  nameDrawOrder,
  nameFades,
  nameOrder,
  namesAlone,
  namesInHand,
  nameStageKey,
  nameTie,
  NO_STAGE,
  restsAsOpened,
  sizeWaited,
  stageRemembered,
  stepClock,
  stepName,
} from './nameRules'
import type { NameAsk, NameClock, NamePut, NameRank, NameShown, NameStage } from './nameRules'
import drawing from './ShapeNames.tsx?raw'
import { walledIn } from './testkit'

const box = (x: number, y: number, width = 48, height = 19): Box => ({ x, y, width, height })
const put = (place: NamePut['place'], x = 100, y = 100, more: Partial<NamePut> = {}): NamePut => ({ id: 'a', place, box: box(x, y), hand: false, near: true, line: null, forced: false, ...more })
const plain = (id: string, more: Partial<NameRank> = {}): NameRank => ({ id, pointed: false, selected: false, lit: false, sign: null, ends: false, zone: false, degree: 1, area: 100, index: 0, ...more })
const ids = (shapes: readonly NameRank[], beats: string | null = null): string[] => nameOrder(shapes, beats).map((shape) => shape.id)

describe('the shapes that wear a sign and the shapes a shown tie runs through', () => {
  it('names them before every other shape, after the names in hand', () => {
    const shapes = [
      plain('end', { ends: true }),
      plain('busy', { degree: 9 }),
      plain('zone', { zone: true, degree: 0, area: 90000 }),
      plain('tied', { tied: true }),
      plain('waits', { sign: { holds: false, count: 4 }, tied: true }),
      plain('holds', { sign: { holds: true, count: 2 } }),
      plain('pointed', { pointed: true }),
    ]
    expect(ids(shapes)).toEqual(['pointed', 'holds', 'waits', 'tied', 'end', 'busy', 'zone'])
  })

  it('names them before the selected and the lit that are past six, which are not in hand', () => {
    const seven = Array.from({ length: 7 }, (_, index) => plain(`s${index}`, { selected: true }))
    const lit = Array.from({ length: 7 }, (_, index) => plain(`l${index}`, { lit: true }))
    const shapes = [...lit, ...seven, plain('tied', { tied: true }), plain('waits', { sign: { holds: false, count: 1 } })]
    expect([...namesInHand(shapes)].sort()).toEqual(['tied', 'waits'])
    expect(ids(shapes).slice(0, 3)).toEqual(['waits', 'tied', 's0'])
    // The selected still come before the lit, and both before the rest.
    expect(ids([plain('rest', { ends: true }), ...lit, ...seven]).slice(0, 8)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6', 'l0'])
  })

  it('has them in hand while six or fewer wear a sign or are tied, and always named; past six only the one that beats', () => {
    const six = [...Array.from({ length: 4 }, (_, index) => plain(`w${index}`, { sign: { holds: false, count: 9 - index } })), plain('tied-a', { tied: true }), plain('tied-b', { tied: true })]
    expect(namesInHand([...six, plain('rest')]).size).toBe(6)
    const seven = [...six, plain('holds', { sign: { holds: true, count: 1 } })]
    expect([...namesInHand([...seven, plain('rest')], 'holds')]).toEqual(['holds'])
    // Not in hand, they still come before every other shape: the one that beats, the waits by their count, the ties' other ends.
    expect(ids([plain('end', { ends: true }), ...seven], 'holds')).toEqual(['holds', 'w0', 'w1', 'w2', 'w3', 'tied-a', 'tied-b', 'end'])
  })

  it('keeps the shapes a person has in hand before a sign: the selected, the step, then the one that beats', () => {
    const shapes = [plain('holds', { sign: { holds: true, count: 50 } }), plain('step', { step: true }), plain('selected', { selected: true }), plain('beats', { sign: { holds: true, count: 1 } })]
    expect(ids(shapes, 'beats')).toEqual(['selected', 'step', 'beats', 'holds'])
  })
})

describe('the hairline that ties a name to its shape', () => {
  it('runs from a name over its shape down to it, from a name beside it across to it', () => {
    expect(nameTie({ place: 'over' })).toBe('down')
    expect(nameTie({ place: 'right' })).toBe('left')
    expect(nameTie({ place: 'left' })).toBe('right')
  })

  it('is not drawn for a name under its shape or on its face, nor for a zone’s title', () => {
    for (const place of ['under', 'face', 'corner', 'above', 'north-east', 'south-west'] as const) expect(nameTie({ place })).toBeNull()
  })

  it('is not drawn where the shape is outlined or lit: pointed at, selected, the step’s', () => {
    expect(nameTie({ place: 'over' }, true)).toBeNull()
    expect(nameTie({ place: 'right' }, true)).toBeNull()
  })

  it('is not drawn for a name that stands further out than its place: what it stands clear of lies between the two', () => {
    expect(nameTie({ place: 'over', out: 8 })).toBeNull()
    expect(nameTie({ place: 'left', out: 28 })).toBeNull()
  })

  it('crosses the air a name keeps from its shape and reaches three pixels into the shape', () => {
    expect(NAME_TIE_LENGTH).toBe(NAME_CLEAR + NAME_TIE_INTO)
    expect(NAME_TIE_LENGTH).toBe(6)
  })
})

describe('a name comes and goes softly', () => {
  /** Steps a name through drawings a sixtieth of a second apart until nothing changes; answers every state on the way. */
  const run = (from: NameShown, wanted: NamePut | null, drawings: number, delta = 1 / 60): NameShown[] => {
    const states: NameShown[] = []
    let now = from
    for (let i = 0; i < drawings; i++) {
      now = stepName(now, wanted, delta)
      states.push(now)
    }
    return states
  }

  it('comes in 150 ms: nine drawings at sixty a second, never at once', () => {
    const states = run(NAME_GONE, put('under'), 12)
    expect(states[0].shown).toBeCloseTo(1 / 60 / NAME_FADE, 10)
    expect(states[7].shown).toBeLessThan(1)
    expect(states[8].shown).toBe(1)
    expect(states[11]).toEqual({ put: put('under'), shown: 1 })
    for (let i = 1; i < states.length; i++) expect(states[i].shown).toBeGreaterThanOrEqual(states[i - 1].shown)
  })

  it('goes in 150 ms, and is nowhere then', () => {
    const states = run({ put: put('under'), shown: 1 }, null, 12)
    expect(states[0].shown).toBeCloseTo(1 - 1 / 60 / NAME_FADE, 10)
    expect(states[0].put).toEqual(put('under'))
    expect(states[7].shown).toBeGreaterThan(0)
    expect(states[8]).toBe(NAME_GONE)
    expect(states[11]).toBe(NAME_GONE)
  })

  it('changes place by going there and coming here, never by sliding', () => {
    const under = put('under', 100, 130)
    const over = put('over', 100, 70)
    const states = run({ put: under, shown: 1 }, over, 20)
    // While it goes it stands where it stood; no state has it between the two places.
    for (const state of states) expect([under.box, over.box]).toContainEqual(state.put?.box)
    const turn = states.findIndex((state) => state.put?.place === 'over')
    expect(turn).toBe(8)
    expect(states[turn - 1].put?.place).toBe('under')
    // The drawing in which it has gone from one place is the first of its coming at the other.
    expect(states[turn].shown).toBeCloseTo(1 / 60 / NAME_FADE, 10)
    expect(states[19]).toEqual({ put: over, shown: 1 })
  })

  it('is in every drawing of a clip of ten frames a second while it changes place: no drawing has nothing of it', () => {
    const under = put('under', 100, 130)
    const over = put('over', 100, 70)
    // Ten frames a second: a fade is three drawings (a drawing counts as a twentieth of a second at the most).
    const states = run({ put: under, shown: 1 }, over, 8, 0.1)
    expect(states.map((state) => state.put?.place)).toEqual(['under', 'under', 'over', 'over', 'over', 'over', 'over', 'over'])
    for (const state of states) expect(state.shown).toBeGreaterThan(0.3)
    expect(states[4]).toEqual({ put: over, shown: 1 })
    // And a name that goes is gone in three drawings, with nothing of it left over for a fourth.
    const going = run({ put: under, shown: 1 }, null, 4, 0.1)
    expect(going[1].shown).toBeGreaterThan(0.3)
    expect(going[2]).toBe(NAME_GONE)
  })

  it('follows its shape while it keeps its place: the box is the drawing’s own', () => {
    const next = stepName({ put: put('under', 100, 130), shown: 1 }, put('under', 140, 150), 1 / 60)
    expect(next).toEqual({ put: put('under', 140, 150), shown: 1 })
  })

  it('is whole in the next drawing when its shape is pointed at, wherever it stood', () => {
    const hand = put('right', 130, 100, { hand: true })
    expect(stepName(NAME_GONE, hand, 1 / 60, { atOnce: true })).toEqual({ put: hand, shown: 1 })
    expect(stepName({ put: put('under'), shown: 0.4 }, hand, 1 / 60, { atOnce: true })).toEqual({ put: hand, shown: 1 })
    // Pointed at with no place to stand it is still nowhere, softly.
    expect(stepName({ put: put('under'), shown: 1 }, null, 1 / 60, { atOnce: true }).shown).toBeLessThan(1)
  })

  it('is asked for whole at once by the drawing, in one place, for the shape pointed at and for one the pointer left less than 0.3 s ago: a press takes the pointing away while the button is down, and the name of a pressed shape stands whole in the drawing of the press', () => {
    expect(drawing.match(/stepName\(/g)).toHaveLength(1)
    expect(drawing).toMatch(/atOnce: state\.pointed === named\.id \|\| pointer\.current\.left\.has\(named\.id\)/)
  })

  it('does not fade at all for a person who asked for reduced motion, nor in a single picture', () => {
    expect(stepName(NAME_GONE, put('under'), 1 / 60, { whole: true })).toEqual({ put: put('under'), shown: 1 })
    expect(stepName({ put: put('under'), shown: 1 }, null, 1 / 60, { whole: true })).toBe(NAME_GONE)
    expect(stepName({ put: put('under'), shown: 1 }, put('over'), 0, { whole: true })).toEqual({ put: put('over'), shown: 1 })
  })

  it('counts a drawing after a pause as a twentieth of a second at the most: a fade is seen, not skipped', () => {
    const first = stepName(NAME_GONE, put('under'), 0.22)
    expect(first.shown).toBeCloseTo(NAME_STEP_MOST / NAME_FADE, 10)
    expect(first.shown).toBeLessThan(1)
    // A drawing that took no time moves nothing.
    expect(stepName({ put: put('under'), shown: 0.5 }, null, 0)).toEqual({ put: put('under'), shown: 0.5 })
  })

  it('asks for one more drawing while a name comes, goes or is on its way to another place', () => {
    expect(nameFades(NAME_GONE, null)).toBe(false)
    expect(nameFades({ put: put('under'), shown: 1 }, put('under', 9, 9))).toBe(false)
    expect(nameFades({ put: put('under'), shown: 0.6 }, put('under'))).toBe(true)
    expect(nameFades({ put: put('under'), shown: 0.2 }, null)).toBe(true)
    expect(nameFades({ put: put('under'), shown: 1 }, put('over'))).toBe(true)
    expect(nameFades(NAME_GONE, put('over'))).toBe(true)
  })
})

describe('the names’ clock', () => {
  it('is stepped by the seconds each drawing is handed, and knows when the camera last moved', () => {
    let clock: NameClock = { now: 0, movedAt: Number.NEGATIVE_INFINITY }
    expect(atRest(clock)).toBe(true)
    clock = stepClock(clock, 0.05, true)
    expect(clock).toEqual({ now: 0.05, movedAt: 0.05 })
    expect(atRest(clock)).toBe(false)
    clock = stepClock(clock, 0.1, false)
    expect(atRest(clock)).toBe(false)
    clock = stepClock(clock, 0.1, false)
    expect(clock.now).toBeCloseTo(0.25, 10)
    expect(atRest(clock)).toBe(true)
    expect(NAME_REST).toBe(0.2)
  })

  it('gives the same rests to two recordings of one record, however long each drawing took to make', () => {
    // The camera glides for ten drawings of a twentieth of a second, stands for five, glides for three, stands.
    const moved = [...Array(10).fill(true), ...Array(5).fill(false), ...Array(3).fill(true), ...Array(6).fill(false)] as boolean[]
    const rests = (): boolean[] => {
      let clock: NameClock = { now: 0, movedAt: Number.NEGATIVE_INFINITY }
      return moved.map((move) => {
        clock = stepClock(clock, 0.05, move)
        return atRest(clock)
      })
    }
    const once = rests()
    expect(rests()).toEqual(once)
    // At rest from the fourth drawing after the camera stopped: 0.2 s of drawings, whatever the page's clock says.
    expect(once.slice(10, 15)).toEqual([false, false, false, true, true])
    expect(once.slice(18)).toEqual([false, false, false, true, true, true])
    // A drawing that took no time (a single picture) moves the clock nowhere.
    expect(stepClock({ now: 3, movedAt: 1 }, 0, false)).toEqual({ now: 3, movedAt: 1 })
  })

  it('takes a capture in which no time has passed for a single picture, and one in which time passes for a clip', () => {
    // A picture, and a clip's drawings before its first frame: no time has passed.
    expect(captureIsClip(false, 0)).toBe(false)
    // The first frame that takes time makes it a clip; a frame drawn again with no time passed keeps it one.
    expect(captureIsClip(false, 0.1)).toBe(true)
    expect(captureIsClip(true, 0)).toBe(true)
    // What the exporter calls a single picture: also where the stage of a large drawing drew by its own clock before it.
    expect(captureIsClip(false, 0.4, true)).toBe(false)
    expect(captureIsClip(true, 0, true)).toBe(false)
    // In a clip the camera's turning counts as moving: ten frames a second, a turn in every frame, is never at rest.
    let clock: NameClock = { now: 0, movedAt: Number.NEGATIVE_INFINITY }
    for (let frame = 0; frame < 6; frame++) {
      clock = stepClock(clock, 0.1, true)
      expect(atRest(clock)).toBe(false)
    }
    // And when the camera stands for 0.2 s of the clip, it is at rest, as on the stage.
    clock = stepClock(stepClock(clock, 0.1, false), 0.1, false)
    expect(atRest(clock)).toBe(true)
  })

  it('looks for the layers’ tabs once in half a second of drawings on the stage, and at once in a drawing whose names keep nothing: one that opens, and a single picture', () => {
    // The stage: not again before half a second of drawings has passed, and at once where the clock began anew.
    expect(looksForTabs(1.4, 1, false)).toBe(false)
    expect(looksForTabs(1.6, 1, false)).toBe(true)
    expect(looksForTabs(0.2, 1, false)).toBe(true)
    // Nothing is kept: the layout sees the tabs as they stand now, so no name is given a place where a tab has come since.
    expect(looksForTabs(1, 1, true)).toBe(true)
    expect(looksForTabs(1.4, 1, true)).toBe(true)
    // The drawing asks the rule with its own clock, for a single picture and while nothing is kept.
    expect(drawing).toMatch(/\n    const single = capture && !seen\.clip\n/)
    expect(drawing).toMatch(/\n    if \(looksForTabs\(now, tabs\.current\.at, single \|\| seen\.fresh \|\| begins\)\) \{\n/)
  })

  it('ends an opening by the clock, or, on a page that waits for its stage, once that page says so and not before', async () => {
    vi.resetModules()
    const fresh = await import('./index')
    expect([fresh.namesOpeningHeld(), fresh.namesOpeningOver(false), fresh.namesOpeningOver(true)]).toEqual([false, false, true])
    fresh.holdNamesOpening()
    expect([fresh.namesOpeningHeld(), fresh.namesOpeningOver(false), fresh.namesOpeningOver(true)]).toEqual([true, false, false])
    fresh.endNamesOpening()
    expect([fresh.namesOpeningHeld(), fresh.namesOpeningOver(false), fresh.namesOpeningOver(true)]).toEqual([false, true, true])
    // The drawing keeps nothing while the opening is held, and what is laid out at rest once it is over is kept.
    expect(drawing).toMatch(/\n    if \(!capture && namesOpeningHeld\(\)\) seen\.fresh = true\n/)
    expect(drawing).toMatch(/\n    if \(resting && !capture && namesOpeningOver\(now >= seen\.freshUntil\)\) seen\.fresh = false\n/)
  })

  it('says that readable names are still on their way while nothing is kept and a name was asked, in every drawing, says so of a stage with no name only while a diagram opens, and takes it back with the names', () => {
    expect(namesArriving(true, 3)).toBe(true)
    // The opening has ended: the layout that the stage keeps is made.
    expect(namesArriving(false, 3)).toBe(false)
    // No name is asked: a drawing with no shape, or with every name large enough, waits for none.
    expect(namesArriving(true, 0)).toBe(false)
    sayNamesArriving(true)
    expect(namesStillArriving()).toBe(true)
    sayNamesArriving(false)
    expect(namesStillArriving()).toBe(false)
    // The drawing says it once its opening is decided, and the names take it back as they are taken down.
    expect(drawing).toMatch(/\n    if \(opens\) seen\.fresh = keptBefore\n    sayNamesArriving\(namesArriving\(seen\.fresh, asks\.length\)\)\n/)
    expect(drawing).toMatch(/\n      sayNamesArriving\(false\)\n      if \(seen\.timer !== null\) window\.clearTimeout\(seen\.timer\)\n/)
    // A stage with no name to lay out has no layout that could say it: an empty drawing after one whose names were opening waits for none.
    expect(drawing).toMatch(/\n    if \(!there\) \{\n(.*\n){4}      sayNamesArriving\(ui\.diagramTransition !== null && named\.size > 0\)\n/)
  })

  it('keeps a shape that was pointed at in hand for 0.3 s after the pointer has left', () => {
    expect(lingers(0)).toBe(true)
    expect(lingers(0.29)).toBe(true)
    expect(lingers(NAME_LINGER)).toBe(false)
    expect(lingers(-1)).toBe(false)
  })
})

describe('what the places of the names are remembered for', () => {
  const on = { doc: 'doc', diagram: null, view: '2d', app: 'factory' }

  it('is one thing while the document, the diagram on the stage, flat or 3D and the interface stay: a name keeps its place', () => {
    expect(nameStageKey({ ...on })).toBe(nameStageKey(on))
    expect(nameStageKey({ ...on, diagram: undefined })).toBe(nameStageKey(on))
  })

  it('is another for another document, another diagram on the stage and the other of flat and 3D: nothing is kept', () => {
    expect(nameStageKey({ ...on, doc: 'other' })).not.toBe(nameStageKey(on))
    expect(nameStageKey({ ...on, diagram: 'inside' })).not.toBe(nameStageKey(on))
    expect(nameStageKey({ ...on, view: '3d' })).not.toBe(nameStageKey(on))
  })

  it('is another in the other interface: Basic shows its names where Basic alone puts them, whatever view of AI factory it is reached from', () => {
    expect(nameStageKey({ ...on, app: 'basic' })).not.toBe(nameStageKey(on))
    // What that is for. In a view of AI factory the shape wore a line, so its name went over it. Kept, the name
    // stays there in Basic, where nothing hangs under the shape; from the order alone it stands under it again.
    const shape = { x: 100, y: 100, width: 24, height: 24 }
    const stage: NameStage = { frame: { width: 932, height: 614 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }] }
    const inBasic: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape }
    const moved = layOutNames([{ ...inBasic, line: { width: 60, height: 14 } }], stage).names.get('a')?.place
    expect(moved).toBe('over')
    expect(layOutNames([{ ...inBasic, was: moved }], stage).names.get('a')?.place).toBe('over')
    expect(layOutNames([{ ...inBasic, was: null }], stage).names.get('a')?.place).toBe('under')
  })

  it('is what the drawing keeps the places by, the interface among it', () => {
    // The drawing needs a graphics context to run, so its text is read: with the key made as before, from the
    // document, the diagram and flat or 3D alone, Basic kept the places of the view it was reached from, and no
    // test of the rule saw it.
    const asked = /nameStageKey\(\{([^}]*)\}\)/.exec(drawing)?.[1]
    expect(asked).toMatch(/\bdoc: doc\.id\b/)
    expect(asked).toMatch(/\bdiagram: doc\.openDiagramId\b/)
    expect(asked).toMatch(/\bview: ui\.viewMode\b/)
    expect(asked).toMatch(/\bapp: ui\.appMode\b/)
    // One key, held against the last drawing's in one place; and a change of interface asks for a drawing.
    expect(drawing.match(/seen\.key !== key/g)).toHaveLength(1)
    expect(drawing).toMatch(/useEffect\(\(\) => \{\s*invalidate\(\)\s*\}, \[[^\]]*\bappMode\b[^\]]*\]\)/)
    // Where the stage changed with a shape in hand, the places with nothing in hand are what the names go back to.
    expect(drawing).toMatch(/namesAlone\(ranks, /)
  })

  it('is forgotten once a drawing with no name to lay out has shown another stage: the drawing that comes back opens, though it is the one the names remembered', () => {
    const remembered = nameStageKey(on)
    // A camera so near that no name is small: the same stage, and its names keep their places when they are small again.
    expect(stageRemembered(remembered, remembered)).toBe(remembered)
    // An empty drawing between the close of a drawing and its opening again: no stage is remembered, and none has that key.
    const afterAnother = stageRemembered(remembered, nameStageKey({ ...on, doc: 'empty' }))
    expect(afterAnother).toBe(NO_STAGE)
    expect(afterAnother).not.toBe(remembered)
    expect(stageRemembered(NO_STAGE, remembered)).toBe(NO_STAGE)
  })

  it('is held against the stage by the drawing where it has no name to lay out, and the names begin with none', () => {
    expect(drawing).toMatch(/if \(!there\) \{\s*(?:\/\/[^\n]*\n\s*)*motion\.current\.key = stageRemembered\(motion\.current\.key, stageOn\(doc, ui\)\)/)
    expect(drawing).toMatch(/\bkey: NO_STAGE,/)
  })
})

describe('a camera that has come to rest where the app itself put it shows the names of an opening', () => {
  it('is a rest after a move while the framing is the automatic one; a camera the person has placed keeps its names, and so does one that has not moved or moves still', () => {
    expect(restsAsOpened(true, true, true)).toBe(true)
    expect(restsAsOpened(true, true, false)).toBe(false)
    expect(restsAsOpened(true, false, true)).toBe(false)
    expect(restsAsOpened(false, true, true)).toBe(false)
  })

  it('gives a name the place it has when the drawing opens at that view: over its shape for a bar that passed on the way, kept it stays there; from the order alone it stands under it', () => {
    const shape = { x: 100, y: 100, width: 24, height: 24 }
    const stage: NameStage = { frame: { width: 932, height: 414 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }] }
    const name: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape }
    // The bar at the stage's foot as the page had it while the camera still drew the taller stage: on the place under the shape.
    const passing: NameStage = { ...stage, before: [box(60, 120, 154, 34)] }
    const pushed = layOutNames([{ ...name, was: 'under' }], passing).names.get('a')?.place
    expect(pushed).toBe('over')
    expect(layOutNames([{ ...name, was: pushed }], stage).names.get('a')?.place).toBe('over')
    expect(layOutNames([{ ...name, was: null }], stage).names.get('a')?.place).toBe('under')
  })

  it('is asked by the drawing in one place, of the rig’s own word for the automatic framing, and never in a capture', () => {
    expect(drawing.match(/restsAsOpened\(/g)).toHaveLength(1)
    expect(drawing).toMatch(/if \(!capture && restsAsOpened\(resting, seen\.moving, framingIsAutomatic\(\)\)\) \{\s*seen\.fresh = true/)
  })
})

describe('a stage that still waits for its size is a view on its way, for thirty drawings in a row at the most', () => {
  it('lets a name give way to a bar that only passes: laid out at rest it takes the place over its shape for it, on the way it goes and takes no other place', () => {
    const shape = { x: 100, y: 100, width: 24, height: 24 }
    const name: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape, was: 'under' }
    // The bar at the stage's foot as the page has it while the camera still draws the taller stage: on the place under the shape.
    const passing: NameStage = { frame: { width: 932, height: 614 }, before: [box(60, 120, 154, 34)], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }] }
    expect(layOutNames([name], passing).names.get('a')?.place).toBe('over')
    expect(layOutNames([name], passing, { moving: true }).names.has('a')).toBe(false)
  })

  it('counts the drawings in a row that found the stage between two sizes, none once the size has come, and waits for thirty of them', () => {
    expect(sizeWaited(0, true)).toBe(1)
    expect(sizeWaited(7, true)).toBe(8)
    expect(sizeWaited(7, false)).toBe(0)
    expect(awaitsSize(0)).toBe(false)
    expect(awaitsSize(1)).toBe(true)
    expect(NAME_SIZE_WAITS).toBe(30)
    expect(awaitsSize(NAME_SIZE_WAITS)).toBe(true)
    expect(awaitsSize(NAME_SIZE_WAITS + 1)).toBe(false)
  })

  it('comes to rest where the size never arrives: past the bound the camera counts as moving no more, the names’ clock rests 0.2 s later and stays at rest', () => {
    let waits = 0
    let clock: NameClock = { now: 0, movedAt: Number.NEGATIVE_INFINITY }
    const rests: boolean[] = []
    for (let drawing = 0; drawing < NAME_SIZE_WAITS * 3; drawing++) {
      waits = sizeWaited(waits, true)
      clock = stepClock(clock, 0.05, awaitsSize(waits))
      rests.push(atRest(clock))
    }
    expect(rests.slice(0, NAME_SIZE_WAITS)).not.toContain(true)
    expect(rests.slice(NAME_SIZE_WAITS + NAME_REST / 0.05)).not.toContain(false)
    expect(waits).toBe(NAME_SIZE_WAITS + 1)
  })

  it('is asked by the drawing in one place, of the rig’s own word, before the names’ clock is stepped, and never in a capture', () => {
    expect(drawing.match(/stageBetweenSizes\(\)/g)).toHaveLength(1)
    expect(drawing).toMatch(/seen\.sizeWaits = sizeWaited\(seen\.sizeWaits, !capture && stageBetweenSizes\(\)\)\s*if \(awaitsSize\(seen\.sizeWaits\)\) moved = true[\s\S]*?seen\.clock = stepClock\(seen\.clock, seen\.delta, moved && !single\)/)
  })
})

describe('the opening ends at the person’s first own move of the camera', () => {
  it('is a move the rig has counted since the drawing came onto the stage, or the camera in the person’s hand; nothing else ends it before its time', () => {
    expect(cameraTaken(4, 4, false)).toBe(false)
    expect(cameraTaken(4, 5, false)).toBe(true)
    expect(cameraTaken(4, 4, true)).toBe(true)
  })

  it('lets a name keep the side it shows at a move made in a drawing’s first seconds, as at every later one: laid out from the order alone it goes back under its shape', () => {
    const shape = { x: 100, y: 100, width: 24, height: 24 }
    const stage: NameStage = { frame: { width: 932, height: 614 }, before: [], signs: [], tabs: [], lines: [], shapes: [{ id: 'a', box: shape }] }
    const name: NameAsk = { id: 'a', width: 48, height: 19, lies: 'under', shape }
    expect(layOutNames([{ ...name, was: null }], stage).names.get('a')?.place).toBe('under')
    expect(layOutNames([{ ...name, was: 'over' }], stage, { moving: true }).names.get('a')?.place).toBe('over')
    expect(layOutNames([{ ...name, was: 'over' }], stage).names.get('a')?.place).toBe('over')
  })

  it('is asked by the drawing of the rig’s count as the drawing came, before it is asked whether the names rest as opened, and never in a capture', () => {
    expect(drawing).toMatch(/seen\.fresh = true\s*seen\.freshUntil = now \+ OPENING\s*seen\.turns = wheelTurnsMade\(\)/)
    expect(drawing.match(/cameraTaken\(/g)).toHaveLength(1)
    expect(drawing).toMatch(/if \(seen\.fresh && !capture && cameraTaken\(seen\.turns, wheelTurnsMade\(\), ui\.gesture === 'pan' \|\| ui\.gesture === 'orbit'\)\) seen\.fresh = false\s*(?:\/\/[^\n]*\n\s*)*if \(!capture && restsAsOpened\(/)
  })
})

describe('which of two names is drawn over the other where their rims meet', () => {
  it('is the document’s: the later shape’s name over the earlier one’s, whichever plate was made first', () => {
    expect(nameDrawOrder(0)).toBe(NAME_ORDER)
    expect(nameDrawOrder(7)).toBeGreaterThan(nameDrawOrder(6))
    expect(nameDrawOrder(480)).toBeGreaterThan(nameDrawOrder(479))
  })

  it('stays among the names: under the next whole order, however long the document', () => {
    for (const index of [1, 60, 5000, 99999, 2_000_000]) {
      expect(nameDrawOrder(index)).toBeGreaterThan(NAME_ORDER)
      expect(nameDrawOrder(index)).toBeLessThan(NAME_ORDER + 0.5)
    }
    expect(nameDrawOrder(-1)).toBe(NAME_ORDER)
  })
})

describe('where the names go back to when the stage changed with a shape in hand', () => {
  const FRAME = { width: 932, height: 614 }
  const shape = (x: number): Box => ({ x, y: 100, width: 24, height: 24 })
  const asked = (id: string, x: number, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape: shape(x), ...more })
  const stage = (asks: readonly NameAsk[], before: readonly Box[] = []): NameStage => ({ frame: FRAME, before, signs: [], tabs: [], lines: [], shapes: asks.map((entry) => ({ id: entry.id, box: entry.shape })) })
  const places = (asks: readonly NameAsk[], on: NameStage, goHome = false): Record<string, string | undefined> => {
    const layout = layOutNames(asks, on, { goHome })
    return Object.fromEntries(asks.map((entry) => [entry.id, layout.names.get(entry.id)?.place]))
  }
  /** Two shapes far apart; `b` is selected, and the bar that follows the selection lies where the name of `a` stands. */
  const a = asked('a', 100)
  const b = asked('b', 300)
  const bar: Box = { x: 80, y: 124, width: 160, height: 30 }

  it('without a place of its own, a name that the selection’s bar pushed aside stays there when the selection is dropped', () => {
    // The interface was changed with `b` selected: nothing is kept, and the names come from the order alone
    // among what the selection brings. No rest with nothing in hand has said where they go back to.
    const held = places([{ ...b, hand: true }, a], stage([a, b], [bar]))
    expect(held).toEqual({ b: 'under', a: 'over' })
    // Escape: the bar is gone, and the name keeps the place it has while that is free.
    expect(places([{ ...a, was: 'over' }, { ...b, was: 'under' }], stage([a, b]))).toEqual({ a: 'over', b: 'under' })
  })

  it('with the places of a layout with nothing in hand as its own, it goes back as on a page that opens there', () => {
    const ranks = [
      { ...plain('a', { index: 0 }), ask: a },
      { ...plain('b', { index: 1, selected: true }), ask: b },
    ]
    // The names alone: no shape in hand, on the stage without the bar that follows the selection.
    const home = namesAlone(ranks, stage([a, b]))
    expect(Object.fromEntries(home)).toEqual({ a: 'under', b: 'under' })
    // With the shape in hand the bar pushes the name aside, as it does on a page that opens there.
    const held = places([{ ...b, hand: true, home: home.get('b') }, { ...a, home: home.get('a') }], stage([a, b], [bar]), true)
    expect(held).toEqual({ b: 'under', a: 'over' })
    // The hand let go: the name goes back where it stands with nothing in hand.
    expect(places([{ ...a, was: 'over', home: home.get('a') }, { ...b, was: 'under', home: home.get('b') }], stage([a, b]), true)).toEqual({ a: 'under', b: 'under' })
    // Only while the camera stands as it stood for those places: after a camera move they are another view's.
    expect(places([{ ...a, was: 'over', home: home.get('a') }, { ...b, was: 'under', home: home.get('b') }], stage([a, b]), false)).toEqual({ a: 'over', b: 'under' })
  })

  it('lays the names out as if nothing were pointed at or selected, from the order alone', () => {
    // Two neighbours whose names cannot both stand under: the first in the order has the place.
    const near = [asked('a', 100), asked('b', 130)]
    const rank = (more: Array<Partial<NameRank>>) => near.map((ask, index) => ({ ...plain(ask.id, { index, ...more[index] }), ask }))
    const alone = { a: 'under', b: 'over' }
    expect(Object.fromEntries(namesAlone(rank([{}, {}]), stage(near)))).toEqual(alone)
    // In hand, `b` comes first and takes the place under: the layout with the hand is another.
    expect(places([{ ...near[1], hand: true }, near[0]], stage(near))).toEqual({ b: 'under', a: 'over' })
    expect(Object.fromEntries(namesAlone(rank([{}, { selected: true }]), stage(near)))).toEqual(alone)
    expect(Object.fromEntries(namesAlone(rank([{}, { pointed: true }]), stage(near)))).toEqual(alone)
    // Nor does what the asks have kept count: the place a name has, the one it went back to, what a line took it from.
    const kept = [
      { ...plain('a', { index: 0 }), ask: { ...near[0], was: 'over' as const, home: 'left' as const, barred: [{ place: 'under' as const, out: 0 }], left: true } },
      { ...plain('b', { index: 1, selected: true }), ask: { ...near[1], hand: true, was: 'under' as const } },
    ]
    expect(Object.fromEntries(namesAlone(kept, stage(near)))).toEqual(alone)
  })

  it('keeps in hand what is in hand without a person: the shapes of the step, the shape whose sign beats', () => {
    const near = [asked('a', 100), asked('b', 130)]
    const ranks = [
      { ...plain('a', { index: 0, pointed: true }), ask: near[0] },
      { ...plain('b', { index: 1, step: true }), ask: near[1] },
    ]
    expect(Object.fromEntries(namesAlone(ranks, stage(near)))).toEqual({ b: 'under', a: 'over' })
  })

  it('is the stage’s own two layouts of one drawing: with the stack, the name of a shape that wears a line comes before the rest', () => {
    // Two shapes one over the other. The lower one wears a line, so near the foot of the frame that its name has
    // no room under it with the line hung under the name. The stage lays that name out in its first layout, over
    // its shape, and the upper shape's name, first in the order, then goes over too. Laid out in one go by the
    // order, the upper name stood under and the lower one beside its shape: places the stage itself never gives,
    // and a page of Build whose shape was pointed at as it opened kept eight names elsewhere than a page left alone.
    const upper: Box = { x: 100, y: 504, width: 24, height: 24 }
    const lower: Box = { x: 100, y: 560, width: 24, height: 24 }
    const p: NameAsk = { id: 'p', width: 48, height: 19, lies: 'under', shape: upper }
    const m: NameAsk = { id: 'm', width: 48, height: 19, lies: 'under', shape: lower, line: { width: 60, height: 14 } }
    const on: NameStage = {
      frame: FRAME,
      before: [],
      signs: [],
      tabs: [],
      lines: [{ id: 'm', box: { x: 82, y: 590, width: 60, height: 14 } }],
      shapes: [
        { id: 'p', box: upper },
        { id: 'm', box: lower },
      ],
    }
    const ranks = [
      { ...plain('p', { index: 0, pointed: true }), ask: p },
      { ...plain('m', { index: 1 }), ask: m },
    ]
    for (const stack of [true, false]) {
      // The page left alone, as the drawing lays it out: the first layout, then the second from it.
      const asks = [p, m].map((ask): NameAsk => ({ ...ask, hand: false, was: null }))
      const first = layOutNames(asks, on, { phase: 'first', stack })
      const second = layOutNames(asks, on, { phase: 'second', from: first, stack })
      expect(Object.fromEntries(namesAlone(ranks, on, { stack }))).toEqual(Object.fromEntries([...second.names.values()].map((entry) => [entry.id, entry.place])))
    }
    expect(Object.fromEntries(namesAlone(ranks, on, { stack: true }))).toEqual({ p: 'over', m: 'over' })
    expect(Object.fromEntries(namesAlone(ranks, on, { stack: false }))).toEqual({ p: 'under', m: 'right' })
  })

  it('leaves out the line that came up with the hand: in Build a shape wears its line only while it is pointed at or selected', () => {
    // `b` is pointed at and wears a line for that alone. A name whose shape wears a line does not stand under it
    // (no stack is asked here), so with the line counted its name goes over. A page left alone has no such line:
    // the name stands under its shape, where the line hung.
    const lined = asked('b', 300, { line: { width: 60, height: 14 } })
    const ranks = [
      { ...plain('a', { index: 0 }), ask: a },
      { ...plain('b', { index: 1, pointed: true }), ask: lined },
    ]
    const on: NameStage = { ...stage([a, lined]), lines: [{ id: 'b', box: { x: 282, y: 130, width: 60, height: 14 } }] }
    expect(namesAlone(ranks, on).get('b')).toBe('over')
    expect(namesAlone(ranks, on, { lent: new Set(['b']) }).get('b')).toBe('under')
    // A line that is the shape's own stays: only what the hand brought is left out.
    expect(namesAlone(ranks, on, { lent: new Set(['a']) }).get('b')).toBe('over')
  })

  it('lays the rest out against the lines as they were last drawn, as the stage does: a line that has given way holds no place', () => {
    const c = asked('c', 240)
    const lined = asked('b', 300, { line: { width: 80, height: 14 } })
    const ranks = [
      { ...plain('c', { index: 0 }), ask: c },
      { ...plain('b', { index: 1, pointed: true }), ask: lined },
    ]
    // By its own sums the line of `b` hangs where the name of `c` would stand under its shape.
    const on: NameStage = { ...stage([c, lined]), lines: [{ id: 'b', box: { x: 272, y: 130, width: 80, height: 14 } }] }
    expect(Object.fromEntries(namesAlone(ranks, on))).toEqual({ c: 'over', b: 'over' })
    // It is not drawn (it gave way to a plate or a name in hand), or it is drawn elsewhere: the name stands under
    // its shape, as it does on the stage, whose second layout knows the lines as drawn. Where every shape wears a
    // line (Observe) the sums alone left three names elsewhere than a page left alone.
    expect(Object.fromEntries(namesAlone(ranks, on, { drawn: [] }))).toEqual({ c: 'under', b: 'over' })
    expect(Object.fromEntries(namesAlone(ranks, on, { drawn: [{ id: null, box: { x: 272, y: 170, width: 80, height: 14 } }] }))).toEqual({ c: 'under', b: 'over' })
    // Drawn where its sums put it, it holds the place; a line the hand brought up holds none, drawn or not.
    expect(Object.fromEntries(namesAlone(ranks, on, { drawn: on.lines }))).toEqual({ c: 'over', b: 'over' })
    expect(Object.fromEntries(namesAlone(ranks, on, { drawn: on.lines, lent: new Set(['b']) }))).toEqual({ c: 'under', b: 'under' })
  })

  it('counts no line as last drawn while a hand has brought one up: a line the pointer passed leaves its neighbour’s name under its shape', () => {
    // One drawing of a diagram that has just opened, as the stage measured it: one shape is selected, and the
    // pointer, on its way off the drawing, was on a second shape for the drawing before. That shape wore its line
    // for that drawing alone, hung under its name, across the place under a third shape.
    const named = (id: string, width: number, shape: Box, more: Partial<NameAsk> = {}): NameAsk => ({ id, width, height: 16, lies: 'under', shape, ...more })
    const selected = named('selected', 36, box(584.5, 215.2, 53.7, 30.3), { line: { width: 28, height: 18 } })
    const passed = named('passed', 34, box(283.7, 101.5, 34.3, 19.1))
    const neighbour = named('neighbour', 41, box(308.7, 125.4, 40.8, 21.1))
    const ranks = [
      { ...plain('selected', { index: 0, selected: true }), ask: selected },
      { ...plain('passed', { index: 1 }), ask: passed },
      { ...plain('neighbour', { index: 2 }), ask: neighbour },
    ]
    const on: NameStage = { ...stage([selected, passed, neighbour]), lines: [{ id: 'selected', box: box(585, 252, 28, 18) }] }
    // The lines as last drawn: each hangs under its shape's name, where its box no longer says whose it is.
    const drawn = [
      { id: null, box: box(241, 161, 94, 18) },
      { id: null, box: box(585, 286, 28, 18) },
    ]
    // The pointer has left the shape it passed: its line of the drawing before is no line of the stage.
    expect(namesAlone(ranks, on, { stack: true, drawn, lent: new Set(['selected', 'passed']) }).get('neighbour')).toBe('under')
    // Nor is the line of the shape that is still selected, wherever it was drawn.
    expect(namesAlone(ranks, on, { stack: true, drawn: [drawn[0]], lent: new Set(['selected']) }).get('neighbour')).toBe('under')
    // With no line of a hand among them the lines as drawn count as they did: a name keeps off one.
    expect(namesAlone(ranks, on, { stack: true, drawn }).get('neighbour')).toBe('over')
  })

  it('is what the drawing does, each step of it read from its text', () => {
    // The drawing needs a graphics context to run, so its text is read, one expectation for each step that a
    // fault came back without: taken out one by one, each of these lines left every other test green.
    // Where the key changes nothing is kept: neither the places, nor where the names went back to. One block says
    // so, for every way the stage opens anew.
    const changed = /\n    const opensAnew = \(\): void => \{\n([\s\S]*?)\n    \}\n/.exec(drawing)?.[1]
    expect(drawing).toMatch(/\n    if \(seen\.key !== key[^\n]*\{\n      seen\.key = key\n      opensAnew\(\)\n    \}\n/)
    expect(changed).toMatch(/\n? *seen\.fresh = true\n/)
    expect(changed).toMatch(/ seen\.freshUntil = now \+ OPENING\n/)
    expect(changed).toMatch(/ seen\.home\.fill\(0\)\n/)
    expect(changed).toMatch(/ seen\.atHome = false\n/)
    expect(changed).toMatch(/ for \(const named of namedRef\.current\.values\(\)\) named\.home = null\n/)
    // While nothing is kept the bars are read as they stand in that drawing.
    expect(drawing).toMatch(/before\.push\(\.\.\.stageBars\(seen\.fresh\)\)/)
    expect(drawing.match(/stageBars\(/g)).toHaveLength(1)
    // With a shape or a connector in a person's hand while nothing is kept: the layout with nothing in hand, on
    // the stage without the bar that follows the selection and without the lines the hand brought up; its
    // places and the camera are what the names go back to, and the drawing notes that they were worked out.
    const alone = /\n    if \(seen\.fresh && !capture && held\) \{\n([\s\S]*?)\n    \}\n/.exec(drawing)?.[1]
    expect(alone).toMatch(/namesAlone\(ranks, bar \? \{ \.\.\.stage, before: before\.filter\(\(box\) => !isBar\(box, bar\)\) \} : stage, \{ beats, stack, lent, drawn \}\)/)
    // Against the lines as they were last drawn; with a choice of "Shapes show" on none of those is the names' business.
    expect(alone).toMatch(/ const drawn = choiceOn \? undefined : textBoxesOf\('badges'\)\.map\(\(box\) => \(\{ id: whoseLine\(box, lines\), box \}\)\)\n/)
    expect(alone).toMatch(/ for \(const named of namedRef\.current\.values\(\)\) named\.home = alone\.get\(named\.id\) \?\? null\n/)
    expect(alone).toMatch(/ for \(const ask of asks\) ask\.home = alone\.get\(ask\.id\) \?\? null\n/)
    expect(alone).toMatch(/ seen\.home\.set\(seen\.camera\)\n/)
    expect(alone).toMatch(/ seen\.atHome = true\n/)
    expect(alone).toMatch(/ seen\.guessed = true$/)
    // The lines the hand brought up are those of the shapes it holds, where the line is not the shape's own.
    expect(drawing).toMatch(/\n      if \(look\.badge && look\.badge\.set !== true && ui\.lens\[ui\.factoryView\] === 'none' && !capture && \(ui\.hoveredNodeId === id \|\| ui\.selection\.nodeIds\.includes\(id\)\)\) lent\.add\(id\)\n/)
    // And those of the shapes it held in the drawing before: the book still holds that drawing's lines.
    expect(drawing).toMatch(/\n    const lentBefore = state\.lent\n    state\.lent = new Set\(lent\)\n    for \(const id of lentBefore\) lent\.add\(id\)\n/)
    // Once that hand is let go, with the camera where it stood, nothing is kept once more: the names come from
    // the order alone, as on a page left alone. The key's own block does it, so nothing is forgotten twice.
    expect(drawing).toMatch(/\n    if \(seen\.key !== key \|\| \(letGo && atHome\)\) \{\n/)
    expect(drawing).toMatch(/\n    const letGo = seen\.guessed && !capture && !held\n    if \(letGo\) seen\.guessed = false\n/)
    expect(drawing).toMatch(/\n    const held = ui\.hoveredNodeId !== null \|\| pointer\.current\.last !== null \|\| ui\.selection\.nodeIds\.length > 0 \|\| ui\.selection\.edgeIds\.length > 0 \|\| \[\.\.\.pointer\.current\.left\.values\(\)\]\.some\(\(at\) => lingers\(now - at\)\)\n/)
    // A rest with a connector selected is no rest with nothing in hand: its bar has pushed names aside.
    expect(drawing).toMatch(/\n    state\.settled = resting && \(!capture \|\| recording\) && !toolbar && !picked && inHand\.size === 0\n/)
    expect(drawing).toMatch(/\n    const picked = selected\.nodeIds\.length > 0 \|\| selected\.edgeIds\.length > 0\n/)
    // Nor is one with that bar still among the boxes that the names keep off, as it is for a moment after the selection has gone.
    expect(drawing).toMatch(/\n    const toolbar = \(state\.toolbar = bar && before\.includes\(bar\) \? bar : null\)\n/)
    // Which of two names lies over the other is the document's.
    expect(drawing).toMatch(/\n      plate\.mesh\.renderOrder = nameDrawOrder\(entry\.index\)\n/)
  })
})

describe('the drawing asks the rule of rest (`nameBars.ts`) of every name, each step read from its text', () => {
  // `rest.test.ts` holds the rule; these hold that the stage asks it, and with what. Each line taken out or
  // handed something else left every other test green and the ring back on the stage.
  it('hands the layout every place a name does not try, stepped as the drawing begins with its ground, its clock, whether a run plays and where the name stands', () => {
    expect(drawing).toMatch(/\n    stood\.drawings = drawingBegins\(stood\.drawings, seen\.moving \|\| seen\.fresh \? '' : nameGround\(asks, stage\), now, playbackIsAnimating\(\)\)\n/)
    expect(drawing).toMatch(/\n      named\.bars = barsBefore\(named\.bars, stood\.drawings, ask, spotOf\(named\)\)\n      ask\.barred = barredPlaces\(named\.bars\)\n/)
    expect(drawing).toMatch(/\nconst spotOf = \(named: Named\): NameSpot \| null => \(named\.place !== null \? \{ place: named\.place, out: named\.out \} : null\)\n/)
    expect(drawing.match(/ask\.barred = /g)).toHaveLength(1)
  })

  it('notes what a laid out drawing keeps from each name: with the place the name had, before that is written over', () => {
    expect(drawing).toMatch(/\n    const stood = \(standing\.current\.drawings = drawingLaidOut\(standing\.current\.drawings, layout\.names\.values\(\), lines\.length\)\)\n/)
    expect(drawing).toMatch(/\n    for \(const named of namedRef\.current\.values\(\)\) named\.bars = barsAsLinesStand\(named\.bars, stood\)\n/)
    expect(drawing).toMatch(/\n      named\.bars = barsAfter\(named\.bars, stood, ask, spotOf\(named\), layout\.names\.get\(ask\.id\) \?\? null, layout\.taken\?\.get\(ask\.id\) \?\? null\)\n/)
    expect(drawing.indexOf('named.bars = barsAfter(')).toBeGreaterThan(0)
    expect(drawing.indexOf('named.bars = barsAfter(')).toBeLessThan(drawing.indexOf('named.place = put ? put.place : null'))
  })

  it('hands the layout how far the ring round a lit shape reaches, by as much as the shape is lit, and nothing for a shape that is not', () => {
    expect(drawing).toMatch(/\n        clear: look\.lit \? litNameClear\(width\) \* look\.lit : undefined,\n/)
    expect(drawing.match(/litNameClear\(/g)).toHaveLength(1)
    // The width is the stage’s own, the one the ring is drawn by.
    expect(drawing).toMatch(/\n    const \{ width, height \} = stageFrame\n/)
  })

  it('asks for the one drawing in which a name tries its places again, and for none in a capture', () => {
    expect(drawing).toMatch(/\n      const at = triesAgainAt\(named\.bars, stood, ask\)\n      if \(at !== null && \(retryAt === null \|\| at < retryAt\)\) retryAt = at\n/)
    expect(drawing).toMatch(/\n    drawAgainAt\(useUI\.getState\(\)\.exporting \? null : retryAt, stood\.now\)\n/)
  })

  it('gives every place back at once when the stage itself changes', () => {
    const changed = /\n    if \(moved \|\| seen\.fresh \|\| stood\.doc !== doc \|\| stood\.selection !== ui\.selection\.nodeIds \|\| stood\.hand !== handKey \|\| stood\.lens !== ui\.lens \|\| stood\.view !== ui\.factoryView \|\| stood\.steps !== stepped\) \{\n([\s\S]*?)\n    \}\n/.exec(drawing)?.[1]
    expect(changed).toMatch(/^ {6}unbar\(\)\n/)
    expect(drawing).toMatch(/\n  const unbar = \(\): void => \{\n    for \(const named of namedRef\.current\.values\(\)\) named\.bars = NO_BARS\n  \}\n/)
  })
})

describe('a place a floor hides, and a camera that moves on without rest', () => {
  const FRAME = { width: 932, height: 614 }
  const ask = (id: string, x: number, y: number, more: Partial<NameAsk> = {}): NameAsk => ({ id, width: 48, height: 19, lies: 'under', shape: { x, y, width: 24, height: 24 }, ...more })
  const stage = (asks: readonly NameAsk[], more: Partial<NameStage> = {}): NameStage => ({ frame: FRAME, before: [], signs: [], tabs: [], lines: [], shapes: asks.map((entry) => ({ id: entry.id, box: entry.shape })), ...more })

  it('keeps an ordinary name off a place that a floor hides: it takes its next place, or does not show', () => {
    const asks = [ask('a', 100, 100)]
    // The floor's edge runs across the screen at y 125: everything below it is the floor's.
    const covered = (_id: string, box: Box): boolean => box.y + box.height > 125
    const layout = layOutNames(asks, stage(asks, { covered }))
    expect(layout.names.get('a')?.place).toBe('over')
    const nowhere = layOutNames(asks, stage(asks, { covered: () => true }))
    expect(nowhere.names.has('a')).toBe(false)
    expect(nowhere.why.get('a')).toContain('under: under a floor')
    // With no floor in the drawing nothing is asked, and the name stands under its shape.
    expect(layOutNames(asks, stage(asks)).names.get('a')?.place).toBe('under')
  })

  it('keeps a name in hand off the floor too, while it has another place', () => {
    const asks = [ask('a', 100, 100, { hand: true })]
    const covered = (_id: string, box: Box): boolean => box.y + box.height > 125
    const put = layOutNames(asks, stage(asks, { covered })).names.get('a')
    expect(put?.place).toBe('over')
    expect(put?.forced).toBe(false)
  })

  it('always draws a name in hand, the name of a shape that is in hand for its sign too: with no free place it lies where it lies on least, and is counted', () => {
    // A plate covers every place round the shape.
    const before = [{ x: 0, y: 0, width: 400, height: 400 }]
    const signed = [ask('a', 100, 100, { hand: true, sign: true })]
    const forced = layOutNames(signed, stage(signed, { before }))
    expect(forced.names.get('a')?.forced).toBe(true)
    expect(forced.names.get('a')?.hand).toBe(true)
    expect(forcedNames(forced)).toBe(1)
    expect(forced.why.has('a')).toBe(false)
    // Where it has a place it is named there, and may lie on a neighbour as every name in hand may.
    const free = layOutNames(signed, stage(signed))
    expect(free.names.get('a')).toMatchObject({ hand: true, forced: false, place: 'over' })
  })

  it('keeps a name that is drawn all the same off a sign and its words before a plate, and off another name before a plate', () => {
    expect(NAME_ON_SIGN).toBe(4)
    expect(NAME_ON_NAME).toBe(4)
    // The shape at 100, 100 (24 x 24); its name is 48 x 19. Over: 88, 78. Under: 88, 127. Right: 127, 103. Left: 49, 103.
    const a = [ask('a', 100, 100, { hand: true })]
    // A plate lies on the place over the shape; another shape's sign stands under it, its words across the places
    // beside it. Less of the name would lie on the sign than on the plate: it takes the plate all the same.
    const plate = { x: 80, y: 60, width: 70, height: 22 }
    const words = { x: 40, y: 104, width: 140, height: 10 }
    const sign = { x: 112, y: 150, reach: 9, text: words }
    // (Walled in, here and below: what a name lies on where no place further out is free either.)
    const walls = walledIn(a[0])
    const onPlate = layOutNames(a, stage(a, { before: [plate, ...walls], signs: [sign] }))
    expect(onPlate.names.get('a')).toMatchObject({ place: 'over', forced: true })
    // The same boxes as plates, no sign among them: the name lies where it lies on least, under its shape.
    const asPlates = layOutNames(a, stage(a, { before: [plate, words, { x: 103, y: 141, width: 18, height: 18 }, ...walls] }))
    expect(asPlates.names.get('a')).toMatchObject({ place: 'under', forced: true })
    // Another name stands on the place over the shape, plates on the three others, each under more of the name
    // than the other name would be: the name goes to a plate, where it harms nobody.
    const other: NamePut = { id: 'b', place: 'under', box: { x: 88, y: 70, width: 48, height: 19 }, hand: true, near: true, line: null, forced: false }
    const plates = [
      { x: 86, y: 132, width: 52, height: 40 },
      { x: 125, y: 101, width: 40, height: 23 },
      { x: 47, y: 101, width: 40, height: 23 },
    ]
    const beside = layOutNames(a, stage(a, { before: [...plates, ...walls] }), { from: { names: new Map([['b', other]]), cover: new Map(), why: new Map(), keptOff: new Map() } })
    expect(beside.names.get('a')).toMatchObject({ place: 'under', forced: true })
  })

  it('draws a name on a plate rather than on a sign, its own shape’s too, and counts 2 px of air as lying on', () => {
    const a = [ask('a', 100, 100, { hand: true, sign: true })]
    // Its own sign stands at its shape's right, its words beyond: the place to the right is the sign's. Plates
    // cover the three other places, each more than the sign and its words would be covered.
    const own = { x: 136, y: 112, reach: 8, text: { x: 146, y: 106, width: 60, height: 12 } }
    const before = [
      { x: 60, y: 60, width: 100, height: 39 },
      { x: 60, y: 125, width: 100, height: 40 },
      { x: 30, y: 99, width: 69, height: 26 },
    ]
    const walls = walledIn(a[0])
    const put = layOutNames(a, stage(a, { before: [...before, ...walls], signs: [own] })).names.get('a')
    expect(put?.forced).toBe(true)
    expect(put?.place).not.toBe('right')
    // A sign that only just reaches the place: four times that little is still the least.
    const far = layOutNames(a, stage(a, { before: [...before, ...walls], signs: [{ ...own, text: null, x: 180 }] })).names.get('a')
    expect(far).toMatchObject({ place: 'right', forced: true })
    // A place within 2 px of a plate lies on it by that much: of the four the one that only comes near is taken.
    const near = layOutNames(a, stage(a, { before: [{ x: 60, y: 40, width: 100, height: 39 }, { x: 60, y: 125, width: 100, height: 40 }, { x: 30, y: 99, width: 68, height: 26 }, { x: 125, y: 99, width: 60, height: 26 }, ...walls] })).names.get('a')
    expect(near).toMatchObject({ place: 'over', forced: true })
  })

  it('draws the names that have no place once the others stand, the name of a shape that wears a sign first', () => {
    // Two shapes side by side under one plate that leaves a pocket over them: room for one name. 'step' comes
    // first in the order and 'waits' wears a sign: the pocket is the sign's shape's, the other name goes under the plate.
    const step = ask('step', 130, 100, { hand: true })
    const waits = ask('waits', 100, 100, { hand: true, sign: true })
    const before = [
      { x: 0, y: 96, width: 400, height: 200 },
      { x: 0, y: 0, width: 400, height: 76 },
    ]
    const layout = layOutNames([step, waits], stage([step, waits], { before }))
    const named = layout.names.get('waits')
    const other = layout.names.get('step')
    expect(named).toMatchObject({ place: 'over', forced: true })
    expect(other?.forced).toBe(true)
    expect(boxesMeet(named!.box, other!.box)).toBe(false)
    expect(forcedNames(layout)).toBe(2)
    // With no sign the first in the order has the pocket.
    const plain = layOutNames([step, { ...waits, sign: false }], stage([step, waits], { before }))
    expect(plain.names.get('step')?.place).toBe('over')
    expect(boxesMeet(plain.names.get('step')!.box, plain.names.get('waits')!.box)).toBe(false)
  })

  it('keeps a name in its place while the camera moves until it comes to lie on something, not until it is 2 px near', () => {
    const a = ask('a', 100, 100, { was: 'under' })
    const under = { x: 88, y: 127, width: 48, height: 19 }
    // A plate one pixel beside the name: at rest the place is not free (2 px of air), on the move the name stays.
    const beside = [{ x: under.x + under.width + 1, y: under.y, width: 30, height: 19 }]
    expect(layOutNames([a], stage([a], { before: beside })).names.get('a')?.place).toBe('over')
    expect(layOutNames([a], stage([a], { before: beside }), { moving: true }).names.get('a')?.place).toBe('under')
    // The plate comes to lie on the name: it goes, and takes no other place while the camera moves.
    const on = [{ x: under.x + under.width - 4, y: under.y, width: 30, height: 19 }]
    expect(layOutNames([a], stage([a], { before: on }), { moving: true }).names.has('a')).toBe(false)
    // Another shape's middle passes nearer the name than its own: it stays on the move, and gives way at rest.
    const near = { id: 'b', box: { x: 100, y: 146, width: 24, height: 24 } }
    const shapes = [{ id: 'a', box: a.shape }, near]
    expect(layOutNames([a], { ...stage([a]), shapes }, { moving: true }).names.get('a')?.place).toBe('under')
    expect(layOutNames([a], { ...stage([a]), shapes }).names.get('a')?.place).not.toBe('under')
    // A name that leaves the frame goes.
    const edge = ask('e', 100, 590, { was: 'under' })
    expect(layOutNames([edge], stage([edge]), { moving: true }).names.has('e')).toBe(false)
  })

  it('lets no name come while the camera moves, but lays the names out afresh every 0.6 s of it, each with 6 px of air', () => {
    expect(NAME_REFRESH).toBe(0.6)
    expect(NAME_AIR_MOVING).toBe(6)
    // Two shapes side by side: the second name's place is 4 px from the first's: room at rest, none on the move.
    const asks = [ask('a', 100, 100, { was: 'under' }), ask('b', 152, 100), ask('c', 400, 100)]
    const moving = layOutNames(asks, stage(asks), { moving: true })
    expect([...moving.names.keys()]).toEqual(['a'])
    const afresh = layOutNames(asks, stage(asks), { moving: true, refresh: true })
    expect(afresh.names.get('a')?.place).toBe('under')
    expect(afresh.names.get('c')?.place).toBe('under')
    // 'b' has no place with 6 px of air round it under its shape; it comes over it, or not at all, never 4 px beside 'a'.
    const b = afresh.names.get('b')
    if (b) expect(boxesMeet(b.box, afresh.names.get('a')!.box, NAME_AIR_MOVING)).toBe(false)
    const rest = layOutNames(asks, stage(asks))
    expect(rest.names.get('b')?.place).toBe('under')
    expect(boxesMeet(rest.names.get('b')!.box, rest.names.get('a')!.box, NAME_AIR_MOVING)).toBe(true)
  })

  it('does not bring a name back at the fresh layout that follows its going: it comes at the one after, or at rest', () => {
    const asks = [ask('a', 100, 100, { was: 'under' }), ask('c', 400, 100, { left: true })]
    const afresh = layOutNames(asks, stage(asks), { moving: true, refresh: true })
    expect([...afresh.names.keys()]).toEqual(['a'])
    expect(afresh.why.get('c')).toBe('lost its place a moment ago')
    // 0.6 s on it is no longer said to have just left, and at rest it comes whatever is said.
    const later = [asks[0], { ...asks[1], left: false }]
    expect(layOutNames(later, stage(later), { moving: true, refresh: true }).names.get('c')?.place).toBe('under')
    expect(layOutNames(asks, stage(asks)).names.get('c')?.place).toBe('under')
    // A name in hand comes at once, as ever.
    const hand = [asks[0], { ...asks[1], hand: true }]
    expect(layOutNames(hand, stage(hand), { moving: true }).names.get('c')?.hand).toBe(true)
    // And none changes place while the camera moves: a name that loses its place at a fresh layout goes; it does
    // not take another place in that layout, though one is free. At rest it takes it.
    const lost = [ask('a', 100, 100, { was: 'under' })]
    const on = [{ x: 90, y: 130, width: 30, height: 10 }]
    const moving = layOutNames(lost, stage(lost, { before: on }), { moving: true, refresh: true })
    expect(moving.names.has('a')).toBe(false)
    expect(moving.why.get('a')).toBe('lost its place a moment ago')
    expect(layOutNames(lost, stage(lost, { before: on })).names.get('a')?.place).toBe('over')
  })

  it('puts every name back where it stood with nothing in hand before a name that came meanwhile keeps its place', () => {
    // Two shapes 16 px apart: their names cannot both stand under them. 'early' came there while a selection had
    // pushed 'late' off its place; 'late' stood there when nothing was in hand.
    const early = ask('early', 100, 100, { was: 'under' })
    const late = ask('late', 140, 100, { home: 'under' })
    const back = layOutNames([early, late], stage([early, late]), { goHome: true })
    expect(back.names.get('late')?.place).toBe('under')
    expect(back.names.get('early')?.place).toBe('over')
    // With no place to go back to, the name that shows keeps its place and the other takes what is left.
    const fresh = layOutNames([early, { ...late, home: null }], stage([early, late]))
    expect(fresh.names.get('early')?.place).toBe('under')
    expect(fresh.names.get('late')?.place).toBe('over')
    // A name goes back to where it stood although it shows elsewhere now.
    const moved = ask('late', 140, 100, { was: 'over', home: 'under' })
    expect(layOutNames([moved], stage([moved]), { goHome: true }).names.get('late')?.place).toBe('under')
    // After a camera move the place of that earlier rest counts for nothing: each keeps the place it has.
    const turned = layOutNames([early, { ...late, was: 'over' as const }], stage([early, late]))
    expect(turned.names.get('early')?.place).toBe('under')
    expect(turned.names.get('late')?.place).toBe('over')
  })
})

describe('the shape whose name comes forward in a drawing of the stage', () => {
  it('is the one that the person points at, and in a capture the one that the film laid, with none that the person left a moment before', () => {
    // The drawing needs a graphics context to run, so its text is read.
    expect(drawing).toMatch(/\n    const hovered = capture \? \(\[\.\.\.namedRef\.current\.keys\(\)\]\.find\(\(id\) => shapeDrawnHovered\(ui, id\)\) \?\? null\) : inHandAsPointed\(ui\.hoveredNodeId\)\n/)
    // Pointed at by its name alone a shape does not take that name in hand: the name stays under the pointer (platePress.ts).
    expect(drawing).toMatch(/\n  const inHandAsPointed = \(id: ID \| null\): ID \| null => \(id !== null && pointedByItsName\(\) === id && pointer\.current\.last !== id && !pointer\.current\.left\.has\(id\) \? null : id\)\n/)
    expect(drawing).toMatch(/\n    if \(capture\) left\.clear\(\)\n    else \{\n/)
    expect(drawing).toMatch(/\n        pointed: hovered === id \|\| left\.has\(id\),\n/)
    expect(drawing).toMatch(/\n    state\.pointed = hovered\n/)
  })
})

describe('the names first, the lines after, on the stage', () => {
  it('is asked of the view in hand: of its choice, and of the choice the store opens that view with', () => {
    expect(drawing).toMatch(/const OPENS_WITH: Readonly<Record<string, string>> = freshSession\(\)\.lens\n/)
    expect(drawing).toMatch(/function linesChosen\(\): boolean \{\s+const ui = useUI\.getState\(\)\s+return namesComeFirst\(String\(ui\.lens\[ui\.factoryView\]\), OPENS_WITH\[ui\.factoryView\]\)\s+\}/)
    // Asked once for a drawing, and of nothing else: every step below hangs on that one answer.
    expect(drawing).toMatch(/const choiceOn = linesChosen\(\)\n/)
    expect(drawing.match(/linesChosen\(\)/g)).toHaveLength(2)
    // The store opens Build with nothing chosen and the three views that read a run with a choice.
    expect(freshSession().lens).toMatchObject({ build: 'none', story: 'none', simulate: 'waiting', bottleneck: 'waiting', observe: 'time' })
  })

  it('is what the drawing does, each step of it read from its text', () => {
    // The drawing needs a graphics context to run, so its text is read. With a choice of "Shapes show" on a line
    // is handed to the names only where its shape wears it with nothing chosen too, and every line of the stage
    // is kept for the room it has once the names stand, the line of a shape with no readable name as well.
    expect(drawing).toMatch(/const theirs = look\.badge !== null && \(!choiceOn \|\| wornWithNothingChosen\(look\.badge\)\)/)
    expect(drawing).toMatch(/if \(choiceOn && worn\?\.box\) after\.push\(\{ id, box: worn\.box, rim, hand: hovered === id \|\| shapeDrawnSelected\(ui, id\), selected: shapeDrawnSelected\(ui, id\), lit: look\.emphasis >= 0\.999, own: theirs \}\)/)
    expect(drawing.indexOf('after.push(')).toBeLessThan(drawing.indexOf('// No small name on the stage: the shape has none, or its name is being typed.'))
    expect(drawing).toMatch(/if \(theirs\) \{\s+line = worn\?\.size \?\? \{ width: 0, height: 0 \}\s+if \(worn\?\.box\) lines\.push\(\{ id, box: worn\.box \}\)\s+\}/)
    // Both layouts are made at the first one's turn, the second against the names' own lines where they hang;
    // then every line is given its place among the names as they stand (under its shape, over it, or none), and
    // the lines and the signs' words are told, with where the names stand under their shapes, before the lines
    // of that very drawing are laid out. With nothing chosen they are told nothing.
    const both = /\n    if \(choiceOn\) \{\n([\s\S]*?)\n    \} else noteLines\(NOTHING_SAID\)\n/.exec(drawing)?.[1]
    expect(both).toMatch(/const own = after\.filter\(\(line\) => line\.own\)\.map\(\(line\) => lineHangs\(line\.box, first\.names\.get\(line\.id\)\)\)/)
    expect(both).toMatch(/state\.layout = layOutNames\(asks, \{ \.\.\.stage, lines: own\.map\(\(box\) => \(\{ id: whoseLine\(box, lines\), box \}\)\) \}, \{ phase: 'second', from: first, /)
    // With Numbers chosen the signs' words stand as with nothing chosen: they are told the names' own lines alone,
    // and a line of numbers keeps off a sign under its shape too.
    expect(both).toMatch(/const numbers = isNumbersLine\(ui\.lens\[ui\.factoryView\]\)\s+state\.lines = placeLines\(after, \{ frame: stage\.frame, names: state\.layout\.names, shapes, signs, piles: piles \?\? NO_BOXES, wordsStay: numbers \}\)\s+noteLines\(\{ waiting: state\.lines\.waiting, over: state\.lines\.over, ofNothingChosen: numbers \? own : null \}\)\s+noteNamesUnder\(namesUnder\(state\.layout\)\)/)
    // The second layout's turn lays nothing out again: no line as drawn takes a name.
    expect(drawing).toMatch(/const layout = state\.both \? state\.layout : layOutNames\(state\.asks, \{ \.\.\.state\.stage, lines \}, \{ phase: 'second', from: state\.layout, /)
    // And every drawing begins with nothing said of either.
    expect(drawing).toMatch(/state\.both = false\s+state\.lines = NO_LINES_PLACED/)
  })
})

describe('the stage goes back to its names when "Shapes show" is Nothing again, on the stage', () => {
  it('is what the drawing does, each step of it read from its text', () => {
    // The drawing needs a graphics context to run, so its text is read. The choice is seen with the names' key, the
    // view and the camera of the drawing in hand; what is kept is where the names stand with nothing in hand, and
    // only where the camera stands as it stood at that rest and those places were seen, not worked out; and the
    // places the stage goes back to are handed to the rule a dropped selection has: each name's `home`, the camera
    // they are the places of, and the word that the camera stands so.
    expect(drawing).toMatch(/choiceSeen\(chosen\.current, \{ choice: String\(ui\.lens\[ui\.factoryView\]\), stage: `\$\{key\} \$\{ui\.factoryView\}`, camera: numbers \}, \(\) =>\s+seen\.atHome && !seen\.guessed \? \{ camera: numbers, places: new Map\(\[\.\.\.namedRef\.current\.values\(\)\]\.map\(\(named\) => \[named\.id, named\.home\]\)\) \} : null,/)
    expect(drawing).toMatch(/chosen\.current = choice\.kept\s+if \(choice\.back\) \{\s+for \(const named of namedRef\.current\.values\(\)\) named\.home = choice\.back\.places\.get\(named\.id\) \?\? null\s+seen\.home\.set\(choice\.back\.camera\)\s+seen\.atHome = true\s+\}/)
    // Before the names are asked for: an ask is handed its name's `home`.
    expect(drawing.indexOf('chosen.current = choice.kept')).toBeLessThan(drawing.indexOf('home: seen.fresh ? null : named.home'))
  })

  it('opens anew at Nothing again where no places were kept to go back to, by the one block a stage that changes has', () => {
    expect(drawing.match(/seen\.freshUntil = now \+ OPENING/g)).toHaveLength(1)
    expect(drawing).toMatch(/if \(seen\.key !== key \|\| \(letGo && atHome\)\) \{\s*seen\.key = key\s*opensAnew\(\)\s*\}/)
    expect(drawing).toMatch(/if \(choice\.anew\) opensAnew\(\)/)
  })
})
