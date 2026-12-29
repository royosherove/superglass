import { afterEach, describe, expect, it, vi } from 'vitest'
import { importsOf, sourcesOf } from '../../testing/imports'
import { endFilmModels, filmHasModels, filmModelKeeps, filmModelLaid, filmModelMade, giveUpFilmModels, layFilmModel, onFilmModel, sayFilmModelKeeps, sayFilmModelMade } from './filmModelLaid'
import type { FilmModelLaid } from './filmModelLaid'
import { modelInHand, modelKeeps, modelShape } from './state'

const at = (came: number, ms = came): FilmModelLaid => ({ shape: 'agent', came, ms, size: 1, turned: 0, grown: 0, inHand: false, goes: false, selected: false })
const BOX = { x: 10, y: 20, width: 200, height: 90 }

/** Whether a promise has resolved by the end of this turn. */
async function resolved(made: Promise<void>): Promise<boolean> {
  let done = false
  void made.then(() => (done = true))
  for (let turn = 0; turn < 3; turn++) await Promise.resolve()
  return done
}

const stops: Array<() => void> = []
/** A stage that draws the model hears that one is laid. */
const stage = (heard = () => {}): void => void stops.push(onFilmModel(heard))
afterEach(() => {
  endFilmModels()
  for (const stop of stops.splice(0)) stop()
  vi.useRealTimers()
})

describe('the model that a recording shows', () => {
  it('is told where another comes or none, and not at each millisecond of one', () => {
    const heard = vi.fn()
    stage(heard)
    layFilmModel(null)
    expect([heard.mock.calls.length, filmHasModels()]).toEqual([0, false])
    for (const ms of [100, 133, 166]) layFilmModel(at(100, ms))
    expect([heard.mock.calls.length, filmModelLaid()?.ms, filmHasModels()]).toEqual([1, 166, true])
    layFilmModel(null)
    expect([heard.mock.calls.length, filmHasModels()]).toEqual([2, true])
    endFilmModels()
    expect([heard.mock.calls.length, filmModelLaid(), filmHasModels()]).toEqual([3, null, false])
  })

  it('keeps what the stage says of it until another comes, and is nothing to the model of the person', () => {
    layFilmModel(at(100))
    sayFilmModelKeeps([BOX])
    layFilmModel(at(100, 133))
    expect([filmModelKeeps(), modelKeeps(), modelShape(), modelInHand()]).toEqual([[BOX], [], null, false])
    layFilmModel(at(900))
    expect(filmModelKeeps()).toEqual([])
  })

  it('is waited for until the stage says that it is made', async () => {
    stage()
    layFilmModel(at(100))
    const made = filmModelMade()
    expect(await resolved(made)).toBe(false)
    sayFilmModelMade(100)
    expect([await resolved(made), await resolved(filmModelMade())]).toEqual([true, true])
    layFilmModel(at(900))
    expect(await resolved(filmModelMade())).toBe(false)
  })

  it.each<[string, () => void]>([
    ['none is laid', () => stage()],
    ['no stage draws one', () => layFilmModel(at(100))],
    ['what makes it did not load', () => (stage(), layFilmModel(at(100)), giveUpFilmModels())],
  ])('is not waited for where %s', async (_, stands) => {
    stands()
    expect(await resolved(filmModelMade())).toBe(true)
  })

  it('is waited for no longer once one did not come in its time, nor is one after it, until another recording is drawn', async () => {
    vi.useFakeTimers()
    stage()
    layFilmModel(at(100))
    const made = filmModelMade()
    await vi.runAllTimersAsync()
    await made
    layFilmModel(at(900))
    expect(await resolved(filmModelMade())).toBe(true)
    endFilmModels()
    layFilmModel(at(100))
    expect(await resolved(filmModelMade())).toBe(false)
  })
})

describe('what draws the model of a recording', () => {
  it('is asked for by its door alone, by `import()`, and so is not loaded with the stage', () => {
    const askers = sourcesOf('src').flatMap((file) => importsOf(file).filter((line) => line.runs && line.from.endsWith('/FilmMiniature')).map((line) => [file, line.takes]))
    expect(askers).toEqual([['src/scene/miniature/filmModelDoor.tsx', '']])
  })
})
