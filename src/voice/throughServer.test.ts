import { describe, expect, it } from 'vitest'
import { CUT_MS, PAUSE_MS, SAMPLE_RATE, WAITING_AT_MOST } from './pause'
import type { HearingFault, RecogniserEvents } from './recogniser'
import { throughServer } from './throughServer'
import type { Heard, Microphone } from './throughServer'

/** A microphone a test speaks into, a server a test answers for, and a clock moved by hand. */
function setup() {
  let now = 0
  let frame: ((samples: Float32Array, rate: number) => void) | null = null
  let lost: (() => void) | null = null
  const waits: { then: () => void; ms: number }[] = []
  const asked: { bytes: number; answer: (heard: Heard) => void }[] = []
  const state = { cannot: null as HearingFault | null, opens: true as true | HearingFault, answers: true, closed: 0 }
  const microphone: Microphone = {
    cannot: () => state.cannot,
    async open(onFrame, onLost) {
      if (state.opens !== true) return state.opens
      frame = onFrame
      lost = onLost
      return () => void (state.closed += 1)
    },
  }
  const way = throughServer({
    microphone,
    server: { answers: async () => state.answers, hear: (wav) => new Promise<Heard>((answer) => asked.push({ bytes: wav.length, answer })) },
    now: () => now,
    later: (then, ms) => void waits.push({ then, ms }),
  })
  const told: string[] = []
  const events: RecogniserEvents = {
    onSoFar: (words) => told.push(`so far: ${words}`),
    onSettled: (words) => told.push(`settled: ${words}`),
    onLevel: () => {},
    onStretch: (news) => told.push(news),
    onFault: (fault) => told.push(`fault: ${fault}`),
    onEnd: () => told.push('end'),
  }
  /** Sound at this level for so long, in frames of 100 ms at 16 kHz. */
  const sound = (level: number, ms: number): void => {
    for (let t = 0; t < ms; t += 100) {
      now += 100
      frame?.(new Float32Array(SAMPLE_RATE / 10).fill(level), SAMPLE_RATE)
    }
  }
  /** One sentence: a second of speech and the pause that ends it. */
  const sentence = (): void => {
    sound(0.3, 1000)
    sound(0, PAUSE_MS + 100)
  }
  const tick = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }
  return { way, state, told, events, sound, sentence, asked, waits, tick, lose: () => lost?.() }
}

describe('Whisper through the app’s own server', () => {
  it('says where the sound goes and that words come only at a pause', () => {
    expect(setup().way.about).toEqual({ id: 'whisper', soundGoes: 'app-server', wordsAsSpoken: false })
  })

  it('asks whether anything can hear without opening a track', async () => {
    const { way, state } = setup()
    expect(await way.available()).toBe(true)
    state.answers = false
    expect(await way.available()).toBe('nothing-answers')
    state.cannot = 'no-secure-address'
    expect(await way.available()).toBe('no-secure-address')
  })

  it('hands a stretch over at the pause as one WAV with its lead-in, and settles its words', async () => {
    const { way, events, told, sound, asked, tick } = setup()
    way.start(events)
    await tick()
    sound(0, 2000)
    sound(0.3, 1000)
    expect(told).toEqual(['began'])
    sound(0, PAUSE_MS + 100)
    expect(told).toEqual(['began', 'writing'])
    // Three frames from before it (a quarter of a second, to the frame), a second of speech, and the pause.
    expect(asked.map((one) => one.bytes)).toEqual([44 + 2 * SAMPLE_RATE * (0.3 + 1 + PAUSE_MS / 1000)])
    asked[0].answer({ text: 'add a gate after the builder' })
    await tick()
    expect(told).toEqual(['began', 'writing', 'settled: add a gate after the builder'])
  })

  it('hands stretches over one at a time and in order, and drops a fourth that would wait', async () => {
    const { way, events, told, sentence, asked, tick } = setup()
    way.start(events)
    await tick()
    for (let i = 0; i < WAITING_AT_MOST + 2; i++) sentence()
    expect(asked.length).toBe(1)
    expect(told.filter((one) => one === 'began').length).toBe(5)
    expect(told.filter((one) => one === 'too-many').length).toBe(1)
    asked[0].answer({ text: 'one' })
    await tick()
    expect(asked.length).toBe(2)
    asked[1].answer({ text: 'two' })
    await tick()
    asked[2].answer({ text: 'three' })
    await tick()
    asked[3].answer({ text: 'four' })
    await tick()
    expect(told.filter((one) => one.startsWith('settled'))).toEqual(['settled: one', 'settled: two', 'settled: three', 'settled: four'])
    expect(asked.length).toBe(4)
  })

  it('hands a stretch the server asked to wait for once more after the wait, then drops it; listening goes on', async () => {
    const { way, events, told, sentence, asked, waits, tick, state } = setup()
    way.start(events)
    await tick()
    sentence()
    asked[0].answer({ wait: 700 })
    await tick()
    expect(waits.map((one) => one.ms)).toEqual([700])
    expect(asked.length).toBe(1)
    waits[0].then()
    await tick()
    expect(asked.length).toBe(2)
    asked[1].answer({ wait: 700 })
    await tick()
    expect(told).toEqual(['began', 'writing', 'refused'])
    sentence()
    asked[2].answer('refused')
    await tick()
    sentence()
    asked[3].answer({ text: 'still here' })
    await tick()
    expect(told.slice(3)).toEqual(['began', 'writing', 'refused', 'began', 'writing', 'settled: still here'])
    expect(state.closed).toBe(0)
  })

  it('cuts a stretch with no pause at 25 seconds and goes on in the same sample', async () => {
    const { way, events, told, sound, asked, tick } = setup()
    way.start(events)
    await tick()
    sound(0.3, 2 * CUT_MS + 1000)
    expect(told).toEqual(['began', 'writing', 'cut', 'began', 'too-loud', 'began'])
    expect(asked.map((one) => one.bytes)).toEqual([44 + 2 * SAMPLE_RATE * (CUT_MS / 1000 + 0.1)])
  })

  it('says when the quiet comes that a cut stretch waited for, and says no such thing of a stretch that was not cut', async () => {
    const { way, events, told, sound, tick } = setup()
    way.start(events)
    await tick()
    sound(0.3, CUT_MS + 1000)
    sound(0, PAUSE_MS + 100)
    expect(told.slice(0, 5)).toEqual(['began', 'writing', 'cut', 'began', 'paused'])
    sound(0.3, 1000)
    sound(0, PAUSE_MS + 100)
    expect(told.filter((one) => one === 'paused')).toHaveLength(1)
  })

  it('ends listening, with every track closed, when nothing answers and when the microphone is lost', async () => {
    const gone = setup()
    gone.way.start(gone.events)
    await gone.tick()
    gone.sentence()
    gone.asked[0].answer('nothing-answers')
    await gone.tick()
    expect(gone.told).toEqual(['began', 'writing', 'fault: nothing-answers', 'end'])
    expect(gone.state.closed).toBe(1)

    const lost = setup()
    lost.way.start(lost.events)
    await lost.tick()
    lost.lose()
    expect(lost.told).toEqual(['fault: no-leave', 'end'])

    const refused = setup()
    refused.state.opens = 'no-leave'
    refused.way.start(refused.events)
    await refused.tick()
    expect(refused.told).toEqual(['fault: no-leave', 'end'])
  })

  it('on stop closes the track at once, has what was said so far written down, and ends when its words have come', async () => {
    const { way, events, told, sound, asked, tick, state } = setup()
    way.start(events)
    await tick()
    sound(0.3, 1000)
    way.stop()
    expect(state.closed).toBe(1)
    // Sound that still arrives is not taken.
    sound(0.3, 500)
    await tick()
    expect(asked.length).toBe(1)
    expect(told).toEqual(['began', 'writing'])
    asked[0].answer({ text: 'so far' })
    await tick()
    expect(told).toEqual(['began', 'writing', 'settled: so far', 'end'])
    expect(state.closed).toBe(1)
  })

  it('on stop with nothing said ends at once', async () => {
    const { way, events, told, sound, asked, tick, state } = setup()
    way.start(events)
    await tick()
    sound(0, 500)
    way.stop()
    await tick()
    expect(told).toEqual(['end'])
    expect(asked.length).toBe(0)
    expect(state.closed).toBe(1)
  })

  it('on cancel closes every track, says the end once and drops an answer that comes after', async () => {
    const { way, events, told, sentence, asked, tick, state } = setup()
    way.start(events)
    await tick()
    sentence()
    way.cancel()
    asked[0].answer({ text: 'too late' })
    await tick()
    expect(told).toEqual(['began', 'writing', 'end'])
    expect(state.closed).toBe(1)
    way.cancel()
    expect(told.filter((one) => one === 'end').length).toBe(1)
  })
})
