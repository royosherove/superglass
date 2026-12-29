// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as filmCard from '../../export/filmCard'
import { hoverLaid } from '../../export/hoverLaid'
import { hoverNow } from '../../hoverFlow/clock'
import { BEAT_MS } from '../../hoverFlow/pace'
import { stillTake } from '../../record/takeWrittenTestkit'
import type { Take } from '../../record/take'
import { hubOfTwelve } from '../../scene/hoverFlow/testing'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { pageFlow } from '../neighbours/flowPlace'
import { hoverInLook } from './hoverInLook'

/*
 * What a look lays of the hover of a take: at each moment what its video lays, and nothing where nothing changed.
 * The map of the card is a stand-in here; the card itself is seen in the browser (e2e/record-look-bar.spec.ts).
 */

/** The card of the hub stands from here to there. */
const [CAME, WENT] = [500, 2500]
const ALL = { arrow: false, lessMotion: false }

function takeOfHub(): Take {
  useDoc.getState().setDocument(hubOfTwelve())
  return {
    ...stillTake(useDoc.getState().doc),
    length: 3000,
    pointer: [{ ms: 100, is: { x: 0.25, y: 0.5, down: false } }],
    hover: [
      { ms: 100, is: { nodeId: 'hub', edgeId: null, loopId: null } },
      { ms: WENT, is: { nodeId: null, edgeId: null, loopId: null } },
    ],
    card: [
      { ms: CAME, is: { kind: 'shape', id: 'hub', stands: 'corner', neighbour: null } },
      { ms: WENT, is: null },
    ],
  }
}

/** What stands on the stage and the page now: the entry, the card but for whether it is seen, the dots and the clock. */
const laidNow = () => {
  const { filmHover, filmCard } = useUI.getState()
  return { filmHover, card: filmCard && { ...filmCard, seen: null }, dots: pageFlow.flowingNow(), clock: hoverNow() }
}
const map = () => document.querySelector<HTMLElement>('.neighbours')!
const worn = (by = map()) => ({ flow: by.dataset.flow, by: by.dataset.flowBy, at: by.style.getPropertyValue('--flow-at') })
const BARE = { flow: undefined, by: undefined, at: '' }

beforeEach(() => {
  document.body.innerHTML = '<div class="whatis" data-filmed="seen"><div class="neighbours"></div></div>'
  vi.spyOn(performance, 'now').mockReturnValue(70_000)
  useUI.setState({ exporting: true })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  pageFlow.tellShown(null)
  pageFlow.tellPlaying(false)
  pageFlow.tellLessMotion(false)
  useSim.setState({ playing: false })
  useUI.setState({ exporting: false, filmShowsHover: false, filmHover: null, filmCard: null })
})

describe('the hover of a take that is looked at', () => {
  it('is at each moment the entry, the card and the dots that the video of the take lays, pulled back too', () => {
    const take = takeOfHub()
    for (const ms of [0, 200, CAME, 1300, 2499, WENT, 700]) {
      const film = hoverLaid(take, true, { arrow: true })
      film.at(ms)
      const [inFilm, beat] = [laidNow(), film.mapBeat(ms)]
      film.back()
      const look = hoverInLook(take, { arrow: true, lessMotion: false })
      look.at(ms)
      expect(laidNow()).toEqual(inFilm)
      if (beat && beat !== 'still') expect(worn().at).toBe(`${Math.round((beat.phase + (beat.back ? 1 : 0)) * BEAT_MS)}ms`)
      look.back()
    }
  })

  it('has its card seen, one object for as long as it stands', () => {
    const look = hoverInLook(takeOfHub(), ALL)
    look.at(CAME)
    const card = useUI.getState().filmCard
    expect(card).toMatchObject({ item: { node: 'hub' }, came: CAME, seen: true })
    look.at(CAME + 700)
    expect(useUI.getState().filmCard).toBe(card)
    look.at(WENT)
    expect(useUI.getState().filmCard).toBeNull()
    look.back()
  })

  it('holds the dots of the small map at the moment, also in a map that came after its card, and every other beat goes back', () => {
    const look = hoverInLook(takeOfHub(), ALL)
    const box = map()
    box.remove()
    look.at(CAME + 225)
    document.querySelector('.whatis')!.append(box)
    look.at(CAME + 225)
    expect(worn()).toEqual({ flow: 'travel', by: 'recording', at: '225ms' })
    look.at(CAME + BEAT_MS + 100)
    expect(worn().at).toBe(`${BEAT_MS + 100}ms`)
    look.at(CAME + 2 * BEAT_MS + 50)
    expect(worn().at).toBe('50ms')
    look.back()
  })

  it('tells nobody anything at a moment that shows what the one before showed', () => {
    const look = hoverInLook(takeOfHub(), ALL)
    look.at(900)
    const told = vi.fn()
    const stops = [useUI.subscribe(told), pageFlow.onFlowing(told)]
    const seen = new MutationObserver(() => undefined)
    seen.observe(document.body, { attributes: true, subtree: true })
    for (let frame = 0; frame < 5; frame += 1) look.at(900)
    expect([told.mock.calls.length, seen.takeRecords().length]).toEqual([0, 0])
    // The time goes on under the same card: the dots alone move.
    look.at(1000)
    expect(told).not.toHaveBeenCalled()
    expect(seen.takeRecords().length).toBeGreaterThan(0)
    stops.forEach((stop) => stop())
    seen.disconnect()
    look.back()
  })

  it('is laid anew where the drawing or the data flow of the same moment changes', () => {
    const take = takeOfHub()
    const whole = useDoc.getState().doc
    useDoc.setState({ doc: { ...whole, edges: {} } })
    const look = hoverInLook(take, ALL)
    look.at(900)
    expect(pageFlow.flowingNow()).toBeNull()
    useDoc.setState({ doc: whole })
    look.at(900)
    expect(pageFlow.flowingNow()?.of).toEqual({ shape: 'hub' })
    useSim.setState({ playing: true })
    look.at(900)
    expect([pageFlow.flowingNow(), worn().flow]).toEqual([null, undefined])
    look.back()
  })

  it('has arrowheads that stand still for a person who asks for less motion, and tells nobody anything while the card stands', () => {
    const look = hoverInLook(takeOfHub(), { arrow: false, lessMotion: true })
    look.at(CAME)
    expect([pageFlow.flowingNow()?.travel, worn().flow]).toEqual([false, 'still'])
    const told = vi.fn()
    const stop = pageFlow.onFlowing(told)
    for (const ms of [900, 1000, 2000]) look.at(ms)
    expect(told).not.toHaveBeenCalled()
    look.at(WENT)
    expect([useUI.getState().filmCard, pageFlow.flowingNow()]).toEqual([null, null])
    stop()
    look.back()
  })

  it('leaves nothing behind: no card, no highlight, no dots, and the clock of the page', () => {
    const look = hoverInLook(takeOfHub(), ALL)
    look.at(900)
    expect([useUI.getState().filmShowsHover, hoverNow()]).toEqual([true, 900])
    look.back()
    const { filmShowsHover, filmHover, filmCard } = useUI.getState()
    expect([filmShowsHover, filmHover, filmCard, pageFlow.flowingNow(), hoverNow()]).toEqual([false, null, null, null, 70_000])
    expect(worn()).toEqual(BARE)
  })

  it('takes the dots from the map whose card gave its place to another', () => {
    const look = hoverInLook(takeOfHub(), ALL)
    look.at(900)
    const [first, second] = [map(), document.createElement('div')]
    second.className = 'neighbours'
    first.replaceWith(second)
    look.at(1000)
    expect([worn(first), worn(second).flow]).toEqual([BARE, 'travel'])
    look.back()
  })

  it('takes everything back where a moment cannot be laid, says so once and lays no more', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const look = hoverInLook(takeOfHub(), ALL)
    look.at(900)
    const asked = vi.spyOn(filmCard, 'cardAt').mockImplementation(() => {
      throw new Error('no card')
    })
    look.at(1000)
    asked.mockRestore()
    look.at(1100)
    const { filmShowsHover, filmHover, filmCard: card } = useUI.getState()
    expect([filmShowsHover, filmHover, card, pageFlow.flowingNow(), hoverNow(), worn(), said.mock.calls.length]).toEqual([false, null, null, null, 70_000, BARE, 1])
    look.back()
  })
})
