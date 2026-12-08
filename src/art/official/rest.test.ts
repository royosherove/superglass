import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadOfficialArt, officialArtReady, officialArtVersion, packArtwork, subscribeOfficialArt } from '../registry'
import { artFootprint } from '../relief'
import { OFFICIAL_ART_FAILED, officialArtFailure, RETRY_AFTER, setOfficialRestLoader } from './loader'
import { REST } from './rest'

/**
 * The pictures that are not of the first set come later, in one chunk. Until then the registry answers with the
 * square alone; when they come it tells who listens; when they do not come it says one sentence and tries again
 * the next time it is asked. Here the chunk is a loader the test holds.
 */

const BRAKET = 'tiles/aws-braket' // of the rest
const BEDROCK = 'tiles/bedrock' // of the first set

/** A loader whose every call the test settles by hand. */
function held() {
  const calls: { resolve: (texts: Readonly<Record<string, string>>) => void; reject: (error: Error) => void }[] = []
  const loader = () =>
    new Promise<Readonly<Record<string, string>>>((resolve, reject) => {
      calls.push({ resolve, reject })
    })
  return { calls, loader }
}

/** Lets the promises that are settled run to their end. */
const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

let told = 0
subscribeOfficialArt(() => {
  told++
})

beforeEach(() => {
  told = 0
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a picture of the rest, while its chunk has not come', () => {
  it('is its square alone, in AWS\'s colour, at the size and with the footprint it keeps; then the sign, and one notice', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    const before = officialArtVersion()

    const square = packArtwork(BRAKET)!
    expect(square.elements).toHaveLength(1)
    expect(square.elements[0]).toMatchObject({ tag: 'rect', geometry: { x: '0', y: '0', width: '100', height: '100' }, fill: '#ed7100', role: 'detail' })
    expect([square.width, square.depth, square.height, square.bodyFill]).toEqual([100, 100, 20, '#ed7100'])
    const footprint = artFootprint(square, 100, 100)

    // Asked for once, however often the picture is asked for, and under whatever theme.
    expect(calls).toHaveLength(1)
    expect(packArtwork(BRAKET)).toBe(square)
    expect(packArtwork('slate/aws-braket')).toBe(square)
    expect(calls).toHaveLength(1)
    expect(told).toBe(0)

    calls[0].resolve(REST)
    await officialArtReady()
    expect(told).toBe(1)
    expect(officialArtVersion()).toBe(before + 1)

    const whole = packArtwork(BRAKET)!
    expect(whole).not.toBe(square)
    expect(whole.elements.map((e) => [e.tag, e.fill, e.role])).toEqual([
      ['rect', '#ed7100', 'detail'],
      ['path', '#ffffff', 'detail'],
    ])
    expect([whole.width, whole.depth, whole.height, whole.bodyFill]).toEqual([100, 100, 20, '#ed7100'])
    expect(artFootprint(whole, 100, 100)).toEqual(footprint)
    expect(packArtwork('pictograms/aws-braket')).toBe(whole)
    // Nothing is fetched again, and nobody is told again.
    expect(calls).toHaveLength(1)
    await settle()
    expect(told).toBe(1)
  })

  it('is not fetched for a picture of the first set, nor by asking whether the pictures are ready', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    expect(packArtwork(BEDROCK)!.elements).toHaveLength(2)
    await officialArtReady()
    expect(calls).toHaveLength(0)
    expect(told).toBe(0)
  })

  it('is fetched when the library asks for all of them (loadOfficialArt)', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    const loaded = loadOfficialArt()
    expect(calls).toHaveLength(1)
    calls[0].resolve(REST)
    await loaded
    expect(packArtwork(BRAKET)!.elements).toHaveLength(2)
    expect(told).toBe(1)
  })
})

describe('a chunk that does not come', () => {
  it('is tried once more by itself: after one failure nobody is told anything', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    packArtwork(BRAKET)
    const ready = officialArtReady()
    calls[0].reject(new Error('offline'))
    await settle()
    expect(calls).toHaveLength(2)
    expect(told).toBe(0)
    expect(officialArtFailure()).toBeNull()
    calls[1].resolve(REST)
    await ready
    expect(told).toBe(1)
    expect(officialArtFailure()).toBeNull()
    expect(packArtwork(BRAKET)!.elements).toHaveLength(2)
  })

  it('says one sentence after the second failure, keeps the square, and the next ask tries again', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    const before = officialArtVersion()
    const square = packArtwork(BRAKET)!
    const ready = officialArtReady()
    calls[0].reject(new Error('offline'))
    await settle()
    calls[1].reject(new Error('offline'))
    await expect(ready).rejects.toThrow('The AWS pictures could not be loaded. Try again.')
    expect(OFFICIAL_ART_FAILED).toBe('The AWS pictures could not be loaded. Try again.')
    expect(officialArtFailure()).toBe(OFFICIAL_ART_FAILED)
    // Told once, of the failure: the pictures are what they were.
    expect(told).toBe(1)
    expect(officialArtVersion()).toBe(before)
    expect(calls).toHaveLength(2)

    // The third ask: an export that waits (or the library opening): it is tried again at once.
    const again = officialArtReady()
    expect(calls).toHaveLength(3)
    expect(packArtwork(BRAKET)).toBe(square)
    expect(calls).toHaveLength(3)
    calls[2].resolve(REST)
    await again
    expect(officialArtFailure()).toBeNull()
    expect(told).toBe(2)
    expect(officialArtVersion()).toBe(before + 1)
    expect(packArtwork(BRAKET)!.elements).toHaveLength(2)
  })

  it('is not asked for again by every look at the picture: a shape that is drawn again waits five seconds, an outright ask does not', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    packArtwork(BRAKET)
    calls[0].reject(new Error('offline'))
    await settle()
    calls[1].reject(new Error('offline'))
    await settle()
    expect(officialArtFailure()).toBe(OFFICIAL_ART_FAILED)
    // The stage draws the shape again and again: nothing is fetched.
    for (let i = 0; i < 100; i++) packArtwork(BRAKET)
    expect(calls).toHaveLength(2)
    vi.advanceTimersByTime(RETRY_AFTER - 1)
    packArtwork(BRAKET)
    expect(calls).toHaveLength(2)
    // Five seconds on, the next look at it tries again; and it works.
    vi.advanceTimersByTime(1)
    packArtwork(BRAKET)
    expect(calls).toHaveLength(3)
    calls[2].resolve(REST)
    await officialArtReady()
    expect(packArtwork(BRAKET)!.elements).toHaveLength(2)
    expect(officialArtFailure()).toBeNull()
  })

  it('after it has failed, each ask is one try and no more: an export that waits is rejected each time, and no sign is handed out that is not there', async () => {
    const { calls, loader } = held()
    setOfficialRestLoader(loader)
    packArtwork(BRAKET)
    calls[0].reject(new Error('offline'))
    await settle()
    calls[1].reject(new Error('offline'))
    await settle()
    expect(officialArtFailure()).toBe(OFFICIAL_ART_FAILED)
    for (const call of [2, 3]) {
      const ready = officialArtReady()
      expect(calls).toHaveLength(call + 1)
      calls[call].reject(new Error('offline'))
      await expect(ready).rejects.toThrow(OFFICIAL_ART_FAILED)
      // One try, not two: nothing was fetched behind the answer.
      await settle()
      expect(calls).toHaveLength(call + 1)
    }
    expect(packArtwork(BRAKET)!.elements).toHaveLength(1)
    // Told of the first failure and of each of the two that followed; never of pictures.
    expect(told).toBe(3)
  })
})
