import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelPicture } from './index'
import type { Answer, Ask, NotSealed } from './jobs'
import { MODEL_LIMITS, NAME_CUT } from './limits'
import { writeStored } from './stored'

/** A made-up worker: it keeps what it is sent, and answers when a case says so. */
class FakeWorker {
  static made: FakeWorker[] = []
  static refuse = false
  static deaf = false
  sent: Ask[] = []
  ended = 0
  private listeners: Record<string, Array<(event: { data?: Answer | NotSealed }) => void>> = { message: [], error: [] }

  constructor() {
    if (FakeWorker.refuse) throw new Error('no worker can be made here')
    FakeWorker.made.push(this)
  }

  addEventListener(type: string, listener: (event: { data?: Answer | NotSealed }) => void): void {
    this.listeners[type].push(listener)
  }

  postMessage(ask: Ask): void {
    if (FakeWorker.deaf) throw new Error('this cannot cross')
    this.sent.push(ask)
  }

  terminate(): void {
    this.ended++
  }

  answer(answer: Answer | NotSealed): void {
    for (const listener of this.listeners.message) listener({ data: answer })
  }

  fail(): void {
    for (const listener of this.listeners.error) listener({})
  }
}

/** A good form of one triangle, which says the file had this many. */
const form = (had = 1): Uint8Array => writeStored({ corners: Uint16Array.of(0, 0, 0, 65535, 0, 0, 0, 65535, 0), box: [1, 0.001, 1], had })
const picture = (width = 2, height = 3): ModelPicture => ({ width, height, rgba: new Uint8ClampedArray(4 * width * height), seen: 'front' })
const file = new Blob(['a file of a person'])
const reader = vi.fn()

let client: typeof import('./client')
const worker = (at = 0): FakeWorker => FakeWorker.made[at]

beforeEach(async () => {
  vi.useFakeTimers()
  vi.stubGlobal('Worker', FakeWorker)
  FakeWorker.made = []
  FakeWorker.refuse = false
  FakeWorker.deaf = false
  reader.mockReset()
  vi.resetModules()
  vi.doMock('./stl', () => ({ readStl: reader }))
  client = await import('./client')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.doUnmock('./stl')
})

describe('a file is read in the worker', () => {
  it('which is made at the first ask, and answers with the stored form', async () => {
    expect(FakeWorker.made).toHaveLength(0)
    const read = client.askToRead(file)
    expect(worker().sent).toEqual([{ n: 1, ask: 'read', file }])
    const stored = form()
    worker().answer({ n: 1, ask: 'read', stored })
    expect(await read).toEqual({ ok: true, stored, triangles: 1, had: 1, box: [1, Math.fround(0.001), 1], plain: true })
  })

  it('what is said of the model is read from the form itself', async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', stored: form(5000) })
    expect(await read).toMatchObject({ ok: true, triangles: 1, had: 5000 })
  })

  it('bytes that come back and are no form have failed', async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', stored: form().subarray(0, 40) })
    expect(await read).toEqual({ ok: false, why: 'failed' })
  })

  it("a refusal comes through with the file's count", async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', why: 'too-many', had: 3_100_000 })
    expect(await read).toEqual({ ok: false, why: 'too-many', had: 3_100_000 })
  })
})

describe('the files that came beside a file', () => {
  const beside = [
    { name: 'part.mtl', file: new Blob(['a']) },
    { name: 'notes.pdf', file: new Blob(['b']) },
  ]

  it('are sent with it, and what the worker made of them comes back: with a model', async () => {
    const read = client.askToRead(file, undefined, beside)
    expect(worker().sent).toEqual([{ n: 1, ask: 'read', file, beside }])
    worker().answer({ n: 1, ask: 'read', stored: form(), took: [0], missed: ['other.mtl'] })
    expect(await read).toMatchObject({ ok: true, triangles: 1, took: [0], missed: ['other.mtl'] })
  })

  it('and with a refusal', async () => {
    const read = client.askToRead(file, undefined, beside)
    worker().answer({ n: 1, ask: 'read', why: 'empty', missed: ['part.bin'] })
    expect(await read).toEqual({ ok: false, why: 'empty', missed: ['part.bin'] })
  })

  it('and a name that two of the files have, apart from one that none has: each list is held as the other is', async () => {
    const read = client.askToRead(file, undefined, beside)
    worker().answer({ n: 1, ask: 'read', why: 'named-twice', twice: ['part.bin', 'a\nb.bin'], missed: ['other.bin'] })
    expect(await read).toEqual({ ok: false, why: 'named-twice', twice: ['part.bin'], missed: ['other.bin'] })
  })

  it.each([
    ['a place that is not in the list that was sent', { took: [2, -1, 1.5, '0', 1] }, { took: [1] }],
    ['places that are no list', { took: 'all of them' }, {}],
    ['a place said more than once', { took: [0, 0, 0, 1, 1] }, { took: [0, 1] }],
    ['a name longer than a name is said', { missed: ['m'.repeat(61), 'm'.repeat(60)] }, { missed: ['m'.repeat(60)] }],
    [
      'a name with the sign of one that was cut anywhere but at its head, or with more letters after the sign than a name is said',
      { missed: [`m${NAME_CUT}.mtl`, `${NAME_CUT}${NAME_CUT}m.mtl`, `${NAME_CUT}${'m'.repeat(61)}`, `${NAME_CUT}${'m'.repeat(60)}`] },
      { missed: [`${NAME_CUT}${'m'.repeat(60)}`] },
    ],
    ['a name with a sign that is not printed', { missed: ['a\u202eb.mtl', 'a\nb.mtl', 'pi\u00e8ce.mtl', 7, 'good.mtl'] }, { missed: ['good.mtl'] }],
    ['a name of no letter, alone or after the sign of one that was cut', { missed: ['', NAME_CUT, 'good.mtl'], twice: [NAME_CUT, ''] }, { missed: ['good.mtl'] }],
    ['more names than are said', { missed: Array.from({ length: 20 }, (_, n) => `${n}.mtl`) }, { missed: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `${n}.mtl`) }],
  ])('%s is not handed on', async (_, said, told) => {
    const read = client.askToRead(file, undefined, beside)
    worker().answer({ n: 1, ask: 'read', why: 'empty', ...said } as unknown as Answer)
    expect(await read).toEqual({ ok: false, why: 'empty', ...told })
  })

  it('nothing is said of them where the file came alone, whatever the worker says', async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', why: 'empty', took: [0] })
    expect(await read).toEqual({ ok: false, why: 'empty' })
  })

  it.each([
    ['a word that is no refusal', { why: 'because', had: 3 }, { ok: false, why: 'failed' }],
    ['a refusal that is no word', { why: { any: 'thing' } }, { ok: false, why: 'failed' }],
    ['a count that is no number', { why: 'too-many', had: 'not a number' }, { ok: false, why: 'too-many' }],
    ['a count under nought', { why: 'too-many', had: -1 }, { ok: false, why: 'too-many' }],
    ['a count that is no whole number', { why: 'too-fine', had: 2.5 }, { ok: false, why: 'too-fine' }],
  ])('%s is not handed on', async (_, said, told) => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', ...said } as unknown as Answer)
    expect(await read).toEqual(told)
  })

  it('an answer that cannot even be read has failed, and the ask that waits goes to the worker', async () => {
    const read = client.askToRead(file)
    const next = client.askToRead(file)
    const torn = {
      n: 1,
      ask: 'read',
      get why(): never {
        throw new Error('this cannot be read')
      },
    }
    worker().answer(torn as unknown as Answer)
    expect(await read).toEqual({ ok: false, why: 'failed' })
    expect(worker().sent).toHaveLength(2)
    worker().answer({ n: 2, ask: 'read', why: 'empty' })
    expect(await next).toEqual({ ok: false, why: 'empty' })
  })

  it('an answer under another number is thrown away', async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 99, ask: 'read', why: 'empty' })
    worker().answer({ n: 1, ask: 'read', why: 'not-finite' })
    expect(await read).toEqual({ ok: false, why: 'not-finite' })
  })
})

describe('a file that takes too long ends the worker', () => {
  it('once, at its clock and not before, and the answer is too slow', async () => {
    const read = client.askToRead(file)
    await vi.advanceTimersByTimeAsync(1000 * MODEL_LIMITS.secondsToRead - 1)
    expect(worker().ended).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(await read).toEqual({ ok: false, why: 'too-slow' })
    expect(worker().ended).toBe(1)
  })

  it('and the next file gets a worker of its own', async () => {
    void client.askToRead(file)
    await vi.advanceTimersByTimeAsync(1000 * MODEL_LIMITS.secondsToRead)
    const read = client.askToRead(file)
    expect(FakeWorker.made).toHaveLength(2)
    worker(1).answer({ n: 2, ask: 'read', why: 'empty' })
    expect(await read).toEqual({ ok: false, why: 'empty' })
    expect(worker(1).ended).toBe(0)
  })

  it('an answer in time stops the clock', async () => {
    const read = client.askToRead(file)
    worker().answer({ n: 1, ask: 'read', why: 'empty' })
    await read
    await vi.advanceTimersByTimeAsync(1000 * MODEL_LIMITS.secondsToRead)
    expect(worker().ended).toBe(0)
  })
})

describe('where there is no worker nothing is read', () => {
  it('no Worker in the realm: the answer is no worker, and the reader is not called', async () => {
    vi.stubGlobal('Worker', undefined)
    expect(await client.askToRead(file)).toEqual({ ok: false, why: 'no-worker' })
    expect(await client.askForPicture(form())).toBeNull()
    expect(reader).not.toHaveBeenCalled()
  })

  it('a Worker that cannot be made: the same', async () => {
    FakeWorker.refuse = true
    expect(await client.askToRead(file)).toEqual({ ok: false, why: 'no-worker' })
    expect(await client.askForPicture(form())).toBeNull()
    expect(reader).not.toHaveBeenCalled()
  })

  it('a worker that says it could not close its roads reads nothing: it is ended, the answer is no worker, and so it is for the next file', async () => {
    const read = client.askToRead(file)
    const next = client.askToRead(file)
    worker().answer('not-sealed')
    expect(worker().ended).toBe(1)
    expect(await read).toEqual({ ok: false, why: 'no-worker' })
    worker(1).answer('not-sealed')
    expect(await next).toEqual({ ok: false, why: 'no-worker' })
    expect(reader).not.toHaveBeenCalled()
  })

  it('a worker that fails has failed, is ended, and the next file gets another', async () => {
    const read = client.askToRead(file)
    worker().fail()
    expect(await read).toEqual({ ok: false, why: 'failed' })
    expect(worker().ended).toBe(1)
    void client.askToRead(file)
    expect(FakeWorker.made).toHaveLength(2)
  })

  it('a file that cannot be sent has failed', async () => {
    FakeWorker.deaf = true
    expect(await client.askToRead(file)).toEqual({ ok: false, why: 'failed' })
  })
})

describe('the worker has one ask at a time', () => {
  it("and a person's file goes before a picture that waits", async () => {
    const first = client.askForPicture(form())
    const waits = client.askForPicture(form(2))
    const read = client.askToRead(file)
    expect(worker().sent.map((ask) => ask.ask)).toEqual(['picture'])
    worker().answer({ n: 1, ask: 'picture', picture: picture() })
    await first
    expect(worker().sent.map((ask) => ask.ask)).toEqual(['picture', 'read'])
    worker().answer({ n: 2, ask: 'read', why: 'empty' })
    await read
    expect(worker().sent.map((ask) => ask.ask)).toEqual(['picture', 'read', 'picture'])
    worker().answer({ n: 3, ask: 'picture', picture: null })
    expect(await waits).toBeNull()
    expect(FakeWorker.made).toHaveLength(1)
  })
})

describe('an ask can be let go', () => {
  it('before it is made: nothing is sent', async () => {
    const stop = new AbortController()
    stop.abort()
    expect(await client.askToRead(file, stop.signal)).toEqual({ ok: false, why: 'stopped' })
    expect(FakeWorker.made).toHaveLength(0)
  })

  it('while it waits: it leaves the line and is never sent', async () => {
    const stop = new AbortController()
    void client.askToRead(file)
    const waits = client.askToRead(file, stop.signal)
    stop.abort()
    expect(await waits).toEqual({ ok: false, why: 'stopped' })
    worker().answer({ n: 1, ask: 'read', why: 'empty' })
    expect(worker().sent).toHaveLength(1)
    expect(worker().ended).toBe(0)
  })

  it('while the worker has it: the worker is ended, and the next ask gets another', async () => {
    const stop = new AbortController()
    const read = client.askToRead(file, stop.signal)
    const next = client.askToRead(file)
    stop.abort()
    expect(await read).toEqual({ ok: false, why: 'stopped' })
    expect(worker().ended).toBe(1)
    expect(worker(1).sent).toEqual([{ n: 2, ask: 'read', file }])
    worker(1).answer({ n: 2, ask: 'read', why: 'empty' })
    expect(await next).toEqual({ ok: false, why: 'empty' })
  })
})

describe('a signal that lives longer than its ask', () => {
  it('keeps no hold of an ask that has ended', async () => {
    const stop = new AbortController()
    const [listens, forgets] = [vi.spyOn(stop.signal, 'addEventListener'), vi.spyOn(stop.signal, 'removeEventListener')]
    const read = client.askToRead(file, stop.signal)
    worker().answer({ n: 1, ask: 'read', why: 'empty' })
    await read
    expect(listens).toHaveBeenCalledTimes(1)
    expect(forgets).toHaveBeenCalledWith('abort', listens.mock.calls[0][1])
  })
})

describe('the picture of a stored form', () => {
  it('comes through where it is what a picture must be', async () => {
    const stored = form()
    const asked = client.askForPicture(stored)
    expect(worker().sent).toEqual([{ n: 1, ask: 'picture', stored }])
    const painted = picture()
    worker().answer({ n: 1, ask: 'picture', picture: painted })
    expect(await asked).toEqual(painted)
  })

  it.each([
    ['is not as long as its sides say', { ...picture(), rgba: new Uint8ClampedArray(20) }],
    ['is wider than a picture is', picture(MODEL_LIMITS.pictureSide + 1, 1)],
    ['has a side of nothing', picture(0, 3)],
    ['says it is seen from somewhere else', { ...picture(), seen: 'below' } as unknown as ModelPicture],
  ])('is none where what comes back %s', async (_, painted) => {
    const asked = client.askForPicture(form())
    worker().answer({ n: 1, ask: 'picture', picture: painted })
    expect(await asked).toBeNull()
  })

  it.each([[undefined], [5], ['a picture']])('is none where what comes back is %s, which is no picture at all, and the next ask goes on', async (painted) => {
    const asked = client.askForPicture(form())
    void client.askForPicture(form(2))
    worker().answer({ n: 1, ask: 'picture', picture: painted } as unknown as Answer)
    expect(await asked).toBeNull()
    expect(worker().sent).toHaveLength(2)
  })

  it('is none, and nothing is sent, of bytes as long as no form is', async () => {
    expect(await client.askForPicture(new Uint8Array(33))).toBeNull()
    expect(FakeWorker.made).toHaveLength(0)
  })

  it('has a clock of its own: past it the worker is ended and there is no picture', async () => {
    const asked = client.askForPicture(form())
    await vi.advanceTimersByTimeAsync(1000 * MODEL_LIMITS.secondsToPaint)
    expect(await asked).toBeNull()
    expect(worker().ended).toBe(1)
  })
})
