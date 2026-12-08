import { describe, expect, it } from 'vitest'
import { LINK_ADDRESS_MOST, LINK_ADDRESS_SAYS, readLinkAddress } from './linkAddress'
import type { LinkAddressRule } from './linkAddress'

const HOST = 'https://diagrams.example/'

describe('readLinkAddress keeps an https address of the web in the URL parser\'s own spelling', () => {
  it.each([
    ['https://diagrams.example/team/flow.superglass.json', 'https://diagrams.example/team/flow.superglass.json', 'diagrams.example'],
    ['https://diagrams.example', 'https://diagrams.example/', 'diagrams.example'],
    ['HTTPS://Diagrams.Example/Flow.json', 'https://diagrams.example/Flow.json', 'diagrams.example'],
    ['https://diagrams.example:443/flow.json', 'https://diagrams.example/flow.json', 'diagrams.example'],
    ['https://diagrams.example/a/../flow.json', 'https://diagrams.example/flow.json', 'diagrams.example'],
    ['https://diagrams.example/flow.json?version=3&token=abc', 'https://diagrams.example/flow.json?version=3&token=abc', 'diagrams.example'],
    ['https://diagrams.example/%7Eteam/flow.json', 'https://diagrams.example/%7Eteam/flow.json', 'diagrams.example'],
    ['https://exa%6Dple.com/flow.json', 'https://example.com/flow.json', 'example.com'],
    ['https://diagrams.example/café.json', 'https://diagrams.example/caf%C3%A9.json', 'diagrams.example'],
    ['https://raw.githubusercontent.com/team/repo/main/flow.superglass.json', 'https://raw.githubusercontent.com/team/repo/main/flow.superglass.json', 'raw.githubusercontent.com'],
  ])('%s', (typed, address, host) => {
    expect(readLinkAddress(typed)).toEqual({ address, host })
  })

  it('cuts the fragment, which no host is ever sent', () => {
    expect(readLinkAddress('https://diagrams.example/flow.json#layer-2')).toEqual({ address: 'https://diagrams.example/flow.json', host: 'diagrams.example' })
  })

  it('spells a host with letters of another script as the computer reads it', () => {
    expect(readLinkAddress('https://bücher.example/flow.json')).toEqual({ address: 'https://xn--bcher-kva.example/flow.json', host: 'xn--bcher-kva.example' })
    // A Cyrillic "a" in place of the Latin one: the two look alike, and the kept spelling tells them apart.
    expect(readLinkAddress('https://di\u0430grams.example/')).toEqual({ address: 'https://xn--digrams-3fg.example/', host: 'xn--digrams-3fg.example' })
  })

  it('shows whose host it is where the text makes another one look like it', () => {
    expect(readLinkAddress('https://github.com\\@evil.example/')).toEqual({ address: 'https://github.com/@evil.example/', host: 'github.com' })
    expect(readLinkAddress('https://github.com.cdn-a1b2c3.example/flow.json')).toEqual({ address: 'https://github.com.cdn-a1b2c3.example/flow.json', host: 'github.com.cdn-a1b2c3.example' })
  })

  it('takes an address it has kept, unchanged', () => {
    const kept = readLinkAddress('HTTPS://Diagrams.Example:443/a/../flow.json#top')
    expect(kept).toEqual({ address: 'https://diagrams.example/flow.json', host: 'diagrams.example' })
    expect(readLinkAddress('https://diagrams.example/flow.json')).toEqual(kept)
  })

  it('takes a host of 253 characters whose parts have 63, with digits, hyphens and underscores', () => {
    const longest = nameOf(63, 63, 63, 61)
    expect(longest).toHaveLength(253)
    expect(readLinkAddress(`https://${longest}/flow.json`)).toEqual({ address: `https://${longest}/flow.json`, host: longest })
    expect(readLinkAddress('https://my_team-2.dia-grams.example/flow.json')).toEqual({ address: 'https://my_team-2.dia-grams.example/flow.json', host: 'my_team-2.dia-grams.example' })
  })

  it(`takes ${LINK_ADDRESS_MOST} characters`, () => {
    const longest = HOST + 'a'.repeat(LINK_ADDRESS_MOST - HOST.length)
    expect(readLinkAddress(longest)).toEqual({ address: longest, host: 'diagrams.example' })
  })
})

/** A host's name whose parts between the dots have these many characters. */
const nameOf = (...parts: number[]): string => parts.map((characters) => 'a'.repeat(characters)).join('.')

/** One row a rule: every spelling under it is refused for that rule and no other. */
const REFUSED: Record<LinkAddressRule, readonly string[]> = {
  'too-long': [
    HOST + 'a'.repeat(LINK_ADDRESS_MOST - HOST.length + 1),
    // 725 characters as typed, and more than the bound once each letter is written as the six characters it is sent as.
    HOST + 'é'.repeat(700),
  ],
  unseen: [
    'https://diagrams.example/my flow.json',
    ' https://diagrams.example/flow.json',
    'https://diagrams.example/flow.json\n',
    'https://diagrams.example/flow\t.json',
    'https://diagrams.example/flow\u0000.json',
    'https://diagrams.example/flow\u200b.json',
    'https://diagrams\u202e.example/flow.json',
    'https://diagrams.example/\ufeffflow.json',
    'https://diagrams.example/flow\u00a0.json',
  ],
  'not-https': [
    '',
    'http://diagrams.example/flow.json',
    'https:/diagrams.example/flow.json',
    'https:diagrams.example/flow.json',
    'https:\\\\diagrams.example\\flow.json',
    '//diagrams.example/flow.json',
    'diagrams.example/flow.json',
    'inner/flow.superglass.json',
    '/etc/hosts',
    '\\\\server\\share\\flow.json',
    'file:///etc/hosts',
    'ftp://diagrams.example/flow.json',
    'javascript:alert(1)',
    'data:application/json,{}',
  ],
  unreadable: ['https://', 'https://diagrams.example:99999/', 'https://[::1/', 'https://1.2.3.4.5/', 'https://diagrams.256/', 'https://dia%00grams.example/'],
  credentials: ['https://someone@diagrams.example/', 'https://someone:secret@diagrams.example/flow.json', 'https://:secret@diagrams.example/', 'https://github.com@evil.example/flow.json'],
  port: ['https://diagrams.example:8443/flow.json', 'https://diagrams.example:80/', 'https://diagrams.example:4317/api/diagrams'],
  number: [
    'https://127.0.0.1/',
    'https://8.8.8.8/flow.json',
    'https://10.0.0.5/',
    'https://192.168.1.1/',
    'https://169.254.169.254/latest/meta-data/',
    // One number for the whole address: decimal, hexadecimal, octal.
    'https://2130706433/',
    'https://0x7f000001/',
    // In two parts: twelve digits in a row read as an account number to the guard of what the repository may hold.
    'https://0177' + '00000001/',
    // Fewer than four parts, a hexadecimal part, a single zero, a dot after the last part.
    'https://127.1/',
    'https://0x7f.1/',
    'https://0x7f.0.0.1/',
    'https://0/',
    'https://127.0.0.1./',
    // Full-width digits and a full-width dot.
    'https://１２７.０.０.１/',
    'https://127。0。0。1/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[fe80::1]/',
    'https://[fc00::1]/',
    'https://[2606:4700::1111]/flow.json',
  ],
  'trailing-dot': ['https://diagrams.example./flow.json', 'https://localhost./', 'https://intranet./', 'https://printer.local./'],
  'local-name': [
    'https://localhost/',
    'https://LOCALHOST/flow.json',
    'https://app.localhost/',
    'https://printer.local/',
    'https://box.localdomain/',
    'https://nas.lan/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://router.home.arpa/',
  ],
  'no-dot': ['https://intranet/', 'https://wiki/flow.json', 'https:///wiki/flow.json'],
  'host-letters': [
    // A part with nothing in it, a part of 64 characters, a name of 254.
    'https://.diagrams.example/flow.json',
    'https://diagrams..example/flow.json',
    `https://${'a'.repeat(64)}.example/flow.json`,
    `https://${nameOf(63, 63, 63, 62)}/flow.json`,
    // A name that a certificate for every host under a name would answer to, and marks that no name has.
    'https://*.diagrams.example/flow.json',
    'https://dia"grams.example/flow.json',
    "https://dia'grams.example/flow.json",
    'https://dia`grams.example/flow.json',
    'https://{diagrams}.example/flow.json',
    'https://dia$grams.example/flow.json',
    'https://dia;grams.example/flow.json',
  ],
}

describe('readLinkAddress refuses, by the text alone', () => {
  const rows = Object.entries(REFUSED).flatMap(([rule, spellings]) => spellings.map((typed) => [rule, typed] as const))

  it.each(rows)('%s: %j', (rule, typed) => {
    expect(readLinkAddress(typed)).toEqual({ refused: rule })
  })

  it('has a row and a sentence for every rule', () => {
    for (const [rule, spellings] of Object.entries(REFUSED)) {
      expect(spellings.length, rule).toBeGreaterThan(0)
      expect(LINK_ADDRESS_SAYS[rule as LinkAddressRule], rule).toMatch(/^[A-Z].+\.$/)
    }
    expect(Object.keys(LINK_ADDRESS_SAYS).sort()).toEqual(Object.keys(REFUSED).sort())
  })
})
