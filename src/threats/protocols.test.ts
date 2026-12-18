import { describe, expect, it } from 'vitest'
import { ENCRYPTED, PLAIN, travelSaid } from './protocols'

describe('what the words on a flow say of how it travels', () => {
  it.each(['', '   ', '\n\t'])('nothing where the flow has no words (%j)', (label) => {
    expect(travelSaid(label)).toEqual({ says: 'nothing' })
  })

  it.each([
    ['HTTPS', 'HTTPS'],
    ['https', 'HTTPS'],
    ['orders over https', 'HTTPS'],
    ['orders\nHTTPS', 'HTTPS'],
    ['TLS 1.3', 'TLS'],
    ['mTLS', 'mTLS'],
    ['SSH', 'SSH'],
    ['SFTP upload', 'SFTP'],
    ['wss://shop', 'WSS'],
    ['HTTP/3', 'HTTP/3'],
  ])('%j names an encrypted protocol: %s', (label, word) => {
    expect(travelSaid(label)).toEqual({ says: 'encrypted', word })
  })

  it.each([
    ['HTTP', 'HTTP'],
    ['http://shop', 'HTTP'],
    ['HTTP/2', 'HTTP'],
    ['files by ftp', 'FTP'],
    ['telnet', 'Telnet'],
    ['WS', 'WS'],
  ])('%j names a protocol that is not encrypted: %s', (label, word) => {
    expect(travelSaid(label)).toEqual({ says: 'plain', word })
  })

  it('the encrypted word wins where a label holds both', () => {
    expect(travelSaid('HTTP/2 over TLS')).toEqual({ says: 'encrypted', word: 'TLS' })
    expect(travelSaid('TLS, then HTTP inside')).toEqual({ says: 'encrypted', word: 'TLS' })
  })

  it.each(['SQL queries', 'HTTPSERVER', 'shttp', 'WSDL', 'news', 'orders', 'ätls', 'tls2go'])('%j names no protocol of the tables: other words', (label) => {
    expect(travelSaid(label)).toEqual({ says: 'words' })
  })

  it('every word of the two tables is read as itself, in capitals and in small letters', () => {
    for (const word of ENCRYPTED) for (const typed of [word, word.toUpperCase(), word.toLowerCase()]) expect(travelSaid(typed)).toEqual({ says: 'encrypted', word })
    for (const word of PLAIN) for (const typed of [word, word.toUpperCase(), word.toLowerCase()]) expect(travelSaid(typed)).toEqual({ says: 'plain', word })
  })

  it('no word stands in both tables, whatever its capitals', () => {
    const small = (words: readonly string[]): string[] => words.map((word) => word.toLowerCase())
    expect(small(ENCRYPTED).filter((word) => small(PLAIN).includes(word))).toEqual([])
    expect(new Set(small([...ENCRYPTED, ...PLAIN])).size).toBe(ENCRYPTED.length + PLAIN.length)
  })
})
