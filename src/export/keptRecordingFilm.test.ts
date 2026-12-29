// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectSame, personNow, personOnStage } from '../record/replayTestkit'
import { READING_MOST_MS } from '../record/takesKept'
import { doorHandsOut, doorRefuses, folderStandIn, neverAnswers } from '../record/takesKeptTestkit'
import { refusal, richTake, written } from '../record/takeWrittenTestkit'
import { FILM_TICKS, filmOfKeptRecording, OF_ANOTHER_DRAWING } from './keptRecordingFilm'
import type { FilmTick } from './keptRecordingFilm'
import { filmTake, takeTooLong } from './recording'
import { cannotRecordMessage } from './video'

/**
 * The film of a kept recording as a page makes it for a server: the door that hands a recording out is a
 * stand-in of the server, and so is the maker of the film, which says what it was asked.
 */

vi.mock('./recording', async (importOriginal) => ({ ...(await importOriginal<typeof import('./recording')>()), filmTake: vi.fn() }))

/** Which ticks the stand-in of the questions says that a recording holds. */
const held = vi.hoisted(() => ({ ticks: [] as string[], asked: 0 }))

vi.mock('./dialog/takeTicks', () => {
  const holds = (tick: string) => (): boolean => ((held.asked += 1), held.ticks.includes(tick))
  return { TAKE_CAN_SHOW: { hover: holds('hover'), pointer: holds('pointer'), canvasTools: holds('canvasTools'), labels: holds('labels') } }
})

const NAME = 'd'.repeat(32)
const FILM = new Blob(['film'])
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const asked = vi.mocked(filmTake)

beforeEach(() => {
  asked.mockReset()
  asked.mockResolvedValue(FILM)
  held.ticks = [...FILM_TICKS]
  held.asked = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the film of a kept recording', () => {
  it.each(['mp4', 'gif', 'webm'] as const)('reads the recording by its name, once, and asks the film of it by its kind with what the pointer brought up and no other word: %s', async (kind) => {
    const take = personOnStage('changed')
    const before = personNow()
    const folder = folderStandIn({ read: () => doorHandsOut(bytesOf(written(take))) })
    expect(await filmOfKeptRecording(NAME, kind)).toBe(FILM)
    expect(folder.asked.map(({ door, take: named }) => [door, named])).toEqual([['read', NAME]])
    expect(asked.mock.calls).toEqual([[expect.objectContaining({ length: take.length, drawing: expect.objectContaining({ id: take.drawing.id }) }), { kind, hover: true }]])
    expectSame(before, personNow())
  })

  const NO_RECORDING = 'a text that is no recording'

  it.each<[string, () => Response, string, number | undefined]>([
    ['the door refuses', () => doorRefuses(403, 'recordings-needs-the-app'), 'The server did not hand the recording to the page that films it (status 403), so no film was made.', undefined],
    ['the door is busy', () => doorRefuses(409, 'busy'), 'The server hands out other recordings just now, so no film was made: ask again in a moment.', 409],
    ['the recording was forgotten since it was chosen', () => doorRefuses(404, 'no-take'), 'The recording is no longer kept, so no film was made of it.', 404],
    ['its bytes are no recording: the sentence of the reader', () => doorHandsOut(bytesOf(NO_RECORDING)), refusal(NO_RECORDING), 400],
    ['it was made on another drawing', () => doorHandsOut(bytesOf(written(richTake()))), OF_ANOTHER_DRAWING, 400],
  ])('rejects in a whole sentence that bears its kind where %s: no film is asked, and the drawing, Undo, the mark and the view are as before', async (_why, read, sentence, kind) => {
    personOnStage('changed')
    const before = personNow()
    folderStandIn({ read })
    const refused = await filmOfKeptRecording(NAME, 'webm').then(() => null, (error: Error & { status?: number }) => error)
    expect(refused?.message).toBe(sentence)
    expect(refused?.status).toBe(kind)
    expect(sentence).toMatch(/^[A-Z].*\.$/)
    expect(asked).not.toHaveBeenCalled()
    expectSame(before, personNow())
  })

  it('rejects as not read in time where no answer comes within the bound of the reading', async () => {
    vi.useFakeTimers()
    personOnStage('just opened')
    const before = personNow()
    folderStandIn({ read: neverAnswers })
    const film = filmOfKeptRecording(NAME, 'webm')
    const heard = expect(film).rejects.toThrow(Object.assign(new Error(`The recording was not read within ${READING_MOST_MS / 1000} seconds, so no film was made.`), { status: 504 }))
    await vi.advanceTimersByTimeAsync(READING_MOST_MS + 1)
    await heard
    expect(asked).not.toHaveBeenCalled()
    expectSame(before, personNow())
  })

  it.each([
    ['a gif of a recording of more than a minute', 'gif', takeTooLong('gif')],
    ['a kind that this browser cannot write', 'mp4', cannotRecordMessage('mp4')],
  ] as const)('hands on the sentence of the film itself: %s', async (_why, kind, sentence) => {
    const take = personOnStage('changed')
    const before = personNow()
    folderStandIn({ read: () => doorHandsOut(bytesOf(written(take))) })
    asked.mockRejectedValue(new Error(sentence))
    await expect(filmOfKeptRecording(NAME, kind)).rejects.toThrow(new Error(sentence))
    expect(sentence).toMatch(/^[A-Z].*\.$/)
    expectSame(before, personNow())
  })

  it('says of a recording of another drawing what is true whatever that drawing is named, and that take names another recording', () => {
    expect(OF_ANOTHER_DRAWING).toBe('This recording was made on another drawing, so no film was made of it: name another recording of the list of kept recordings as the take.')
  })
})

describe('the film of a kept recording that is asked ticks', () => {
  /** A kept recording of the drawing on the stage, behind a stand-in of the door. */
  function kept(): void {
    const take = personOnStage('changed')
    folderStandIn({ read: () => doorHandsOut(bytesOf(written(take))) })
  }
  /** What the film is asked for these ticks: each by its name. */
  const choiceOf = (ticks: readonly FilmTick[]) => Object.fromEntries(ticks.map((tick) => [tick, true]))
  const SETS: FilmTick[][] = [['hover'], ['pointer'], ['canvasTools'], ['labels'], ['pointer', 'canvasTools'], ['pointer', 'labels'], ['canvasTools', 'labels'], ['pointer', 'canvasTools', 'labels'], ['hover', 'pointer'], ['hover', 'pointer', 'canvasTools', 'labels']]

  it.each(SETS.map((ticks) => [ticks]))('hands the film each tick of the list, true, and no other word, the hover only where the list holds it, and answers the film with nothing missing where the recording holds them: %j', async (ticks) => {
    kept()
    expect(await filmOfKeptRecording(NAME, 'gif', ticks)).toStrictEqual({ film: FILM, notRecorded: [] })
    expect(asked.mock.calls.map(([, choice]) => choice)).toStrictEqual([{ kind: 'gif', ...choiceOf(ticks) }])
    expect(held.asked).toBe(ticks.length)
  })

  it.each(SETS.map((ticks) => [ticks]))('names beside the film each asked tick that the recording does not hold, in the order of the list, and still asks the film each: %j', async (ticks) => {
    kept()
    held.ticks = []
    expect(await filmOfKeptRecording(NAME, 'webm', [...ticks].reverse())).toStrictEqual({ film: FILM, notRecorded: ticks })
    expect(asked.mock.calls.map(([, choice]) => choice)).toStrictEqual([{ kind: 'webm', ...choiceOf(ticks) }])
  })

  it('names only what was asked: a recording that holds the pointer alone, asked the pointer and the labels, misses the labels', async () => {
    kept()
    held.ticks = ['pointer']
    expect(await filmOfKeptRecording(NAME, 'mp4', ['pointer', 'labels'])).toStrictEqual({ film: FILM, notRecorded: ['labels'] })
  })

  it('takes of the list that it is handed only names of its own, each once', async () => {
    kept()
    held.ticks = []
    const handed = ['labels', 'size', 'labels', 'kind', '__proto__', 'pointer'] as FilmTick[]
    expect(await filmOfKeptRecording(NAME, 'mp4', handed)).toStrictEqual({ film: FILM, notRecorded: ['pointer', 'labels'] })
    expect(asked.mock.calls.map(([, choice]) => choice)).toStrictEqual([{ kind: 'mp4', pointer: true, labels: true }])
  })

  it('with a list of no tick asks the canvas alone, asks no question and names nothing', async () => {
    kept()
    expect(await filmOfKeptRecording(NAME, 'mp4', [])).toStrictEqual({ film: FILM, notRecorded: [] })
    expect(asked.mock.calls.map(([, choice]) => choice)).toStrictEqual([{ kind: 'mp4' }])
    expect(held.asked).toBe(0)
  })

  it('without the list asks the film with what the pointer brought up, and no question of the recording: the call of a server that was asked nothing', async () => {
    kept()
    expect(await filmOfKeptRecording(NAME, 'mp4')).toBe(FILM)
    expect(asked.mock.calls.map(([, choice]) => choice)).toStrictEqual([{ kind: 'mp4', hover: true }])
    expect(held.asked).toBe(0)
  })

  it('refuses as without ticks, and asks no film and no question, where the recording is of another drawing', async () => {
    personOnStage('changed')
    folderStandIn({ read: () => doorHandsOut(bytesOf(written(richTake()))) })
    await expect(filmOfKeptRecording(NAME, 'gif', ['pointer'])).rejects.toThrow(Object.assign(new Error(OF_ANOTHER_DRAWING), { status: 400 }))
    expect(asked).not.toHaveBeenCalled()
    expect(held.asked).toBe(0)
  })
})

