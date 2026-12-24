import { afterEach, describe, expect, it, vi } from 'vitest'
import { HEAD_HEADER, HEAD_MOST_BYTES, HEAD_MOST_WRITTEN, NAME_MOST_LETTERS } from './keptTakeBounds'
import { TAKE_MOST_MS } from './take'
import { askForget, askKeep, askKeptList, bytesOfTake, folderAnswers, headOf, MOST_LISTED, takeWrittenAside } from './takesKept'
import { answersAPage, doorRefuses, doorSays, folderStandIn, neverAnswers, NO_FOLDER } from './takesKeptTestkit'
import { readTake } from './takeWritten'
import { filmOf, MADE, richTake } from './takeWrittenTestkit'

const weighs = (text: string): number => new TextEncoder().encode(text).length
const BYTES = new Uint8Array([123, 125])
const HEAD = headOf('Quarry', MADE, 1200)
const NAME = '0123456789abcdef0123456789abcdef'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the head that goes beside a take', () => {
  it('holds the name, the time as the server reads one and the length in whole milliseconds, and no other field', () => {
    expect(JSON.parse(headOf('Quarry', MADE, 1200.4))).toEqual({ name: 'Quarry', made: '2031-05-17T09:30:00.000Z', ms: 1200 })
  })

  it('says the longest take for a take that is a frame longer', () => {
    expect(JSON.parse(headOf('Quarry', MADE, TAKE_MOST_MS + 33)).ms).toBe(TAKE_MOST_MS)
  })

  it('cuts a name of 200 letters beyond the first plane to the letters that the server keeps, and fits', () => {
    const head = headOf(String.fromCodePoint(0x1f3d7).repeat(200), MADE, 1200)
    expect([Array.from(JSON.parse(head).name as string).length, weighs(head) <= HEAD_MOST_BYTES]).toEqual([NAME_MOST_LETTERS, true])
  })

  it('cuts a name of control letters, which JSON writes as six letters each, further until the head fits', () => {
    const head = headOf(String.fromCodePoint(1).repeat(200), MADE, 1200)
    const letters = (JSON.parse(head).name as string).length
    expect([weighs(head) <= HEAD_MOST_BYTES, letters > 60, letters < NAME_MOST_LETTERS]).toEqual([true, true, true])
    expect(weighs(headOf(String.fromCodePoint(1).repeat(letters + 1), MADE, 1200))).toBeLessThanOrEqual(HEAD_MOST_BYTES)
  })
})

describe('the doors of the folder of recordings', () => {
  it('one keep asks the door alone: the bytes under the type of bytes, the head in its header, and the answer is the name that the server gave', async () => {
    const folder = folderStandIn()
    expect(await askKeep(BYTES, HEAD)).toEqual({ take: '1'.padStart(32, '0') })
    expect(folder.asked).toEqual([{ door: 'keep', method: 'POST', behind: '', head: HEAD, take: null, type: 'application/octet-stream', bytes: BYTES, hasBody: true, keepalive: false }])
  })

  const code = (...codes: number[]): string => String.fromCodePoint(...codes)

  it.each([
    ['letters of other scripts', code(0x4e2d, 0x6587, 0x20, 0x5d0, 0x5d1, 0x20, 0x416, 0x3b1)],
    ['signs beyond the first plane', code(0x1f3d7, 0x20, 0x10348, 0x1f600)],
    ['one lone half', `Kiln ${code(0xd83d)} yard`],
    ['a quote', `Kiln ${code(0x22)}two${code(0x22)}`],
    ['a backward slash', `Kiln${code(0x5c)}yard`],
    ['the sign of percent', `50${code(0x25)} of ${code(0x25)}41`],
    ['a plus', `Kiln ${code(0x2b)} yard`],
    ['a comma', `Kiln${code(0x2c)} yard`],
    ['a tab and a line break', `Kiln${code(0x09)}and${code(0x0a)}yard`],
    ['200 letters beyond the first plane', code(0x1f3d7).repeat(200)],
  ])('the header of a keep holds the head of any name in the letters that a header takes, no longer than the server reads: %s', async (_what, name) => {
    folderStandIn()
    const sent = vi.spyOn(globalThis, 'fetch')
    const head = headOf(name, MADE, 1200)
    await askKeep(BYTES, head)
    const written = new Headers(sent.mock.calls[0][1]?.headers).get(HEAD_HEADER) ?? ''
    expect([/^[\w.!~*'()%-]+$/.test(written), written.length <= HEAD_MOST_WRITTEN, decodeURIComponent(written)]).toEqual([true, true, head])
  })

  it('a forget names the take in its address, sends no body and outlives the page that sent it', async () => {
    const folder = folderStandIn()
    const kept = await askKeep(BYTES, HEAD)
    const take = kept && 'take' in kept ? kept.take : ''
    expect(await askForget(take)).toEqual({ forgotten: true })
    expect([folder.at('forget'), folder.kept.size]).toEqual([[{ door: 'forget', method: 'POST', behind: `?take=${take}`, head: null, take, type: null, bytes: null, hasBody: false, keepalive: true }], 0])
  })

  it.each(NO_FOLDER)('no folder: %s', async (_kind, answer) => {
    folderStandIn({ keep: answer, forget: answer })
    expect([await askKeep(BYTES, HEAD), await askForget(NAME)]).toMatchObject([{ why: 'no-folder' }, { why: 'no-folder' }])
  })

  it.each([
    [507, 'full', 'full'],
    [413, 'take-too-large', 'too-large'],
    [507, 'cannot-keep', 'cannot-keep'],
    [404, 'no-take', 'no-take'],
    [500, 'not-removed', 'not-removed'],
    [409, 'busy', 'failed'],
    [400, 'bad-head', 'failed'],
    [500, 'failed', 'failed'],
  ])('a refusal of %i by the code %s is the kind %s with its status, and never a sentence', async (status, code, why) => {
    folderStandIn({ keep: () => doorRefuses(status, code) })
    expect(await askKeep(BYTES, HEAD)).toEqual({ why, status })
  })

  it('a yes that names the take in another form than the server gives, or another take than was asked, is no answer of the doors', async () => {
    folderStandIn({ keep: () => doorSays(201, { take: { take: NAME.slice(1) } }), forget: () => doorSays(200, { forgotten: NAME.replace('0', 'f') }) })
    expect([await askKeep(BYTES, HEAD), await askForget(NAME)]).toEqual([{ why: 'no-folder', status: 201 }, { why: 'no-folder', status: 200 }])
  })

  it.each([['../list'], [`${NAME}&take=${NAME}`], [NAME.toUpperCase()], [NAME.slice(1)], [`${NAME}\n`], ['']])('a forget of a name that the server gives no recording (%j) asks nothing', async (name) => {
    const folder = folderStandIn()
    expect([await askForget(name), folder.asked.length]).toEqual([{ why: 'no-take', status: 0 }, 0])
  })

  it('an asking that no answer comes to ends at its bound, by its signal: the list and a forget after ten seconds, a keep after sixty', async () => {
    vi.useFakeTimers()
    folderStandIn({ list: neverAnswers, forget: neverAnswers, keep: neverAnswers })
    const ended: string[] = []
    void askKeptList().then((answer) => ended.push(`list ${JSON.stringify(answer)}`))
    void askForget(NAME).then((answer) => ended.push(`forget ${JSON.stringify(answer)}`))
    void askKeep(BYTES, HEAD).then((answer) => ended.push(`keep ${JSON.stringify(answer)}`))
    await vi.advanceTimersByTimeAsync(9_999)
    expect(ended).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(ended).toEqual(['list {"why":"no-folder","status":0}', 'forget {"why":"no-folder","status":0}'])
    await vi.advanceTimersByTimeAsync(49_999)
    expect(ended.length).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(ended[2]).toBe('keep {"why":"no-folder","status":0}')
  })

  it('an asking that was answered leaves no clock behind', async () => {
    vi.useFakeTimers()
    folderStandIn()
    await askKeptList()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('an asking that its signal ended answers null and never rejects', async () => {
    folderStandIn()
    const ended = new AbortController()
    ended.abort()
    expect([await askKeep(BYTES, HEAD, ended.signal), await askForget(NAME, ended.signal)]).toEqual([null, null])
  })
})

describe('whether a folder of recordings answers this page', () => {
  it('is asked of the list once a page load, with no body, and the yes is remembered', async () => {
    const folder = folderStandIn()
    expect([await folderAnswers(), await folderAnswers(), folder.asked.map((one) => [one.door, one.hasBody])]).toEqual([true, true, [['list', false]]])
  })

  it('two that ask at once are one asking', async () => {
    const folder = folderStandIn()
    expect([await Promise.all([folderAnswers(), folderAnswers()]), folder.asked.length]).toEqual([[true, true], 1])
  })

  it.each([
    ['a page for any address', answersAPage],
    ['405 with no code of the doors', () => new Response('', { status: 405 })],
    ['404 with no code of the doors', () => doorSays(404, { error: 'Not found' })],
    ['a yes that is not of the form of the doors', () => doorSays(200, { ok: true })],
    ['a server that does not take the page for its own', () => doorRefuses(403, 'recordings-needs-the-app')],
  ])('the no of %s is remembered: one asking', async (_kind, list) => {
    const folder = folderStandIn({ list })
    expect([await folderAnswers(), await folderAnswers(), folder.asked.length]).toEqual([false, false, 1])
  })

  it.each([
    ['is busy', () => doorRefuses(503, 'busy')],
    ['failed', () => doorRefuses(500, 'failed')],
  ])('a server of the app that %s has answered: yes', async (_kind, list) => {
    folderStandIn({ list })
    expect(await folderAnswers()).toBe(true)
  })

  it('where no answer came at all nothing is remembered: no, and the next asking asks again', async () => {
    const folder = folderStandIn({ list: () => Promise.reject(new TypeError('Failed to fetch')) })
    expect([await folderAnswers(), await folderAnswers(), folder.asked.length]).toEqual([false, false, 2])
  })
})

describe('the bytes of a take', () => {
  it('read back, show the same film', () => {
    const take = richTake()
    const bytes = bytesOfTake({ take, made: MADE })
    const read = readTake(new TextDecoder().decode(bytes as Uint8Array))
    expect(read.ok && filmOf(read.take)).toEqual(filmOf(take))
  })

  it('are written here where this realm makes no worker', async () => {
    const take = richTake()
    expect(await takeWrittenAside({ take, made: MADE })).toEqual(bytesOfTake({ take, made: MADE }))
  })

  it('are written by one worker a take, which is sent the take and ended at its answer; a worker that fails writes nothing', async () => {
    const made: Array<{ sent: unknown[]; ended: number; hears: Record<string, (event: unknown) => void> }> = []
    vi.stubGlobal(
      'Worker',
      class {
        readonly one = { sent: [] as unknown[], ended: 0, hears: {} as Record<string, (event: unknown) => void> }
        constructor() {
          made.push(this.one)
        }
        addEventListener(kind: string, hears: (event: unknown) => void): void {
          this.one.hears[kind] = hears
        }
        postMessage(message: unknown): void {
          this.one.sent.push(message)
        }
        terminate(): void {
          this.one.ended += 1
        }
      },
    )
    const asked = { take: richTake(), made: MADE }
    const written = takeWrittenAside(asked)
    made[0].hears.message({ data: BYTES })
    const failed = takeWrittenAside(asked)
    made[1].hears.error({})
    expect([await written, await failed]).toEqual([BYTES, { why: '' }])
    expect(made.map((one) => [one.sent, one.ended])).toEqual([[[asked], 1], [[asked], 1]])
  })
})

describe('the list of the kept takes, which may be the text of a stranger', () => {
  const hex = (n: number): string => n.toString(16).padStart(32, '0')
  const row = (n: number, more: Record<string, unknown> = {}) => ({ take: hex(n), name: `Kiln ${n}`, made: `2031-05-1${n % 10}T09:30:00.000Z`, ms: 1000 * n, bytes: 2048, ...more })
  const listed = async (takes: unknown, more: Record<string, unknown> = {}) => {
    const folder = folderStandIn({ list: () => doorSays(200, { takes, passedOver: 0, more: false, ...more }) })
    return { answer: await askKeptList(), folder }
  }

  it('is asked with no body, and reads three takes in the order in which the server says them', async () => {
    const { answer, folder } = await listed([row(7), row(5), row(3)])
    expect(folder.asked).toEqual([{ door: 'list', method: 'POST', behind: '', head: null, take: null, type: null, bytes: null, hasBody: false, keepalive: false }])
    expect(answer).toEqual({
      takes: [7, 5, 3].map((n) => ({ take: hex(n), name: `Kiln ${n}`, made: Date.UTC(2031, 4, 10 + n, 9, 30), ms: 1000 * n })),
      passedOver: 0,
      more: false,
    })
  })

  it('keeps a name of markup as the text it is, takes the letters out that turn the reading order or part lines, and cuts a name of 300 letters to the 80 of a head', async () => {
    const markup = String.fromCodePoint(60, 105, 109, 103, 32, 115, 114, 99, 61, 120, 62)
    const turning = [0x202a, 0x202e, 0x2066, 0x2069, 0x200e, 0x200f, 0x061c, 0x2028, 0x2029].map((mark) => `a${String.fromCodePoint(mark)}`).join('')
    const { answer } = await listed([row(1, { name: markup }), row(2, { name: turning }), row(3, { name: 'k'.repeat(300) }), row(4, { name: String.fromCodePoint(0x202e) })])
    expect(answer && 'takes' in answer && answer.takes.map((take) => take.name)).toEqual([markup, 'aaaaaaaaa', 'k'.repeat(NAME_MOST_LETTERS), ''])
  })

  it('shows no day for a day that no month has, or a time that is written in another form, and keeps the row', async () => {
    const { answer } = await listed([row(1, { made: '2031-02-31T09:30:00.000Z' }), row(2, { made: 'yesterday' }), row(3, { made: 17 })])
    expect(answer && 'takes' in answer && answer.takes.map((take) => take.made)).toEqual([null, null, null])
  })

  it('drops a row whose take is not named as the server names one, whose length or weight is no whole number inside its bounds, or that is no row', async () => {
    const strange = [row(1, { take: hex(1).slice(1) }), row(2, { take: hex(2).toUpperCase().replace('2', 'G') }), row(3, { ms: -1 }), row(4, { ms: 1.5 }), row(5, { ms: TAKE_MOST_MS + 1 }), row(6, { bytes: -1 }), row(7, { bytes: 51 * 1024 * 1024 }), row(8, { name: 8 }), null, 'a row', row(9)]
    const { answer } = await listed(strange)
    expect(answer && 'takes' in answer && answer.takes.map((take) => take.take)).toEqual([hex(9)])
  })

  it('cuts a list of 2,000 rows to the hundred that the folder keeps and says that there is more; what was passed over is a whole number or none', async () => {
    const { answer } = await listed(Array.from({ length: 2000 }, (_, n) => row(n + 1)), { passedOver: 4 })
    expect(answer && 'takes' in answer && [answer.takes.length, answer.more, answer.passedOver]).toEqual([MOST_LISTED, true, 4])
    expect((await listed([], { passedOver: -3, more: 'yes' })).answer).toEqual({ takes: [], passedOver: 0, more: false })
  })

  it('a yes with no rows in a list is no answer of the doors', async () => {
    expect((await listed({ 0: row(1) })).answer).toEqual({ why: 'no-folder', status: 200 })
  })
})
