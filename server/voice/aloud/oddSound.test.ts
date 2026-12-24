import { describe, expect, it } from 'vitest'
import { rowClock } from '../testing/plainPage'
import { startedStandIn } from '../testing/standInService'
import { OWN_LIST, ownLine, service } from '../testing/voiceServer'
import { ANSWER_MS } from './ask'
import { FAULTS } from './provider'
import { LINE_MS, MOST_SOUND_BYTES } from './routes'
import type { After } from './routes'

const LINE = { provider: 'made', voice: 'calm', text: 'Name the last step of the story.' }
const FAILED = [502, FAULTS.failed.error]

/** The voice service handed the service of the tests and, under the name `made`, one that answers the sound of the row. */
async function road(sound: unknown, after?: After) {
  const { provider } = await startedStandIn()
  const url = await service({}, true, { providers: [{ ...provider, id: 'made', speak: () => Promise.resolve(sound as never) }, provider], after })
  const line = (to = 'made', signal?: AbortSignal) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'bench', ...ownLine(url) }, body: JSON.stringify({ ...LINE, provider: to }), signal })
  /** True where the next line of the same page is read by the service of the tests. */
  const readsOn = async () => (await line('stand-in')).status === 200
  /** The list of the services, as a second page asks for it. */
  const list = () => fetch(`${url}/api/voice/voices`, { headers: OWN_LIST })
  return { line, readsOn, list }
}

/** Three pieces of 300, 200 and 100 bytes, each filled with its own number. */
const pieces = () => [new Uint8Array(300).fill(1), new Uint8Array(200).fill(2), new Uint8Array(100).fill(3)]
const WHOLE = Buffer.concat(pieces())

type Step = Uint8Array | 'never' | 'no bytes'

/**
 * A sound that is walked by hand: each step is a piece, a piece that is no bytes, or a next that never settles.
 * It counts how often its walk was begun and how often it was told to end; `ends` stands where a walk has `return`.
 */
function walked(steps: unknown[], ends?: unknown) {
  const told = { begun: 0, ended: 0 }
  const walk = {
    next: (): Promise<IteratorResult<unknown>> => {
      const step = steps.shift()
      if (step === 'never') return new Promise(() => undefined)
      return Promise.resolve(step === undefined ? { done: true, value: undefined } : { done: false, value: step === 'no bytes' ? 'RIFF' : step })
    },
    return: ends ?? (() => (told.ended++, Promise.resolve({ done: true, value: undefined }))),
  }
  return { told, sound: { type: 'audio/wav', pieces: { [Symbol.asyncIterator]: () => (told.begun++, walk) } } }
}

/** A value that can be read once: a second reading throws. */
const readOnce = <T>(value: T) => {
  let read = 0
  return () => {
    if (read++ > 0) throw new Error('read twice')
    return value
  }
}

const thrown = (): never => {
  throw new Error('laid over')
}

const status = async (answer: Response) => [answer.status, Buffer.from(await answer.arrayBuffer())]
const said = async (answer: Response) => [answer.status, ((await answer.json()) as { error?: string }).error]
/** True where the page got no whole sound: its answer ended before its head came, or in the middle of the sound. */
const brokeOff = (answer: Promise<Response>) =>
  answer
    .then((one) => one.arrayBuffer())
    .then(
      () => false,
      () => true,
    )

describe('what a service hands as a sound', () => {
  it.each(['type', 'pieces'])('is read once: a sound whose %s cannot be read a second time is passed on whole', async (key) => {
    const { sound } = walked(pieces())
    const type = readOnce(sound.type)
    const walk = readOnce(sound.pieces)
    const { line, readsOn } = await road(key === 'type' ? { pieces: sound.pieces, get type() { return type() } } : { type: sound.type, get pieces() { return walk() } })
    expect(await status(await line())).toEqual([200, WHOLE])
    expect(await readsOn()).toBe(true)
  })

  it.each(['type', 'pieces'])('is a service that failed where its %s cannot be read at all', async (key) => {
    const { sound } = walked(pieces())
    const { line, readsOn } = await road(key === 'type' ? { pieces: sound.pieces, get type() { return thrown() } } : { type: sound.type, get pieces() { return thrown() } })
    expect(await said(await line())).toEqual(FAILED)
    expect(await readsOn()).toBe(true)
  })

  const laidOver: [string, PropertyDescriptorMap][] = [
    ['a subarray of its own that throws', { subarray: { value: thrown } }],
    ['a length of its own that says nought', { length: { get: () => 0 } }],
    ['a length of its own that says more than it holds', { length: { get: () => 4_000 } }],
    ['a length of its own that throws', { length: { get: thrown } }],
  ]
  it.each(laidOver.flatMap(([what, over]) => [0, 2].map((at): [string, string, PropertyDescriptorMap, number] => [what, at === 0 ? 'first' : 'last', over, at])))(
    'is passed on by the bytes that it holds: a piece with %s, as the %s piece',
    async (_what, _where, over, at) => {
      const three = pieces()
      Object.defineProperties(three[at], over)
      const { line, readsOn } = await road(walked(three).sound)
      expect(await status(await line())).toEqual([200, WHOLE])
      expect(await readsOn()).toBe(true)
    },
  )

  it('is a service that failed where its first piece cannot be read as bytes, and a sound that broke off where a later one cannot', async () => {
    const notBytes = () => new Proxy(new Uint8Array(300), {})
    const first = await road(walked([notBytes(), ...pieces()]).sound)
    expect(await said(await first.line())).toEqual(FAILED)
    expect(await first.readsOn()).toBe(true)
    const later = await road(walked([...pieces(), notBytes()]).sound)
    expect(await brokeOff(later.line())).toBe(true)
    expect(await later.readsOn()).toBe(true)
  })
})

describe('the walk of a sound', () => {
  it('is not told to end where it ended whole', async () => {
    const { told, sound } = walked(pieces())
    const { line } = await road(sound)
    expect(await status(await line())).toEqual([200, WHOLE])
    expect(told).toEqual({ begun: 1, ended: 0 })
  })

  it.each<[string, Step[], unknown]>([
    ['a first piece that is no bytes', ['no bytes'], FAILED],
    ['a later piece that is no bytes', [...pieces(), 'no bytes'], 'broke off'],
  ])('is told to end once where it has %s', async (_what, steps, answered) => {
    const { told, sound } = walked(steps)
    const { line, readsOn } = await road(sound)
    if (answered === 'broke off') expect(await brokeOff(line())).toBe(true)
    else expect(await said(await line())).toEqual(answered)
    await expect.poll(() => told).toEqual({ begun: 1, ended: 1 })
    expect(await readsOn()).toBe(true)
  })

  it.each<[string, Step[], unknown]>([
    ['its first piece', ['never'], [503, FAULTS['no-answer'].error]],
    ['a later piece', [...pieces(), 'never'], 'broke off'],
  ])('is told to end once where %s comes late', async (_what, steps, answered) => {
    const clock = rowClock()
    const { told, sound } = walked(steps)
    const { line, readsOn } = await road(sound, clock.after)
    const answer = line()
    // The wait for what the service answers was called off; the one that stands is the wait for the piece that does not come.
    await expect.poll(() => [told.begun, clock.standing(ANSWER_MS).length, steps.length]).toEqual([1, 1, 0])
    clock.standing(ANSWER_MS)[0].over()
    if (answered === 'broke off') expect(await brokeOff(answer)).toBe(true)
    else expect(await said(await answer)).toEqual(answered)
    await expect.poll(() => told).toEqual({ begun: 1, ended: 1 })
    expect(await readsOn()).toBe(true)
  })

  it('is told to end once where the page leaves, and where the bound of the whole line ends it', async () => {
    for (const leaves of ['the page', 'the bound']) {
      const clock = rowClock()
      const { told, sound } = walked([...pieces(), 'never'])
      const { line, readsOn } = await road(sound, clock.after)
      const cutIn = new AbortController()
      const answer = await line('made', cutIn.signal)
      expect(answer.status).toBe(200)
      await expect.poll(() => clock.standing(ANSWER_MS)).toHaveLength(1)
      if (leaves === 'the page') cutIn.abort()
      else clock.standing(LINE_MS)[0].over()
      await expect(answer.arrayBuffer()).rejects.toThrow()
      // The road looks again when the wait for the piece is over.
      clock.standing(ANSWER_MS)[0].over()
      await expect.poll(() => told, { message: leaves }).toEqual({ begun: 1, ended: 1 })
      expect(await readsOn()).toBe(true)
    }
  })

  it('is told to end once where its sound is cut at the most that a line may be', async () => {
    const megabyte = new Uint8Array(1024 * 1024)
    const { told, sound } = walked(Array.from({ length: 12 }, () => megabyte))
    const { line } = await road(sound)
    expect((await (await line()).arrayBuffer()).byteLength).toBe(MOST_SOUND_BYTES)
    await expect.poll(() => told).toEqual({ begun: 1, ended: 1 })
  })

  it.each<[string, unknown]>([
    ['throws', thrown],
    ['rejects', () => Promise.reject(new Error('laid over'))],
    ['never settles', () => new Promise(() => undefined)],
    ['is no function', 7],
  ])('changes no answer where its return %s', async (_what, ends) => {
    const { sound } = walked(['no bytes'], ends)
    const { line, readsOn } = await road(sound)
    expect(await said(await line())).toEqual(FAILED)
    expect(await readsOn()).toBe(true)
  })
})

/** A piece that holds no byte. */
const nought = () => new Uint8Array(0)
const A_HUNDRED_THOUSAND = 100_000

/**
 * A sound that hands pieces of nought bytes with no turn of the loop between them: `atLeast` of them, and more
 * until `enough` says so or they are `atMost`; then the pieces of `rest`, and its end. It counts those pieces,
 * the turns of the loop that came while it handed them (a chain of setImmediate of its own, which `atTurn` hears)
 * and how often it was begun and told to end; `over` is true once it said that it ended.
 */
function unbroken({ atLeast, atMost = atLeast, enough = () => true, begun = () => undefined, atTurn = () => undefined, rest = [] }: { atLeast: number; atMost?: number; enough?: () => boolean; begun?: () => void; atTurn?: (turn: number) => void; rest?: Uint8Array[] }) {
  const told = { begun: 0, ended: 0, nought: 0, turns: 0, over: false }
  let coming = true
  const turn = (): void => {
    if (!coming) return
    atTurn(++told.turns)
    setImmediate(turn)
  }
  const walk = {
    next: (): Promise<IteratorResult<Uint8Array>> => {
      coming &&= told.nought < atMost && (told.nought < atLeast || !enough())
      if (coming) told.nought++
      const piece = coming ? nought() : rest.shift()
      told.over = piece === undefined
      return Promise.resolve(piece === undefined ? { done: true, value: undefined } : { done: false, value: piece })
    },
    return: () => {
      told.ended++
      coming = false
      return Promise.resolve({ done: true, value: undefined })
    },
  }
  const begin = () => {
    told.begun++
    setImmediate(turn)
    begun()
    return walk
  }
  return { told, sound: { type: 'audio/wav', pieces: { [Symbol.asyncIterator]: begin } } }
}

describe('pieces of a sound that hold no byte', () => {
  it('each let the server turn: a hundred thousand with no turn between them, and a second page has its list before the sound ends', async () => {
    let listed: { status: number; over: boolean } | undefined
    let ask: () => Promise<Response> = () => Promise.reject(new Error('no road yet'))
    const second = () => void ask().then(({ status }) => (listed = { status, over: told.over }))
    const { told, sound } = unbroken({ atLeast: A_HUNDRED_THOUSAND, atMost: 10 * A_HUNDRED_THOUSAND, enough: () => listed !== undefined, begun: second, rest: pieces() })
    const { line, list } = await road(sound)
    ask = list
    expect(await status(await line())).toEqual([200, WHOLE])
    await expect.poll(() => listed).toBeDefined()
    expect(told.nought - told.turns).toBeLessThanOrEqual(1)
    expect(told.nought).toBeGreaterThanOrEqual(A_HUNDRED_THOUSAND)
    expect(listed).toEqual({ status: 200, over: false })
  })

  it('end with the bound of the whole line where it is over in the middle of them: the walk is told to end once and the place is free', async () => {
    const clock = rowClock()
    const { told, sound } = unbroken({ atLeast: A_HUNDRED_THOUSAND, atTurn: (turn) => void (turn === 1_000 && clock.standing(LINE_MS)[0].over()) })
    const { line, readsOn } = await road(sound, clock.after)
    const broke = await brokeOff(line())
    expect(told.nought).toBeLessThan(A_HUNDRED_THOUSAND)
    expect(broke).toBe(true)
    await expect.poll(() => [told.begun, told.ended, clock.standing(LINE_MS).length]).toEqual([1, 1, 0])
    expect(await readsOn()).toBe(true)
  })

  it('are left out of an honest sound, before its first true piece, between two and after the last: its true bytes alone, and its walk is not told to end', async () => {
    const [one, two, three] = pieces()
    const { told, sound } = walked([nought(), nought(), one, nought(), two, nought(), nought(), three, nought()])
    const { line } = await road(sound)
    const answer = await line()
    expect(answer.headers.get('content-type')).toBe('audio/wav')
    expect(await status(answer)).toEqual([200, WHOLE])
    expect(told).toEqual({ begun: 1, ended: 0 })
  })

  it('send no head of an answer: the head goes out when the first true byte is here', async () => {
    const [one, ...others] = pieces()
    let hand: (piece: Uint8Array) => void = () => undefined
    const steps: (Uint8Array | Promise<Uint8Array>)[] = [nought(), nought(), new Promise<Uint8Array>((done) => (hand = done)), ...others]
    let asked = 0
    const next = async (): Promise<IteratorResult<Uint8Array>> => {
      asked++
      const piece = await steps.shift()
      return piece === undefined ? { done: true, value: undefined } : { done: false, value: piece }
    }
    const { line, list } = await road({ type: 'audio/wav', pieces: { [Symbol.asyncIterator]: () => ({ next }) } })
    let head = false
    const answer = line().then((one) => ((head = true), one))
    await expect.poll(() => asked).toBe(3)
    // A whole answer of the same server to a second page: time enough for a head to arrive, were one sent.
    await (await list()).arrayBuffer()
    expect(head).toBe(false)
    hand(one)
    expect(await status(await answer)).toEqual([200, WHOLE])
  })
})
