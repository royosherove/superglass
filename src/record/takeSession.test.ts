// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { discardTake, playTake, startTake, stopTake, takePlays, takeTime, useTake } from './takeSession'

const depot = (): ArchDocument => applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc
const move = (): void => useDoc.getState().apply((draft) => void (draft.nodes.crane.position.x += 3))
const phase = () => useTake.getState().phase

let clock = 0
let frames: FrameRequestCallback[] = []
const frameAt = (ms: number): void => {
  clock = ms
  frames.shift()?.(0)
}

beforeEach(() => {
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(depot())
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, viewMode: '2d' })
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the take in hand', () => {
  it('goes from none to recording, to taken at Stop, to playing at Play and back to taken at the end of the take; the time is the take’s as it runs', () => {
    expect([phase(), useTake.getState().take, takeTime()]).toEqual(['idle', null, 0])
    startTake()
    startTake()
    frameAt(400)
    move()
    frameAt(900)
    expect([phase(), takeTime()]).toEqual(['recording', 900])
    stopTake()
    const { take } = useTake.getState()
    expect([phase(), take?.length, take?.states.length, takeTime(), takePlays()]).toEqual(['taken', 900, 1, 900, true])

    const mine = useDoc.getState().doc
    clock = 5_000
    playTake()
    expect([phase(), useDoc.getState().doc === mine, takeTime()]).toEqual(['playing', false, 0])
    frameAt(5_300)
    expect(takeTime()).toBe(300)
    frameAt(5_900)
    expect([phase(), useDoc.getState().doc, useTake.getState().take, takeTime()]).toEqual(['taken', mine, take, 900])
  })

  it('Stop ends a replay too, and Discard ends whatever runs: the take is gone and the drawing is the person’s', () => {
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    stopTake()
    expect([phase(), useDoc.getState().doc]).toEqual(['taken', mine])
    playTake()
    discardTake()
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['idle', null, mine, false])
    startTake()
    discardTake()
    expect([phase(), useTake.getState().take, frames.length]).toEqual(['idle', null, 0])
  })

  it('is gone when the tab is left, while it is recorded and while it plays', () => {
    startTake()
    useUI.setState({ record: false })
    expect([phase(), useTake.getState().take]).toEqual(['idle', null])
    useUI.setState({ record: true })
    startTake()
    move()
    frameAt(500)
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    useUI.getState().setAppMode('factory')
    expect([phase(), useTake.getState().take, useDoc.getState().doc, useUI.getState().exporting]).toEqual(['idle', null, mine, false])
  })

  it('stops at Stop when presenting starts, and is kept; on another drawing it does not play, and plays again on its own', () => {
    startTake()
    move()
    frameAt(500)
    useUI.setState({ presenting: true })
    expect(phase()).toBe('taken')
    useUI.setState({ presenting: false })
    const mine = useDoc.getState().doc
    const other = createDocument('Another drawing')
    useDoc.getState().setDocument(other)
    playTake()
    expect([takePlays(), phase(), useDoc.getState().doc.id]).toEqual([false, 'taken', other.id])
    useDoc.getState().setDocument(mine)
    playTake()
    expect([phase(), useDoc.getState().inGesture()]).toEqual(['playing', true])
  })

  it('a take of no length is over as it is played', () => {
    startTake()
    stopTake()
    const mine = useDoc.getState().doc
    playTake()
    expect([phase(), useDoc.getState().doc, useDoc.getState().inGesture()]).toEqual(['taken', mine, false])
  })
})
