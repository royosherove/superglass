import { describe, expect, it, vi } from 'vitest'
import { fetchedVoice, MOST_SOUND_BYTES } from './fetchedVoice'
import type { Sounder } from './fetchedVoice'
import { createPlayer, longestMs } from './player'
import type { LineNews, Speaker } from './player'

const LINE = 'Added Gate after Builder.'
const SOUND = Uint8Array.from([73, 68, 51, 4, 0, 0, 0, 0])

const answerOf = (body: BodyInit | null, type: string | null = 'audio/mpeg', status = 200, more: Record<string, string> = {}): Response =>
  new Response(body, { status, headers: { ...(type === null ? {} : { 'content-type': type }), ...more } })

/** A sounder that makes no sound: what it was handed, and its sound is ended by the row. */
function standInSounder(): Sounder & { played: number[][]; bounds: number[]; silenced: number; ends(news: 'ended' | 'refused' | 'failed'): void } {
  let tells: ((news: 'ended' | 'refused' | 'failed') => void) | null = null
  const sounder = {
    played: [] as number[][],
    bounds: [] as number[],
    silenced: 0,
    play(sound: ArrayBuffer, tell: (news: 'ended' | 'refused' | 'failed') => void, longest: number) {
      sounder.played.push([...new Uint8Array(sound)])
      sounder.bounds.push(longest)
      tells = tell
    },
    silence() {
      sounder.silenced++
      tells = null
    },
    ends: (news: 'ended' | 'refused' | 'failed') => tells?.(news),
  }
  return sounder
}

/** A door that the row answers itself: each asking with its line, its signal and the way to answer it. */
function standInDoor(): { ask(line: string, signal: AbortSignal): Promise<Response>; asked: { line: string; signal: AbortSignal; answer(response: Response): void; breaks(): void }[] } {
  const asked: ReturnType<typeof standInDoor>['asked'] = []
  return {
    asked,
    ask: (line, signal) =>
      new Promise((answer, breaks) => {
        asked.push({ line, signal, answer, breaks: () => breaks(new Error('no answer')) })
      }),
  }
}

function service() {
  const door = standInDoor()
  const sounder = standInSounder()
  const told: LineNews[] = []
  const voice = fetchedVoice({ ask: door.ask, sounder })
  return { door, sounder, told, voice, speak: (line = LINE) => voice.speak(line, (news) => told.push(news)) }
}

describe('a line read by a speech service that the server asks', () => {
  it('is asked once, told as begun the moment it is asked, and played whole when its sound has come', async () => {
    const { door, sounder, told, speak } = service()
    expect(speak()).toBe(true)
    expect([door.asked.map((one) => one.line), told, sounder.played]).toEqual([[LINE], ['began'], []])
    door.asked[0].answer(answerOf(SOUND))
    await vi.waitFor(() => expect(sounder.played).toEqual([[...SOUND]]))
    sounder.ends('ended')
    expect([door.asked.length, told]).toEqual([1, ['began', 'ended']])
  })

  it.each(['audio/mpeg', 'audio/wav', 'Audio/MPEG; charset=binary'])('takes a sound of the type %s', async (type) => {
    const { door, sounder, speak } = service()
    speak()
    door.asked[0].answer(answerOf(SOUND, type))
    await vi.waitFor(() => expect(sounder.played.length).toBe(1))
  })

  it('is silent at once: silence ends the request and the sound in the same turn, and a sound that comes late is not played', async () => {
    const { door, sounder, told, voice, speak } = service()
    speak()
    const before = sounder.silenced
    voice.silence()
    expect([door.asked[0].signal.aborted, sounder.silenced - before]).toEqual([true, 1])
    door.asked[0].answer(answerOf(SOUND))
    speak('Then the judge.')
    door.asked[1].answer(answerOf(Uint8Array.from([1, 2, 3])))
    await vi.waitFor(() => expect(sounder.played).toEqual([[1, 2, 3]]))
    voice.silence()
    sounder.ends('ended')
    expect([door.asked[1].signal.aborted, told]).toEqual([true, ['began', 'began']])
  })

  it('ends the request of the line before it when a new line is spoken', () => {
    const { door, speak } = service()
    speak()
    speak('Then the judge.')
    expect(door.asked.map((one) => one.signal.aborted)).toEqual([true, false])
  })

  const TOO_MANY = new ReadableStream<Uint8Array>({
    pull(stream) {
      stream.enqueue(new Uint8Array(1024 * 1024))
    },
  })
  const BREAKS_OFF = new ReadableStream<Uint8Array>({
    start(stream) {
      stream.enqueue(SOUND)
      stream.error(new Error('cut'))
    },
  })

  it.each<[string, () => Response]>([
    ['the server knows no such route (404)', () => answerOf('Not found', 'text/plain', 404)],
    ['the line is too long for the server (413)', () => answerOf(SOUND, 'audio/mpeg', 413)],
    ['the server has had its lines of the minute (429)', () => answerOf('{"error":"wait"}', 'application/json', 429)],
    ['the service failed (502)', () => answerOf('{"error":"x"}', 'application/json', 502)],
    ['the server has no service (503)', () => answerOf('', 'application/json', 503)],
    ['the answer is a page', () => answerOf('<p>sound</p>', 'text/html')],
    ['the answer is a sound of another type', () => answerOf(SOUND, 'audio/ogg')],
    ['the answer names no type', () => answerOf(SOUND, null)],
    ['the answer has no body', () => answerOf(null)],
    ['the answer is an empty sound', () => answerOf(new Uint8Array(0))],
    ['the answer says that it is longer than the bound', () => answerOf(SOUND, 'audio/mpeg', 200, { 'content-length': String(MOST_SOUND_BYTES + 1) })],
    ['the answer is longer than the bound and does not say so', () => answerOf(TOO_MANY)],
    ['the sound breaks off', () => answerOf(BREAKS_OFF)],
  ])('is told as failed and plays nothing where %s', async (_name, answer) => {
    const { door, sounder, told, speak } = service()
    speak()
    door.asked[0].answer(answer())
    await vi.waitFor(() => expect(told).toEqual(['began', 'failed']))
    expect(sounder.played).toEqual([])
  })

  it('is told as failed where the server does not answer at all', async () => {
    const { door, told, speak } = service()
    speak()
    door.asked[0].breaks()
    await vi.waitFor(() => expect(told).toEqual(['began', 'failed']))
  })

  it.each(['refused', 'failed'] as const)('is told as %s where the page does not play its sound so', async (news) => {
    const { door, sounder, told, speak } = service()
    speak()
    door.asked[0].answer(answerOf(SOUND))
    await vi.waitFor(() => expect(sounder.played.length).toBe(1))
    sounder.ends(news)
    expect(told).toEqual(['began', news])
  })

  it('hands the sounder the longest that the player lets the line last: a sound that is longer is not played', async () => {
    const { door, sounder, speak } = service()
    speak()
    door.asked[0].answer(answerOf(SOUND))
    await vi.waitFor(() => expect(sounder.played.length).toBe(1))
    expect(sounder.bounds).toEqual([longestMs(LINE)])
  })

  it('bounds its sound at the 8 MB that the server passes on', () => {
    expect(MOST_SOUND_BYTES).toBe(8 * 1024 * 1024)
  })
})

describe('the one player with the voice of the computer and a voice that is fetched', () => {
  /** A voice of the computer that never ends a line by itself. */
  function ownVoice(): Speaker & { silenced: number } {
    const own = { silenced: 0, hasVoice: () => true, speak: (_line: string, tell: (news: LineNews) => void) => (tell('began'), true), silence: () => void own.silenced++ }
    return own
  }

  function one() {
    const own = ownVoice()
    const fetched = service()
    const timers: { fn(): void; ms: number }[] = []
    const player = createPlayer({ speaker: own, setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: (handle) => void (timers[(handle as number) - 1].ms = -1) })
    return { own, fetched, timers, player }
  }

  it('silences a line of the computer for a line of the service, and the other way round', () => {
    const { own, fetched, player } = one()
    const told: string[] = []
    player.say('One.', (news) => told.push(`own ${news}`))
    player.say(LINE, (news) => told.push(`fetched ${news}`), fetched.voice)
    expect([own.silenced, told]).toEqual([1, ['own began', 'own ended', 'fetched began']])
    player.say('Two.', (news) => told.push(`own ${news}`))
    expect([fetched.door.asked[0].signal.aborted, told.slice(3)]).toEqual([true, ['fetched ended', 'own began']])
  })

  it('stops a line of the service: its request is ended and it is told as ended', () => {
    const { own, fetched, player } = one()
    const told: LineNews[] = []
    player.say(LINE, (news) => told.push(news), fetched.voice)
    player.stop()
    expect([fetched.door.asked[0].signal.aborted, told, own.silenced]).toEqual([true, ['began', 'ended'], 0])
  })

  it('tells a line whose sound never comes as failed at the bound of a line that began when it was asked, and ends its request', () => {
    const { fetched, timers, player } = one()
    const told: LineNews[] = []
    player.say(LINE, (news) => told.push(news), fetched.voice)
    const bound = timers.filter((timer) => timer.ms >= 0)
    expect(bound.map((timer) => timer.ms)).toEqual([longestMs(LINE)])
    bound[0].fn()
    expect([fetched.door.asked[0].signal.aborted, told]).toEqual([true, ['began', 'failed']])
  })

  it('tells a line of the voice of the computer that never ends as ended at that bound, as before', () => {
    const { own, timers, player } = one()
    const told: LineNews[] = []
    player.say(LINE, (news) => told.push(news))
    const bound = timers.filter((timer) => timer.ms >= 0)
    expect(bound.map((timer) => timer.ms)).toEqual([longestMs(LINE)])
    bound[0].fn()
    expect([own.silenced, told]).toEqual([1, ['began', 'ended']])
  })

  it('answers for the voice of the computer alone whether it can speak', () => {
    const { own, player } = one()
    own.hasVoice = () => false
    expect(player.canSpeak()).toBe(false)
  })
})
