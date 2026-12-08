import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseExtension } from './format'
import type { Extension } from './format'
import { setKnown } from './known'
import { forgetTaking, hasTaker, isTaken, lazyTaker, onTakingChanged, previewOf, registerPreview, registerTaker, settle, takenIds, troubleOf } from './taking'
import type { Preview, TakerModule } from './taking'
import { note, recordingTaker, registerNoteKind } from './testKind'

/** Taking in, changing in place, giving back; a taker that throws; a taker that comes late. */

let takeBack = () => {}
beforeEach(() => {
  takeBack = registerNoteKind()
})
afterEach(() => {
  setKnown([])
  forgetTaking()
  takeBack()
})

function added(id: string, words: string, state: Partial<Extension> = {}): Extension {
  const read = parseExtension(note(id, `Note ${id.slice(2)}`, words))
  if (!read.ok) throw new Error(read.problems.join(' '))
  return { ...read.extension, accepted: true, on: true, ...state }
}

const know = (...extensions: Extension[]) => setKnown(extensions.map((extension) => ({ id: extension.id, extension })))

describe('settle', () => {
  it('takes in what is accepted and on, and nothing that is offered, off, faulty or of a kind with no taker', async () => {
    const { take, log, standing } = recordingTaker()
    registerTaker('note', take)
    setKnown([
      { id: 'x-a', extension: added('x-a', 'one') },
      { id: 'x-offered', extension: added('x-offered', 'two', { accepted: false }) },
      { id: 'x-off', extension: added('x-off', 'three', { on: false }) },
      { id: 'x-faulty', extension: null, fault: 'This is not an extension: the text is not JSON.' },
      { id: 'x-other', extension: { ...added('x-other', 'four'), kind: 'widget' } },
    ])
    await settle()
    expect(log).toEqual(['take x-a one'])
    expect(takenIds()).toEqual(['x-a'])
    expect([...standing.keys()]).toEqual(['x-a'])
    expect(isTaken('x-offered')).toBe(false)
    expect(hasTaker('widget')).toBe(false)
    // Asked again with nothing changed, nothing is done.
    await settle()
    expect(log).toEqual(['take x-a one'])
  })

  it('gives back what was switched off, taken out or is no longer added', async () => {
    const { take, log } = recordingTaker()
    registerTaker('note', take)
    know(added('x-a', 'one'), added('x-b', 'two'), added('x-c', 'three'))
    await settle()
    know(added('x-a', 'one', { on: false }), added('x-c', 'three'))
    await settle()
    expect(log).toEqual(['take x-a one', 'take x-b two', 'take x-c three', 'giveBack x-a', 'giveBack x-b'])
    expect(takenIds()).toEqual(['x-c'])
  })

  it('changes in place where the taker gives "change": the member is never given back', async () => {
    const { take, log, standing } = recordingTaker({ inPlace: true })
    registerTaker('note', take)
    know(added('x-a', 'one'))
    await settle()
    know(added('x-a', 'two'))
    await settle()
    expect(log).toEqual(['take x-a one', 'change x-a two'])
    expect(standing.get('x-a')).toBe('two')
    // The same state in a fresh object (a list read anew) is no change.
    know(added('x-a', 'two'))
    await settle()
    expect(log).toEqual(['take x-a one', 'change x-a two'])
  })

  it('gives back and takes in, in one tick, where the taker gives no "change"', async () => {
    const { take, log, standing } = recordingTaker()
    registerTaker('note', take)
    know(added('x-a', 'one'))
    await settle()
    const seen: string[] = []
    const stop = onTakingChanged(() => seen.push([...standing.entries()].join(';')))
    know(added('x-a', 'two'))
    await settle()
    stop()
    expect(log).toEqual(['take x-a one', 'giveBack x-a', 'take x-a two'])
    // Whoever is told sees the new state only: no moment with nothing taken in.
    expect(seen).toEqual(['x-a,two'])
  })

  it('leaves out the one whose taker throws, with one sentence, and the rest stands', async () => {
    const { take, log } = recordingTaker({ fails: (extension) => extension.id === 'x-bad' })
    registerTaker('note', take)
    know(added('x-a', 'one'), added('x-bad', 'two'), added('x-c', 'three'))
    await settle()
    expect(takenIds()).toEqual(['x-a', 'x-c'])
    expect(troubleOf('x-bad')).toBe('could not be shown: no room for Note bad')
    expect(troubleOf('x-a')).toBeUndefined()
    // Not asked again until it changes.
    await settle()
    expect(log).toEqual(['take x-a one', 'take x-c three'])
    // Once it is gone, so is its sentence.
    know(added('x-a', 'one'), added('x-c', 'three'))
    await settle()
    expect(troubleOf('x-bad')).toBeUndefined()
  })

  it('gives back a member whose change throws, says so, and takes it in again when it changes to something that fits', async () => {
    const { take, log } = recordingTaker({ inPlace: true, fails: (extension) => (extension.content as { words: string }).words === 'bad' })
    registerTaker('note', take)
    know(added('x-a', 'one'))
    await settle()
    know(added('x-a', 'bad'))
    await settle()
    expect(takenIds()).toEqual([])
    expect(troubleOf('x-a')).toBe('could not be shown: cannot become Note a')
    know(added('x-a', 'fine'))
    await settle()
    expect(takenIds()).toEqual(['x-a'])
    expect(troubleOf('x-a')).toBeUndefined()
    expect(log).toEqual(['take x-a one', 'giveBack x-a', 'take x-a fine'])
  })

  it('serves a call made while a round runs', async () => {
    const { take, log } = recordingTaker()
    let arrive: (module: TakerModule) => void = () => {}
    lazyTaker('note', () => new Promise<TakerModule>((resolve) => (arrive = resolve)))
    know(added('x-a', 'one'))
    const first = settle()
    know(added('x-a', 'one'), added('x-b', 'two'))
    const second = settle()
    arrive({ take })
    await Promise.all([first, second])
    expect(log).toEqual(['take x-a one', 'take x-b two'])
  })
})

describe('a taker that is loaded late', () => {
  it('is loaded with the first member of its kind that is to be taken in, never before', async () => {
    const { take, log } = recordingTaker()
    let loads = 0
    lazyTaker('note', async () => ((loads += 1), { take }))
    expect(hasTaker('note')).toBe(true)
    await settle()
    know(added('x-offered', 'one', { accepted: false }))
    await settle()
    expect(loads).toBe(0)
    know(added('x-a', 'one'))
    await settle()
    expect(loads).toBe(1)
    expect(log).toEqual(['take x-a one'])
    know(added('x-a', 'one'), added('x-b', 'two'))
    await settle()
    expect(loads).toBe(1)
  })

  it('settles only when the late module has come: what waits for the first taking waits for it', async () => {
    const { take } = recordingTaker()
    let arrive: (module: TakerModule) => void = () => {}
    lazyTaker('note', () => new Promise<TakerModule>((resolve) => (arrive = resolve)))
    know(added('x-a', 'one'))
    let over = false
    const done = settle().then(() => (over = true))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(over).toBe(false)
    expect(takenIds()).toEqual([])
    arrive({ take })
    await done
    expect(takenIds()).toEqual(['x-a'])
  })

  it('says so where the module does not arrive, settles all the same, and tries again at the next change', async () => {
    const { take } = recordingTaker()
    let loads = 0
    lazyTaker('note', async () => {
      loads += 1
      if (loads === 1) throw new Error('Failed to fetch dynamically imported module')
      return { take }
    })
    know(added('x-a', 'one'))
    await settle()
    expect(takenIds()).toEqual([])
    expect(troubleOf('x-a')).toBe('could not be shown: Failed to fetch dynamically imported module')
    know(added('x-a', 'one'), added('x-b', 'two'))
    await settle()
    expect(takenIds()).toEqual(['x-a', 'x-b'])
    expect(troubleOf('x-a')).toBeUndefined()
  })
})

describe('"Look first"', () => {
  it('is what the kind registered, or what its late module exports, loaded for the asking', async () => {
    expect(await previewOf('note')).toBe(null)
    const look: Preview = () => () => {}
    const back = registerPreview('note', look)
    expect(await previewOf('note')).toBe(look)
    back()
    expect(await previewOf('note')).toBe(null)
    const { take } = recordingTaker()
    let loads = 0
    lazyTaker('note', async () => ((loads += 1), { take, preview: look }))
    expect(await previewOf('note')).toBe(look)
    expect(loads).toBe(1)
  })
})
