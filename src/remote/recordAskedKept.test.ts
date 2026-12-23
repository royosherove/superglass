// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DID } from '../api/view'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { discardTake, startTake, stopTake, takeFromList, useTake } from '../record/takeSession'
import { folderStandIn, keepingSettled } from '../record/takesKeptTestkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyRecord, RECORD_REFUSED, RECORD_SAID } from './recordAsked'

let clock = 0
let frames: FrameRequestCallback[] = []
const frameAt = (ms: number): void => {
  clock = ms
  frames.shift()?.(0)
}
const ask = (word: string) => applyRecord({ type: 'record', do: word }, () => Promise.resolve(true))

beforeEach(async () => {
  // What a row before this one began has ended before the stand-in of this row stands.
  await keepingSettled()
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(applyOps(createDocument('Depot'), [{ op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]).doc)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
})

afterEach(() => {
  discardTake()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the word discard of a program, and the kept copy of the take', () => {
  it('forgets the kept copy of a take that the program began: one forget of its name, and the folder keeps nothing', async () => {
    const folder = folderStandIn()
    await ask('start')
    frameAt(900)
    await ask('stop')
    await keepingSettled()
    const [name] = folder.kept.keys()
    expect([useTake.getState().kept, await ask('discard')]).toEqual([name, RECORD_SAID.discarded])
    await keepingSettled()
    expect([folder.at('forget').map((one) => one.take), folder.kept.size]).toEqual([[name], 0])
  })

  it('is refused for a take that the person began, whose kept copy stays', async () => {
    const folder = folderStandIn()
    useUI.setState({ record: true })
    startTake()
    frameAt(700)
    stopTake()
    await keepingSettled()
    expect(await ask('discard')).toBe(`${DID.refused}: ${RECORD_REFUSED.personsTake}`)
    await keepingSettled()
    expect([folder.at('forget').length, folder.kept.size, useTake.getState().kept === null]).toEqual([0, 1, false])
  })

  it('is refused for a take that came from the list of the kept ones, also where it took the place of a take that the program began', async () => {
    const folder = folderStandIn()
    await ask('start')
    frameAt(900)
    await ask('stop')
    await keepingSettled()
    const [name] = folder.kept.keys()
    expect(takeFromList(useTake.getState().take!, name)).toBe(true)
    expect(await ask('discard')).toBe(`${DID.refused}: ${RECORD_REFUSED.personsTake}`)
    await keepingSettled()
    expect([folder.at('forget').length, folder.kept.size, useTake.getState().kept]).toEqual([0, 1, name])
    useTake.setState({ kept: null })
  })
})
