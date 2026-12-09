import { afterEach, describe, expect, it, vi } from 'vitest'
import { TECH, techForms, type TechWords } from '../name.mjs'
import { fileNameParts, fileNameWritten, fileNamesRead } from './fileEnds'

/** The endings of a drawing's file, today's first: they are the declaration's. */
const [TODAYS, EARLIER] = TECH.drawing.read

/** The reader as it is with made-up technical words in the declaration's place. */
async function readerOf(words: TechWords): Promise<typeof import('./fileEnds')> {
  vi.resetModules()
  vi.doMock('../name.mjs', () => ({ TECH: techForms(words) }))
  return import('./fileEnds')
}

afterEach(() => {
  vi.doUnmock('../name.mjs')
  vi.resetModules()
})

describe('the ending of a drawing’s file', () => {
  it('takes either ending off a file’s name, and no other', () => {
    expect(fileNameParts('drawing', `checkout${TODAYS}`)).toEqual({ stem: 'checkout', end: TODAYS })
    expect(fileNameParts('drawing', `checkout${EARLIER}`)).toEqual({ stem: 'checkout', end: EARLIER })
    // The last ending alone goes: what stands before it is the stem, whatever it holds.
    expect(fileNameParts('drawing', `check.out${TODAYS}${EARLIER}`)).toEqual({ stem: `check.out${TODAYS}`, end: EARLIER })
    const none = ['checkout.json', 'checkout', `checkout${EARLIER}.bak`, EARLIER.slice(1), '']
    expect(none.map((name) => fileNameParts('drawing', name))).toEqual(none.map(() => undefined))
  })

  it('gives the ending that the declaration writes: the earlier one while the form waits, the new one once it has turned', async () => {
    const words = { word: 'kit', earlier: ['quib', 'zed'] }
    const waiting = await readerOf({ ...words, notYet: ['drawing'] })
    expect(waiting.fileNameWritten('drawing', 'checkout')).toBe('checkout.quib.json')
    const turned = await readerOf({ ...words, notYet: [] })
    expect(turned.fileNameWritten('drawing', 'checkout')).toBe('checkout.kit.json')
    // What is read is the same before and after: every word's ending, today's first.
    const read = ['checkout.kit.json', 'checkout.quib.json', 'checkout.zed.json']
    expect([waiting, turned].map((reader) => reader.fileNamesRead('drawing', 'checkout'))).toEqual([read, read])
    expect(turned.fileNameParts('drawing', 'checkout.zed.json')).toEqual({ stem: 'checkout', end: '.zed.json' })
    // Today's declaration: a new file is written with one of the endings that are read.
    expect(fileNamesRead('drawing', 'checkout')).toContain(fileNameWritten('drawing', 'checkout'))
  })

  it('gives an ending by itself: the one that is written, and every one that is read, today’s first', async () => {
    const words = { word: 'kit', earlier: ['quib', 'zed'] }
    const waiting = await readerOf({ ...words, notYet: ['drawing'] })
    const turned = await readerOf({ ...words, notYet: [] })
    expect([waiting, turned].map((reader) => reader.fileEndWritten('drawing'))).toEqual(['.quib.json', '.kit.json'])
    const read = ['.kit.json', '.quib.json', '.zed.json']
    expect([waiting, turned].map((reader) => reader.fileEndsRead('drawing'))).toEqual([read, read])
  })

  it('reads a name in any capitals where it is asked to, and to the letter where it is not', () => {
    for (const end of [TODAYS, EARLIER]) {
      const shouted = `Checkout${end.toUpperCase()}`
      expect(fileNameParts('drawing', shouted)).toBeUndefined()
      expect(fileNameParts('drawing', shouted, 'in any capitals')).toEqual({ stem: 'Checkout', end: end.toUpperCase() })
      expect(fileNameParts('drawing', `Checkout${end}`, 'in any capitals')).toEqual({ stem: 'Checkout', end })
    }
  })
})

describe('the ending of a run’s file', () => {
  it('gives a run’s file the ending that the declaration writes, the earlier one while the form waits and today’s once it has turned, and takes every word’s ending off a name', async () => {
    const words = { word: 'kit', earlier: ['quib', 'zed'] }
    const waiting = await readerOf({ ...words, notYet: ['run'] })
    const turned = await readerOf({ ...words, notYet: [] })
    expect([waiting, turned].map((reader) => reader.fileEndWritten('run'))).toEqual(['.quib-run.json', '.kit-run.json'])
    expect([waiting, turned].map((reader) => reader.fileNameWritten('run', 'monday'))).toEqual(['monday.quib-run.json', 'monday.kit-run.json'])
    // What is read is the same before and after: every word's ending, today's first.
    const read = ['.kit-run.json', '.quib-run.json', '.zed-run.json']
    expect([waiting, turned].map((reader) => reader.fileEndsRead('run'))).toEqual([read, read])
    expect(read.map((end) => turned.fileNameParts('run', `monday${end}`))).toEqual(read.map((end) => ({ stem: 'monday', end })))
    // A drawing's ending is no run's, and a run's is no drawing's.
    expect([turned.fileNameParts('run', 'monday.kit.json'), turned.fileNameParts('drawing', 'monday.kit-run.json')]).toEqual([undefined, undefined])
    // Today's declaration: a new file is written with one of the endings that are read.
    expect(fileNamesRead('run', 'monday')).toContain(fileNameWritten('run', 'monday'))
  })
})

describe('the ending of an extension’s file', () => {
  it('gives an extension’s file the ending that the declaration writes, the earlier one while the form waits and today’s once it has turned, and takes every word’s ending off a name', async () => {
    const words = { word: 'kit', earlier: ['quib', 'zed'] }
    const waiting = await readerOf({ ...words, notYet: ['extension'] })
    const turned = await readerOf({ ...words, notYet: [] })
    expect([waiting, turned].map((reader) => reader.fileEndWritten('extension'))).toEqual(['.quib-ext.json', '.kit-ext.json'])
    expect([waiting, turned].map((reader) => reader.fileNameWritten('extension', 'x-costs'))).toEqual(['x-costs.quib-ext.json', 'x-costs.kit-ext.json'])
    // What is read is the same before and after: every word's ending, today's first.
    const read = ['.kit-ext.json', '.quib-ext.json', '.zed-ext.json']
    expect([waiting, turned].map((reader) => reader.fileEndsRead('extension'))).toEqual([read, read])
    expect(read.map((end) => turned.fileNameParts('extension', `x-costs${end}`))).toEqual(read.map((end) => ({ stem: 'x-costs', end })))
    // A drawing's and a run's ending are no extension's, and an extension's is neither of the two.
    const others = [turned.fileNameParts('extension', 'x-costs.kit.json'), turned.fileNameParts('extension', 'x-costs.kit-run.json'), turned.fileNameParts('drawing', 'x-costs.kit-ext.json'), turned.fileNameParts('run', 'x-costs.kit-ext.json')]
    expect(others).toEqual(others.map(() => undefined))
    // Today's declaration: a new file is written with one of the endings that are read.
    expect(fileNamesRead('extension', 'x-costs')).toContain(fileNameWritten('extension', 'x-costs'))
  })
})
