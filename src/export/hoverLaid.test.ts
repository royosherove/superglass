import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hoverNow } from '../hoverFlow/clock'
import { DOTS_UP_TO } from '../hoverFlow/large'
import { BEAT_MS, phaseAt } from '../hoverFlow/pace'
import type { ArchDocument, ID } from '../model/types'
import { POINTER_MARK } from '../record/pointerMark'
import { stillTake } from '../record/takeWrittenTestkit'
import type { At, Take } from '../record/take'
import { hoverAt } from '../record/takeHover'
import { createFlowMesh } from '../scene/hoverFlow/dotMesh'
import { PAGE_READS } from '../scene/hoverFlow/reads'
import { filmHasModels, filmModelLaid } from '../scene/miniature/filmModelLaid'
import { cameraAbove, HEIGHT, hubOfTwelve } from '../scene/hoverFlow/testing'
import { useSim } from '../sim/simStore'
import type { Hover } from '../store/canvasToolsHidden'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { HOVER_DELAY } from '../ui/kit/Tooltip'
import { USUAL_STAY_MS } from '../ui/whatIs/staysFor'
import { pageFlow } from '../ui/neighbours/flowPlace'
import { modelAt } from './filmModel'
import { hoverLaid } from './hoverLaid'
import type { MapBeat } from './mapDots'

const on = (ms: number, nodeId: ID | null, edgeId: ID | null = null): At<Hover> => ({ ms, is: { nodeId, edgeId, loopId: null } })
/** The hand comes onto the shape at 100 and moves on to where it came to rest: its card comes a tooltip's wait later. */
const ONTO = 100
const CAME = ONTO + HOVER_DELAY

/** A take of three seconds on this drawing, which stands on the stage, with this hover under a hand that moves at each entry of it. */
function takeOf(hover: Take['hover'], drawing: ArchDocument = hubOfTwelve()): Take {
  useDoc.getState().setDocument(drawing)
  const pointer = hover?.map(({ ms }, at) => ({ ms, is: { x: 0.2 + at / 10, y: 0.5, down: false } }))
  return { ...stillTake(useDoc.getState().doc), length: 3000, hover, pointer }
}
const PICTURES = Array.from({ length: 90 }, (_, index) => (index * 1000) / 30)

/** The place of every dot in every picture of a film of the take, drawn by the mesh of the page. */
function dotsOf(take: Take): number[][] {
  const dots = createFlowMesh(PAGE_READS)
  const laid = hoverLaid(take, true)
  const places = PICTURES.map((ms) => {
    laid.at(ms)
    dots.frame(pageFlow.flowingNow(), cameraAbove(1), HEIGHT)
    return dots.mesh.visible ? [...(dots.mesh.instanceMatrix.array as Float32Array).slice(0, dots.mesh.count * 16)] : []
  })
  laid.back()
  dots.dispose()
  return places
}

/** The clock of the page runs on by seventeen milliseconds and a bit at each look, from another start each time. */
function pageRuns(from: number): void {
  let now = from
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 17.3))
}

beforeEach(() => useUI.setState({ exporting: true, filmShowsHover: true, filmHover: null }))

afterEach(() => {
  vi.restoreAllMocks()
  pageFlow.tellShown(null)
  pageFlow.tellPlaying(false)
  pageFlow.tellLessMotion(false)
  pageFlow.tellLarge(false)
  useSim.setState({ playing: false })
  useUI.setState({ exporting: false, filmShowsHover: false, filmHover: null })
})

describe('the hover of a take laid on the stage', () => {
  it('is the very entry of the take at each millisecond, answered and laid, and none once it is taken back', () => {
    const take = takeOf([on(ONTO, 'hub'), on(900, null, 'in:feeds0'), on(1500, null)])
    const laid = hoverLaid(take, true)
    for (const ms of [0, 100, 899, 900, 1500, 400]) {
      expect(laid.at(ms)).toBe(hoverAt(take, ms))
      expect(useUI.getState().filmHover).toBe(hoverAt(take, ms))
    }
    laid.back()
    expect(useUI.getState().filmHover).toBeNull()
  })

  it('is nothing for a take that holds no hover: no write, and the clock is that of the page', () => {
    pageRuns(5000)
    let writes = 0
    const stop = useUI.subscribe(() => void (writes += 1))
    const laid = hoverLaid(takeOf(undefined), true)
    expect(laid.at(700)).toBeNull()
    expect(hoverNow()).toBeGreaterThan(5000)
    laid.back()
    stop()
    expect(writes).toBe(0)
  })
})

describe('the card of a take laid on the page', () => {
  const take = (): Take => ({ ...takeOf([on(ONTO, 'hub'), on(1500, null)]), head: { theme: 'light', names: true } })
  const laidNow = () => useUI.getState().filmCard

  it('is what stood, one object from the millisecond at which it came until it went, with the place of the pointer and the theme of the take', () => {
    const laid = hoverLaid(take(), true, { arrow: false })
    laid.at(CAME - 1)
    expect(laidNow()).toBeNull()
    laid.at(CAME)
    const card = laidNow()
    expect(card).toEqual({ item: { node: 'hub' }, came: CAME, stands: 'corner', pointer: { x: 0.2, y: 0.5 }, neighbour: null, viewMayBeOut: false, arrow: null, theme: 'light', seen: false })
    laid.at(1500 + USUAL_STAY_MS - 1)
    expect(laidNow()).toBe(card)
    laid.at(1500 + USUAL_STAY_MS)
    expect(laidNow()).toBeNull()
  })

  it('comes and goes by the note of a take that has one, in a take that holds no hover too', () => {
    const laid = hoverLaid({ ...take(), hover: undefined, card: [{ ms: 700, is: { kind: 'shape', id: 'hub', stands: 'beside', neighbour: null } }, { ms: 2100, is: null }] }, true, { arrow: false })
    expect([699, 700, 2099, 2100].map((ms) => (laid.at(ms), laidNow()?.came ?? null))).toEqual([null, 700, 700, null])
    laid.back()
  })

  it('names the neighbour that the hand pointed at in it from its entry to the next, and stays the same card', () => {
    const entry = (ms: number, neighbour: ID | null) => ({ ms, is: { kind: 'shape' as const, id: 'hub', stands: 'corner' as const, neighbour } })
    const [first, second] = Object.values(hubOfTwelve().nodes).map(({ id }) => id).filter((id) => id !== 'hub')
    const laid = hoverLaid({ ...take(), card: [entry(700, null), entry(900, first), entry(1100, second), entry(1300, null), { ms: 1500, is: null }, entry(1700, null)] }, true, { arrow: false })
    const at = (ms: number) => (laid.at(ms), laidNow() && [laidNow()!.came, laidNow()!.neighbour, laidNow()!.viewMayBeOut])
    expect([700, 899, 900, 1099, 1100, 1300, 1500, 1700, 950, 800].map(at)).toEqual([
      [700, null, false],
      [700, null, false],
      [700, first, true],
      [700, first, true],
      [700, second, true],
      [700, null, true],
      null,
      [1700, null, false],
      [700, first, true],
      [700, null, false],
    ])
    laid.at(900)
    const card = laidNow()
    laid.at(1000)
    expect(laidNow()).toBe(card)
    laid.back()
  })

  it('names no neighbour that the drawing of the moment does not have, and none in a take that notes no card', () => {
    const gone = { kind: 'shape' as const, id: 'hub', stands: 'corner' as const, neighbour: 'constructor' }
    for (const one of [{ ...take(), card: [{ ms: 700, is: gone }] }, take()]) {
      const laid = hoverLaid(one, true, { arrow: false })
      laid.at(1000)
      expect(laidNow()).toMatchObject({ neighbour: null })
      laid.back()
    }
  })

  it('knows the room of the arrow where one is drawn', () => {
    const laid = hoverLaid(take(), true, { arrow: true })
    laid.at(CAME)
    expect(laidNow()?.arrow).toEqual({ left: -POINTER_MARK.edge, top: -POINTER_MARK.edge, width: POINTER_MARK.arrow + 2 * POINTER_MARK.edge, height: POINTER_MARK.arrow + 2 * POINTER_MARK.edge })
    laid.back()
  })

  it('wears the theme of the page for a take that notes none', () => {
    useUI.setState({ theme: 'dark' })
    const laid = hoverLaid({ ...take(), head: undefined }, true, { arrow: false })
    laid.at(CAME)
    expect(laidNow()?.theme).toBe('dark')
    laid.back()
  })

  it('is seen where a person looks at the take on the page', () => {
    const laid = hoverLaid(take(), true, { arrow: false }, { lessMotion: false })
    laid.at(CAME)
    expect(laidNow()).toMatchObject({ came: CAME, seen: true })
    laid.back()
  })

  it('is taken back with the rest, and laid by nobody who did not ask for it', () => {
    const laid = hoverLaid(take(), true, { arrow: false })
    laid.at(CAME)
    laid.back()
    expect(laidNow()).toBeNull()
    const none = hoverLaid(take(), true)
    none.at(CAME)
    expect(laidNow()).toBeNull()
    none.back()
  })
})

describe('the small 3D model of a take laid on the stage', () => {
  const over = (ms: number, inHand: boolean) => ({ ms, is: { shape: 'hub', inHand } })
  const take = (): Take => ({ ...takeOf([on(ONTO, 'hub'), on(2500, null)]), model: [over(400, false), over(1000, true), over(1500, false), { ms: 2500, is: null }] })

  it('is what stood at each millisecond, and none once it is taken back', () => {
    const stood = take()
    const laid = hoverLaid(stood, true)
    for (const ms of [399, 400, 1200, 2550, 2900, 700]) {
      laid.at(ms)
      expect(filmModelLaid()).toEqual(modelAt(stood, ms))
    }
    laid.back()
    expect([filmModelLaid(), filmHasModels()]).toEqual([null, false])
  })

  it('has no card beside it while it is in hand', () => {
    const laid = hoverLaid(take(), true, { arrow: false })
    const cards = [999, 1000, 1499, 1500].map((ms) => (laid.at(ms), useUI.getState().filmCard !== null))
    laid.back()
    expect(cards).toEqual([true, false, false, true])
  })

  it('is laid by no film that shows the tools of the canvas alone', () => {
    const laid = hoverLaid(take(), false)
    laid.at(700)
    expect([filmModelLaid(), filmHasModels()]).toEqual([null, false])
    laid.back()
  })
})

describe('the dots of a hover of a take', () => {
  it('stand in every picture at the same place in two films, whatever the clock of the page says', () => {
    const take = takeOf([on(ONTO, 'hub')])
    pageRuns(1000)
    const first = dotsOf(take)
    pageRuns(987_654)
    expect(dotsOf(take)).toEqual(first)
    const shown = first.map((places) => places.length > 0)
    expect(shown).toEqual(PICTURES.map((ms) => ms >= CAME))
    // They move: two pictures half a second apart hold them elsewhere.
    expect(first[60]).not.toEqual(first[45])
  })

  it('begin at the millisecond at which the card came, and have gone on from there by the time of each picture', () => {
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true)
    laid.at(CAME - 1)
    expect(pageFlow.flowingNow()).toBeNull()
    laid.at(CAME)
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'hub' }, since: CAME, travel: true })
    expect(phaseAt(hoverNow(), pageFlow.flowingNow()!.since)).toBe(0)
    laid.at(CAME + 225)
    expect([hoverNow(), pageFlow.flowingNow()?.since]).toEqual([CAME + 225, CAME])
  })

  it('begin so also where an earlier moment follows a later one, as after the moments that a GIF learns its colours from', () => {
    const noted = { kind: 'shape', id: 'hub', stands: 'corner', neighbour: null } as const
    const laid = hoverLaid({ ...takeOf([on(ONTO, 'hub')]), card: [{ ms: CAME, is: noted }, { ms: 1200, is: null }, { ms: 1500 + HOVER_DELAY, is: noted }] }, true)
    const since = (ms: number) => (laid.at(ms), pageFlow.flowingNow()?.since ?? null)
    expect([2900, CAME + 10, 1300, 2100].map(since)).toEqual([1500 + HOVER_DELAY, CAME, null, 1500 + HOVER_DELAY])
  })

  it('run for as long as the card stands, after the pointer left too', () => {
    const shown = dotsOf(takeOf([on(ONTO, 'hub'), on(1500, null)])).map((places) => places.length > 0)
    expect(shown).toEqual(PICTURES.map((ms) => ms >= CAME && ms < 1500 + USUAL_STAY_MS))
  })

  it('stand in the small map of the card at the phase of those on the stage, and there every other beat goes back', () => {
    const dots = createFlowMesh(PAGE_READS)
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true)
    const at = (ms: number): { map: MapBeat | null; stage: number } => {
      laid.at(ms)
      dots.frame(pageFlow.flowingNow(), cameraAbove(1), HEIGHT)
      return { map: laid.mapBeat(ms), stage: dots.flow.phase }
    }
    for (const [after, back] of [[0, false], [700, false], [BEAT_MS + 100, true], [2 * BEAT_MS + 450, false]] as const) {
      const { map, stage } = at(CAME + after)
      expect(map).toEqual({ phase: stage, back })
      expect(stage).toBeCloseTo((after % BEAT_MS) / BEAT_MS, 9)
    }
    laid.back()
    expect(laid.mapBeat(CAME)).toBeNull()
    dots.dispose()
  })

  it('are none in the small map before the card came and while the data flow plays, and still arrowheads on a large drawing', () => {
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true)
    const beat = (ms: number): MapBeat | null => (laid.at(ms), laid.mapBeat(ms))
    expect(beat(CAME - 1)).toBeNull()
    useSim.setState({ playing: true })
    expect(beat(CAME)).toBeNull()
    laid.back()
    useSim.setState({ playing: false })
    const large = hoverLaid(takeOf([on(ONTO, 'hub')], hubOfTwelve(DOTS_UP_TO + 1)), true)
    large.at(CAME)
    expect(large.mapBeat(CAME)).toBe('still')
    large.back()
  })

  it('move where the computer that draws asks for less motion', () => {
    pageFlow.tellLessMotion(true)
    hoverLaid(takeOf([on(ONTO, 'hub')]), true).at(CAME)
    expect(pageFlow.flowingNow()?.travel).toBe(true)
  })

  it('stand still for a person who looks at the take on the page and asks for less motion, and each answer is told once', () => {
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true, null, { lessMotion: true })
    const travels: Array<boolean | undefined> = []
    const stop = pageFlow.onFlowing(() => travels.push(pageFlow.flowingNow()?.travel))
    for (const ms of [CAME, CAME + 100, CAME + 200]) laid.at(ms)
    expect([travels, laid.mapBeat(CAME + 200)]).toEqual([[false], 'still'])
    stop()
    laid.back()
  })

  it('are arrowheads that stand still on a drawing of more connectors than dots move on', () => {
    hoverLaid(takeOf([on(ONTO, 'hub')], hubOfTwelve(DOTS_UP_TO + 1)), true).at(CAME)
    expect(pageFlow.flowingNow()).toMatchObject({ of: { shape: 'hub' }, travel: false })
  })

  it('are none while the data flow plays, and run from the picture at which it stands', () => {
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true)
    useSim.setState({ playing: true })
    laid.at(CAME)
    expect(pageFlow.flowingNow()).toBeNull()
    useSim.setState({ playing: false })
    laid.at(CAME + 200)
    expect(pageFlow.flowingNow()?.since).toBe(CAME + 200)
  })

  it.each<[string, At<Hover>]>([
    ['a connector', on(ONTO, null, 'in:feeds0')],
    ['a shape that no connector joins', on(ONTO, 'alone')],
  ])('are none for %s', (_, entry) => {
    const doc = hubOfTwelve()
    hoverLaid(takeOf([entry], { ...doc, nodes: { ...doc.nodes, alone: { ...doc.nodes.hub, id: 'alone', label: 'Alone' } } }), true).at(CAME)
    expect(pageFlow.flowingNow()).toBeNull()
  })

  it('are none, and the clock is that of the page, once they are taken back; taken back twice, what the page shows since stands', () => {
    pageRuns(5000)
    const laid = hoverLaid(takeOf([on(ONTO, 'hub')]), true)
    laid.at(CAME)
    laid.back()
    expect(pageFlow.flowingNow()).toBeNull()
    expect(hoverNow()).toBeGreaterThan(5000)
    pageFlow.tellShown({ shape: 'takes1' })
    laid.back()
    expect(pageFlow.flowingNow()?.of).toEqual({ shape: 'takes1' })
  })

  it('are told to nobody where a film shows the tools of the canvas alone, which has the entry', () => {
    const take = takeOf([on(ONTO, 'hub')])
    expect(hoverLaid(take, false).at(CAME)).toBe(hoverAt(take, CAME))
    expect(pageFlow.flowingNow()).toBeNull()
  })
})
