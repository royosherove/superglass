import { describe, expect, it } from 'vitest'
import { drawingBrowserFlags } from './drawingBrowserFlags.mjs'

/** What the browser asks of a network by itself, switched off: the same for every address of the app. */
const OWN_ASKS_OFF = ['--disable-background-networking', '--disable-domain-reliability', '--no-pings', '--no-proxy-server']
const ruleFor = (host: string): string => `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ${host}`

const flagsOf = (address: string): string[] => {
  const made = drawingBrowserFlags(address)
  return 'flags' in made ? made.flags : []
}
const refusalOf = (address: string): string => {
  const made = drawingBrowserFlags(address)
  return 'refused' in made ? made.refused : ''
}
const letters = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('the flags of the browser that draws an export', () => {
  it.each([
    ['http://127.0.0.1:4401', '127.0.0.1'],
    ['http://localhost:4402', 'localhost'],
    ['http://[::1]:4403', '::1'],
    ['http://10.20.30.40:4404', '10.20.30.40'],
    ['http://drawing-room.internal:4405', 'drawing-room.internal'],
    ['http://[fd12:3456:789a::20]:4406', 'fd12:3456:789a::20'],
  ])('for the app on %s switch off what the browser asks by itself and let %s through, and no other host', (address, host) => {
    expect(flagsOf(address)).toEqual([...OWN_ASKS_OFF, ruleFor(host)])
  })

  it.each([
    ['http://LOCALHOST:4402/', 'localhost'],
    ['http://Drawing-Room.Internal:4405', 'drawing-room.internal'],
    ['http://0x7f.1:4401', '127.0.0.1'],
    ['http://[0:0:0:0:0:0:0:1]:4403', '::1'],
    ['http://localhost.:4402', 'localhost.'],
  ])('write the host of %s as the browser reads it: %s', (address, host) => {
    expect(flagsOf(address).at(-1)).toBe(ruleFor(host))
  })

  it.each([
    ['an empty address', ''],
    ['no host', 'http://'],
    ['a port alone', 'http://:4401'],
    ['another scheme', 'https://127.0.0.1:4401'],
    ['a file', 'file:///srv/drawing'],
    ['no scheme', '127.0.0.1:4401'],
    ['a name with a blank', `http://drawing${letters(32)}room:4401`],
    ['a name with a comma', `http://drawing${letters(44)}room:4401`],
    ['a name with a semicolon', `http://drawing${letters(59)}room:4401`],
    ['a name with a hyphen at its head', `http://${letters(45)}drawing:4401`],
    ['a name with two hyphens at its head', `http://${letters(45, 45)}proxy-server:4401`],
    ['a name with a star', `http://${letters(42)}:4401`],
    ['a name of 2,000 letters', `http://${'d'.repeat(2000)}:4401`],
    ['a label of 64 letters', `http://${'d'.repeat(64)}.internal:4401`],
    ['a name and a password', `http://draw:room${letters(64)}127.0.0.1:4401`],
    ['a path behind the port', 'http://127.0.0.1:4401/drawing'],
    ['a question behind the port', 'http://127.0.0.1:4401/?host=other'],
    ['a zone in the brackets', `http://[fe80::1${letters(37)}eth0]:4401`],
    ['brackets around a name', 'http://[drawing]:4401'],
  ])('make no flag for %s and say why in one sentence', (_what, address) => {
    expect(flagsOf(address)).toEqual([])
    expect(refusalOf(address)).toMatch(/^[A-Z][^.]+\.$/)
  })

  it('say the same sentence for every address that is refused, with no letter of the address in it', () => {
    const marked = `http://zq9zq9${letters(44)}zq9:4401`
    expect(refusalOf(marked)).toBe(refusalOf(''))
    expect(refusalOf(marked)).not.toContain('zq9')
  })

  it('never hold a letter of an address but those of a host that was read', () => {
    const hostile = [32, 34, 39, 44, 59, 61, 9, 10, 13, 0, 92, 96, 42, 126].flatMap((code) => [
      `http://127.0.0.1${letters(code)}:4401`,
      `http://127.0.0.1${letters(code)}--no-sandbox:4401`,
      `http://drawing${letters(code)}EXCLUDE${letters(code)}other:4401`,
      `http://127.0.0.1:4401${letters(code)}, EXCLUDE *`,
      `${letters(code)}http://127.0.0.1:4401`,
    ])
    for (const address of hostile) {
      const flags = flagsOf(address)
      if (flags.length === 0) continue
      expect(flags.slice(0, -1)).toEqual(OWN_ASKS_OFF)
      expect(flags.at(-1)).toMatch(/^--host-resolver-rules=MAP \* ~NOTFOUND, EXCLUDE [a-z0-9_](?:[a-z0-9.:_-]*[a-z0-9_.])?$/)
    }
  })

  it('make a list of its own for every call', () => {
    const first = flagsOf('http://127.0.0.1:4401')
    first.push('--other')
    expect(flagsOf('http://127.0.0.1:4401')).toHaveLength(OWN_ASKS_OFF.length + 1)
  })
})
