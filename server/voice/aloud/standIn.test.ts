import { describe, expect, it } from 'vitest'
import { startedStandIn } from '../testing/standInService'
import { MOST_CHARACTERS, VOICES } from '../testing/stand-in-speech.mjs'
import type { Sound } from './provider'

/** Every byte of a sound, read to its end. */
async function bytesOf(sound: Sound): Promise<Buffer> {
  const pieces: Uint8Array[] = []
  for await (const piece of sound.pieces) pieces.push(piece)
  return Buffer.concat(pieces)
}

describe('the speech service of the tests, on the stand-in', () => {
  it('is ready with its sign-in and not signed in without it', async () => {
    const { speech, provider } = await startedStandIn()
    expect(await provider.ready()).toBe(true)
    expect(await (await startedStandIn(undefined, 'another word')).provider.ready()).toBe('not-signed-in')
    expect(speech.asked).toEqual([{ door: '/stand-in/ready', voice: null, text: null, ended: false }])
  })

  it('answers its voices in two pages, the second by the word that the first handed out', async () => {
    const { speech, provider } = await startedStandIn()
    const first = await provider.voices()
    expect(first).toEqual({ voices: VOICES[0], next: 'page-2' })
    expect(await provider.voices('page-2')).toEqual({ voices: VOICES[1] })
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/voices', '/stand-in/voices?after=page-2'])
  })

  it('speaks a line as a quiet WAV that is made in code and comes in pieces', async () => {
    const { speech, provider } = await startedStandIn()
    speech.next({ pieces: 5 })
    const sound = await provider.speak('Add a gate after the builder.', 'calm', new AbortController().signal)
    if (typeof sound === 'string') throw new Error(sound)
    const wav = await bytesOf(sound)
    expect([sound.type, wav.length, wav.toString('latin1', 0, 4), wav.toString('latin1', 8, 12), wav.readUInt32LE(40)]).toEqual(['audio/wav', 44 + 5 * 320, 'RIFF', 'WAVE', 5 * 320])
    expect(wav.subarray(44).every((byte) => byte === 0)).toBe(true)
    expect(speech.asked).toEqual([{ door: '/stand-in/speak', voice: 'calm', text: 'Add a gate after the builder.', ended: false }])
  })

  it('answers each fault by its word, and nothing of what the stand-in said of it', async () => {
    const { speech, provider } = await startedStandIn(50)
    const speak = (text = 'A line.', voice = 'calm') => provider.speak(text, voice, new AbortController().signal)
    speech.next({ busy: true })
    expect(await speak()).toBe('busy')
    speech.next({ fail: 'the stand-in was told to fail' })
    expect(await speak()).toBe('failed')
    expect(await speak('A line.', 'nobody')).toBe('no-such-voice')
    expect(await speak('a'.repeat(MOST_CHARACTERS + 1))).toBe('too-long')
    speech.next({ redirect: `${speech.url}/stand-in/ready` })
    expect(await speak()).toBe('failed')
    speech.next({ silent: true })
    expect(await speak()).toBe('no-answer')
    speech.next({ busy: true })
    expect(await provider.ready()).toBe('busy')
    speech.next({ fail: 'the stand-in was told to fail' })
    expect(await provider.voices()).toBe('failed')
    expect(speech.asked).toHaveLength(8)
  })

  it('ends its request to the stand-in when the signal fires between two pieces', async () => {
    const { speech, provider } = await startedStandIn()
    speech.next({ pieces: 50, pauseMs: 100 })
    const cut = new AbortController()
    const sound = await provider.speak('A line.', 'bright', cut.signal)
    if (typeof sound === 'string') throw new Error(sound)
    const pieces = sound.pieces[Symbol.asyncIterator]()
    expect((await pieces.next()).done).toBe(false)
    cut.abort()
    await expect.poll(() => speech.asked[0].ended).toBe(true)
  })

  it('is told what to do next and lists what it was asked through doors of its own', async () => {
    const { speech, provider } = await startedStandIn()
    const told = await fetch(`${speech.url}/stand-in/next`, { method: 'POST', body: JSON.stringify({ busy: true }) })
    expect(await told.json()).toEqual({ waiting: 1 })
    expect(await provider.ready()).toBe('busy')
    expect(await (await fetch(`${speech.url}/stand-in/asked`)).json()).toEqual([{ door: '/stand-in/ready', voice: null, text: null, ended: false }])
    expect((await fetch(`${speech.url}/stand-in/elsewhere`)).status).toBe(404)
  })
})
