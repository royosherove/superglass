import { describe, expect, it, vi } from 'vitest'
import { startedStandIn } from '../testing/standInService'
import { SIGN_IN } from '../testing/stand-in-speech.mjs'
import { askOnly, jsonWithin, MOST_PAGE_BYTES } from './ask'
import { FAULTS } from './provider'

/** The sign that ends a name and a password in an address. */
const AT = String.fromCodePoint(64)

/** The wrapped function of a row that must make no request. */
const neverCalled = () => vi.fn<typeof fetch>(async () => new Response('asked'))

describe('ask, the one function that makes a request of a speech service', () => {
  it('asks a place of its list and hands back the answer as it came', async () => {
    const { speech, ask } = await startedStandIn()
    const answer = await ask(`${speech.url}/stand-in/ready`, { headers: { Authorization: SIGN_IN } })
    expect(typeof answer === 'string' ? answer : [answer.status, await answer.json()]).toEqual([200, { ready: true }])
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/ready'])
  })

  it('asks a place whose port is the usual one of its scheme where the address names no port', async () => {
    const wrapped = neverCalled()
    const ask = askOnly([{ host: 'speech.invalid', port: 443 }], 1000, wrapped)
    expect(await ask('http://speech.invalid/speak')).toBe('failed')
    expect(wrapped).not.toHaveBeenCalled()
    expect(typeof (await ask('https://speech.invalid/speak'))).toBe('object')
    expect(wrapped).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['another host', 'http://speech.invalid:8766/speak'],
    ['another port', 'http://127.0.0.1:8767/speak'],
    ['no port where the place has one of its own', 'http://127.0.0.1/speak'],
    ['a name of the same machine', 'http://localhost:8766/speak'],
    ['a short spelling of the same machine', 'http://127.1:8766/speak'],
    ['a decimal spelling of the same machine', 'http://2130706433:8766/speak'],
    ['the address of every interface', 'http://0.0.0.0:8766/speak'],
    ['the same machine in version 6', 'http://[::1]:8766/speak'],
    ['a scheme in upper case', 'HTTP://127.0.0.1:8766/speak'],
    ['a name and a password before the host', `http://name:word${AT}127.0.0.1:8766/speak`],
    ['the place written after a name', `http://127.0.0.1:8766${AT}speech.invalid/speak`],
    ['a scheme that is neither http nor https', 'ftp://127.0.0.1:8766/speak'],
    ['a file', 'file:///127.0.0.1:8766/speak'],
    ['an address with a space before it', ' http://127.0.0.1:8766/speak'],
    ['no address at all', ''],
  ])('refuses %s before any request is made', async (_what, url) => {
    const wrapped = neverCalled()
    const ask = askOnly([{ host: '127.0.0.1', port: 8766 }], 1000, wrapped)
    expect(await ask(url, { method: 'POST', body: 'a line' })).toBe('failed')
    expect(wrapped).not.toHaveBeenCalled()
  })

  it('follows no redirect: the place it is sent on to is never asked', async () => {
    const { speech, ask } = await startedStandIn()
    speech.next({ redirect: `${speech.url}/stand-in/voices` })
    expect(await ask(`${speech.url}/stand-in/ready`, { headers: { Authorization: SIGN_IN } })).toBe('failed')
    expect(speech.asked.map(({ door }) => door)).toEqual(['/stand-in/ready'])
  })

  it('gives up where no answer begins within its bound, and where nothing listens', async () => {
    const { speech, ask } = await startedStandIn(50)
    speech.next({ silent: true })
    expect(await ask(`${speech.url}/stand-in/ready`, { headers: { Authorization: SIGN_IN } })).toBe('no-answer')
    await expect.poll(() => speech.asked[0].ended).toBe(true)
    await speech.close()
    expect(await ask(`${speech.url}/stand-in/ready`)).toBe('no-answer')
  })

  it('ends its request when the signal of its caller fires', async () => {
    const { speech, ask } = await startedStandIn()
    speech.next({ silent: true })
    const caller = new AbortController()
    const answer = ask(`${speech.url}/stand-in/ready`, { headers: { Authorization: SIGN_IN }, signal: caller.signal })
    await expect.poll(() => speech.asked.length).toBe(1)
    caller.abort()
    expect(await answer).toBe('failed')
    await expect.poll(() => speech.asked[0].ended).toBe(true)
  })

  it('bounds the wait for an answer to begin, not the sound that follows it', async () => {
    const { speech, ask } = await startedStandIn(1000)
    speech.next({ pieces: 4, pauseMs: 400 })
    const answer = await ask(`${speech.url}/stand-in/speak`, { method: 'POST', headers: { Authorization: SIGN_IN }, body: JSON.stringify({ voice: 'calm', text: 'A line.' }) })
    expect(typeof answer === 'string' ? answer : (await answer.arrayBuffer()).byteLength).toBe(44 + 4 * 320)
  })
})

describe('jsonWithin, the one reader of an answer that is read whole', () => {
  /** An answer whose body comes in pieces of the letter a for as long as it is pulled, and what was pulled of it. */
  function pulled(pieceBytes: number) {
    const seen = { bytes: 0, cancelled: false }
    const body = new ReadableStream<Uint8Array>(
      {
        pull(to) {
          seen.bytes += pieceBytes
          to.enqueue(new Uint8Array(pieceBytes).fill(97))
        },
        cancel() {
          seen.cancelled = true
        },
      },
      { highWaterMark: 0 },
    )
    return { seen, answer: new Response(body) }
  }

  it('answers the JSON of a body within the bound, and of one that is exactly the bound', async () => {
    const page = { voices: [{ id: 'bright', name: 'Bright', language: 'en-GB' }], next: 'page-2' }
    const text = JSON.stringify(page)
    expect(await jsonWithin(new Response(text), MOST_PAGE_BYTES)).toEqual(page)
    expect(await jsonWithin(new Response(text), text.length)).toEqual(page)
    expect(MOST_PAGE_BYTES).toBe(2 * 1024 * 1024)
  })

  it('reads no more of a body over the bound than the bound and one piece, cancels the rest and answers failed', async () => {
    const piece = 64 * 1024
    const { seen, answer } = pulled(piece)
    expect(await jsonWithin(answer, 1_000_000)).toBe('failed')
    expect(seen.bytes).toBeGreaterThan(1_000_000)
    expect(seen.bytes).toBeLessThanOrEqual(1_000_000 + piece)
    expect(seen.cancelled).toBe(true)
    expect(await jsonWithin(new Response('[1,2]'), 4)).toBe('failed')
  })

  it('answers failed for what is no JSON, for an answer with no body and for a body that breaks off', async () => {
    expect(await jsonWithin(new Response('{"voices":'), 100)).toBe('failed')
    expect(await jsonWithin(new Response(null), 100)).toBe('failed')
    const broken = new ReadableStream<Uint8Array>({ pull: (to) => to.error(new Error('broke off')) })
    expect(await jsonWithin(new Response(broken), 100)).toBe('failed')
  })

  it('answers failed for a body that is a text, the word of a fault too: a fault is said by the code of a service', async () => {
    const texts = [...Object.keys(FAULTS), 'whispered', '']
    expect(texts).toHaveLength(8)
    for (const text of texts) expect(await jsonWithin(new Response(JSON.stringify(text)), 100), text).toBe('failed')
    expect(await jsonWithin(new Response('{"voices":"busy"}'), 100)).toEqual({ voices: 'busy' })
  })
})
