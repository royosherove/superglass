import { describe, expect, it } from 'vitest'
import { LEFT_OUT } from '../../../src/voice/aloud/withoutSecrets'
import { startedStandIn } from '../testing/standInService'
import { MOST_CHARACTERS as STAND_IN_READS } from '../testing/stand-in-speech.mjs'
import { ownLine, service } from '../testing/voiceServer'
import { MOST_CHARACTERS } from './routes'

// Made up, and put together from two halves: no file of the repository holds a key of a true shape.
const STOPPED = `api_key: ${'qw12'}${'er34'}`
const KEY = [`${'-----BEGIN RSA PRIVATE'} ${'KEY-----'}`, `${'MIIEow'}${'made'}`, `${'-----END RSA PRIVATE'} ${'KEY-----'}`]

async function road() {
  const { speech, provider } = await startedStandIn()
  const url = await service({}, true, { providers: [provider] })
  const aloud = (text: string) =>
    fetch(`${url}/api/voice/aloud`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...ownLine(url) }, body: JSON.stringify({ provider: 'stand-in', voice: 'calm', text }) })
  return { speech, aloud }
}

describe('a line on its way to a speech service', () => {
  it('is handed on byte for byte where nothing in it looks like a secret', async () => {
    const { speech, aloud } = await road()
    const text = `First the builder.\r\nThen ${String.fromCodePoint(0x200b, 0x4f60, 0x597d)} the judge.\n`
    const read = await aloud(text)
    expect(read.status).toBe(200)
    await read.arrayBuffer()
    expect(speech.asked.map((one) => one.text)).toEqual([text])
  })

  it('goes without a line that looks like a secret: the service gets the other lines and one sentence, and no answer says which line it was', async () => {
    const { speech, aloud } = await road()
    const read = await aloud(`First the builder.\n${STOPPED}\nThen the judge.`)
    expect([read.status, read.headers.get('content-type')]).toEqual([200, 'audio/wav'])
    const all = [...read.headers].flat().join(' ') + Buffer.from(await read.arrayBuffer()).toString('latin1')
    for (const word of ['qw12', 'api_key', 'secret']) expect(all).not.toContain(word)
    expect(speech.asked.map((one) => one.text)).toEqual([`First the builder.\n${LEFT_OUT}\nThen the judge.`])
  })

  it('is the one sentence where a private key begins in it', async () => {
    const { speech, aloud } = await road()
    const read = await aloud(['Here it is.', ...KEY, 'Keep it.'].join('\n'))
    expect(read.status).toBe(200)
    await read.arrayBuffer()
    expect(speech.asked.map((one) => one.text)).toEqual([LEFT_OUT])
  })

  it('is never longer than the longest line once the sentence stands in it', async () => {
    const { speech, aloud } = await road()
    const words = Array.from({ length: 197 }, () => 'word').join(' ')
    const text = `${words}\ntoken: ${'qw12'}${'er34'}`
    expect([...text]).toHaveLength(MOST_CHARACTERS)
    // The stand-in reads fewer signs than the road hands on and says so: what it was asked is kept all the same.
    expect(STAND_IN_READS).toBeLessThan(MOST_CHARACTERS)
    const read = await aloud(text)
    await read.arrayBuffer()
    const asked = speech.asked.map((one) => one.text)[0] ?? ''
    expect([...asked].length).toBeLessThanOrEqual(MOST_CHARACTERS)
    expect(asked.endsWith(`word\n${LEFT_OUT}`)).toBe(true)
  })
})
