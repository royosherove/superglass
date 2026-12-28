import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { lendPage } from './capture'

vi.mock('../model/backgroundOf', async (original) => ({ ...(await original<typeof import('../model/backgroundOf')>()), backgroundOf: () => '#7a1fa2' }))

const DUSK = '#1b2a41'
const said = () => useDoc.getState().doc.settings.background

beforeEach(() => {
  const forge = createDocument('Forge')
  forge.settings.background = DUSK
  useDoc.getState().setDocument(forge)
})
afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
})

describe('the page that a picture lends the document, whatever the stage shows', () => {
  it('is white for a picture on white, and the giving back leaves the very document that was found', () => {
    const found = useDoc.getState().doc
    const back: (() => void)[] = []
    lendPage('#ffffff', (giveBack) => back.push(giveBack))
    expect([said(), back.length]).toEqual(['#ffffff', 1])
    back[0]()
    expect(useDoc.getState().doc).toBe(found)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('goes and the background of the document comes back by its value where a gesture of somebody else stands open', () => {
    const settings = useDoc.getState().doc.settings
    useDoc.getState().begin()
    const back: (() => void)[] = []
    lendPage('#ffffff', (giveBack) => back.push(giveBack))
    expect(said()).toBe('#ffffff')
    back[0]()
    expect(useDoc.getState().inGesture()).toBe(true)
    expect(useDoc.getState().doc.settings).toEqual(settings)
    expect(said()).toBe(DUSK)
  })

  it('is lent after the giving back is laid: the document still says its own background at that moment', () => {
    const atTheLaying: string[] = []
    lendPage('transparent', () => atTheLaying.push(said()))
    expect([atTheLaying, said()]).toEqual([[DUSK], '#ffffff'])
  })

  it.each([
    ['the background of the document', 'document'],
    ['the very colour of the document', DUSK],
  ] as const)('is not lent, and nothing is laid, for a picture on %s', (_, mode) => {
    const layBack = vi.fn()
    lendPage(mode, layBack)
    expect(layBack).not.toHaveBeenCalled()
    expect([said(), useDoc.getState().inGesture()]).toEqual([DUSK, false])
  })
})
