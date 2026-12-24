import { afterEach, describe, expect, it, vi } from 'vitest'
import { READING_MOST_MS, readKept } from './takesKept'
import { answersAPage, doorHandsOut, doorRefuses, folderStandIn, neverAnswers } from './takesKeptTestkit'
import { TAKE_MOST_BYTES } from './takeWritten'
import { filmOf, refusal, richTake, written } from './takeWrittenTestkit'

const NAME = 'c'.repeat(32)
const bytesOf = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text)
const part = (length: number): Uint8Array<ArrayBuffer> => new Uint8Array(length).fill(32)

/** An answer of the door read that hands out its parts only as they are asked for, and says how many bytes it handed out and whether the rest was let go. */
function partByPart(parts: Array<Uint8Array<ArrayBuffer>>, said: string) {
  const seen = { handedOut: 0, letGo: false }
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>(
    {
      pull(stream) {
        const next = parts.shift()
        if (!next) return stream.close()
        seen.handedOut += next.length
        stream.enqueue(next)
      },
      cancel() {
        seen.letGo = true
      },
    },
    { highWaterMark: 0 },
  )
  return { seen, answer: () => new Response(body, { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': said } }) }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the reading of a kept take', () => {
  it('asks the door read once, by the name of the take and with no body, and answers the take that its bytes hold', async () => {
    const take = richTake()
    const folder = folderStandIn({ read: () => doorHandsOut(bytesOf(written(take))) })
    const answer = await readKept(NAME)
    expect(folder.asked.map((one) => [one.door, one.method, one.take, one.hasBody])).toEqual([['read', 'POST', NAME, false]])
    expect(answer !== null && 'take' in answer && filmOf(answer.take)).toEqual(filmOf(take))
  })

  it.each([
    ['more bytes than the heaviest take has', String(TAKE_MOST_BYTES + 1)],
    ['no byte', '0'],
    ['what is no whole number', '12e3'],
  ])('an answer that says %s is refused before one byte of it is taken', async (_kind, said) => {
    const { seen, answer } = partByPart([part(8)], said)
    folderStandIn({ read: answer })
    expect([await readKept(NAME), seen]).toEqual([{ why: 'failed', status: 200 }, { handedOut: 0, letGo: true }])
  })

  it('an answer that says no length, and one that is a page and no bytes to download, are refused', async () => {
    folderStandIn({ read: () => doorHandsOut(bytesOf(written(richTake())), null) })
    expect(await readKept(NAME)).toEqual({ why: 'failed', status: 200 })
    folderStandIn({ read: answersAPage })
    expect(await readKept(NAME)).toEqual({ why: 'failed', status: 200 })
  })

  it('counts the bytes as they come: where more come than the answer said, nothing past them is taken and no take is read', async () => {
    const { seen, answer } = partByPart([part(4), part(4), part(4)], '6')
    folderStandIn({ read: answer })
    expect([await readKept(NAME), seen]).toEqual([{ why: 'failed', status: 200 }, { handedOut: 8, letGo: true }])
  })

  it('fewer bytes than the answer said are no take', async () => {
    folderStandIn({ read: partByPart([part(4)], '6').answer })
    expect(await readKept(NAME)).toEqual({ why: 'failed', status: 200 })
  })

  it('bytes that are no recording, and bytes that are no text, answer the sentence of the reader', async () => {
    folderStandIn({ read: () => doorHandsOut(bytesOf('{"format":"a letter"}')) })
    expect(await readKept(NAME)).toEqual({ said: refusal('{"format":"a letter"}') })
    folderStandIn({ read: () => doorHandsOut(new Uint8Array([255, 254, 253])) })
    expect(await readKept(NAME)).toEqual({ said: refusal(new TextDecoder().decode(new Uint8Array([255, 254, 253]))) })
  })

  it('says of a refusal of the door what kind it is, and asks no door for a name that no recording bears', async () => {
    folderStandIn({ read: () => doorRefuses(404, 'no-take') })
    expect(await readKept(NAME)).toEqual({ why: 'no-take', status: 404 })
    folderStandIn({ read: () => doorRefuses(409, 'busy') })
    expect(await readKept(NAME)).toEqual({ why: 'failed', status: 409 })
    const folder = folderStandIn()
    expect([await readKept('../kiln'), folder.asked.length]).toEqual([{ why: 'no-take', status: 0 }, 0])
  })

  it('is ended by its signal, and by itself at its bound of time: it then answers null', async () => {
    folderStandIn({ read: neverAnswers })
    const ends = new AbortController()
    const ended = readKept(NAME, ends.signal)
    ends.abort()
    expect(await ended).toBeNull()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const late = readKept(NAME)
    await vi.advanceTimersByTimeAsync(READING_MOST_MS)
    expect(await late).toBeNull()
  })

  it('hands the bytes to one worker without a copy, which is ended at its answer, and reads the take from the bytes that the worker hands back; a worker that the signal overtakes is ended, and null is answered', async () => {
    const made: Array<{ sent: unknown[][]; ended: number; hears: Record<string, (event: unknown) => void> }> = []
    vi.stubGlobal(
      'Worker',
      class {
        readonly one = { sent: [] as unknown[][], ended: 0, hears: {} as Record<string, (event: unknown) => void> }
        constructor() {
          made.push(this.one)
        }
        addEventListener(kind: string, hears: (event: unknown) => void): void {
          this.one.hears[kind] = hears
        }
        postMessage(...sent: unknown[]): void {
          this.one.sent.push(sent)
        }
        terminate(): void {
          this.one.ended += 1
        }
      },
    )
    const take = richTake()
    const bytes = bytesOf(written(take))
    folderStandIn({ read: () => doorHandsOut(bytes) })
    const read = readKept(NAME)
    await vi.waitFor(() => expect(made.length).toBe(1))
    const [[message, transfer]] = made[0].sent as [[Uint8Array<ArrayBuffer>, unknown[]]]
    expect([message, transfer]).toEqual([bytes, [message.buffer]])
    made[0].hears.message({ data: { bytes: message } })
    const answer = await read
    expect(answer !== null && 'take' in answer && filmOf(answer.take)).toEqual(filmOf(take))

    const ends = new AbortController()
    const overtaken = readKept(NAME, ends.signal)
    await vi.waitFor(() => expect(made.length).toBe(2))
    ends.abort()
    expect([await overtaken, made.map((one) => one.ended)]).toEqual([null, [1, 1]])
  })
})
