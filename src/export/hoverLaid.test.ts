import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hoverNow } from '../hoverFlow/clock'
import { DOTS_UP_TO } from '../hoverFlow/large'
import { phaseAt } from '../hoverFlow/pace'
import type { ArchDocument, ID } from '../model/types'
import { POINTER_MARK } from '../record/pointerMark'
import { stillTake } from '../record/takeWrittenTestkit'
import type { At, Take } from '../record/take'
import { hoverAt } from '../record/takeHover'
import { createFlowMesh } from '../scene/hoverFlow/dotMesh'
import { PAGE_READS } from '../scene/hoverFlow/reads'
import { cameraAbove, HEIGHT, hubOfTwelve } from '../scene/hoverFlow/testing'
import { useSim } from '../sim/simStore'
import type { Hover } from '../store/canvasToolsHidden'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { HOVER_DELAY } from '../ui/kit/Tooltip'
import { pageFlow } from '../ui/neighbours/flowPlace'
import { hoverLaid } from './hoverLaid'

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
    expect(card).toEqual({ item: { node: 'hub' }, came: CAME, stands: 'corner', pointer: { x: 0.2, y: 0.5 }, arrow: null, theme: 'light', seen: false })
    laid.at(1499)
    expect(laidNow()).toBe(card)
    laid.at(1500)
    expect(laidNow()).toBeNull()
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
    const laid = hoverLaid(takeOf([on(ONTO, 'hub'), on(1200, null), on(1500, 'hub')]), true)
    const since = (ms: number) => (laid.at(ms), pageFlow.flowingNow()?.since ?? null)
    expect([2900, CAME + 10, 1300, 2100].map(since)).toEqual([1500 + HOVER_DELAY, CAME, null, 1500 + HOVER_DELAY])
  })

  it('move where the computer that draws asks for less motion', () => {
    pageFlow.tellLessMotion(true)
    hoverLaid(takeOf([on(ONTO, 'hub')]), true).at(CAME)
    expect(pageFlow.flowingNow()?.travel).toBe(true)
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
