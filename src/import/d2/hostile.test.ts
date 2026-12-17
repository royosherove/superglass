import { describe, expect, it } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../../testing/time'
import { IMPORT_LIMITS } from '../limits'
import { D2_LIMITS } from './limits'
import { Walk } from './walk'
import { atEveryBound, bytesOf, drawing, labels, readBytes, refusal } from './testing/d2'

const MEGABYTE = IMPORT_LIMITS.megabyte

describe('a hostile D2 file', () => {
  it('ends a text of braces that never close at the depth that is read, however long it is', async () => {
    expect(await refusal('a: {'.repeat(IMPORT_LIMITS.depth))).toEqual({ kind: 'damaged' })
    expect(await refusal('a: {'.repeat(IMPORT_LIMITS.depth + 1))).toEqual({ kind: 'tooDeep' })
    expect(await readBytes(bytesOf('a: {'.repeat(MEGABYTE)))).toEqual({ refused: { kind: 'tooDeep' } })
    expect(await refusal(`a: ${'['.repeat(IMPORT_LIMITS.depth + 1)}`)).toEqual({ kind: 'tooDeep' })
  })

  it('reads the braces of four megabytes in entries that count with the depth that is read, not with the bytes', () => {
    const walk = new Walk('a: {'.repeat(MEGABYTE))
    expect(() => walk.to(Number.MAX_SAFE_INTEGER)).toThrow()
    expect(walk.things).toHaveLength(IMPORT_LIMITS.depth + 2)
    expect(walk.at).toBeLessThanOrEqual(4 * (IMPORT_LIMITS.depth + 1))
  })

  it('makes nothing of one key of a million dots, and keeps no step of it past the most that a key has', async () => {
    const walk = new Walk(`${'a.'.repeat(1_000_000)}a\nb`)
    walk.to(Number.MAX_SAFE_INTEGER)
    expect(walk.things).toHaveLength(2)
    expect(await drawing(`${'a.'.repeat(1_000_000)}a\nb -> ${'c.'.repeat(1_000_000)}c\nd`)).toMatchObject({ shapes: [{ label: 'd' }], connectors: [], leftOut: { notRead: 2 } })
    expect(await refusal(`${'a.'.repeat(D2_LIMITS.steps)}a`)).toEqual({ kind: 'nothingDrawn' })
    expect((await drawing(`${'a.'.repeat(D2_LIMITS.steps - 1)}a`)).zones).toHaveLength(D2_LIMITS.steps - 1)
  })

  it('does not read an entry with a step that is longer than a step may be', async () => {
    expect(labels(await drawing(`${'k'.repeat(D2_LIMITS.step)}\n${'j'.repeat(D2_LIMITS.step + 1)} -> a\nb`))).toEqual(['k'.repeat(D2_LIMITS.step), 'b'])
  })

  it('takes keys that are names of what every object has as shapes like any other', async () => {
    const drawn = await drawing('__proto__ -> constructor: toString\nhasOwnProperty.__proto__.valueOf\nprototype: { __proto__: null }')
    expect(labels(drawn)).toEqual(['__proto__', 'constructor', 'valueOf', 'prototype'])
    expect(drawn.zones.map((zone) => zone.label)).toEqual(['hasOwnProperty', '__proto__'])
    expect(drawn.leftOut).toEqual({ removed: 1 })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('refuses a file that names more keys or connections than are read, before it makes them', async () => {
    const many = Array.from({ length: 500_000 }, (_, nth) => nth.toString(36)).join(';')
    expect(await refusal(many)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal(`a${' -> a'.repeat(D2_LIMITS.named + 1)}`)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal(`${'a -> a\n'.repeat(D2_LIMITS.named)}a -> a`)).toEqual({ kind: 'own', key: 'pastReading' })
    expect(await refusal('a -> a\n'.repeat(D2_LIMITS.named))).toMatchObject({ kind: 'tooMany', shapes: 1, connectors: D2_LIMITS.named })
  })

  it('counts the same key a million times as one shape', async () => {
    expect(await drawing('a;'.repeat(1_000_000))).toMatchObject({ shapes: [{ label: 'a' }], leftOut: {} })
  })

  it('keeps of all the labels of a file no more than a diagram keeps, and cuts no sign in two', async () => {
    const long = 'x'.repeat(IMPORT_LIMITS.labelCharacters + 50)
    const drawn = await drawing(Array.from({ length: 120 }, (_, nth) => `k${nth}: ${long}`).join('\n'))
    expect(drawn.shapes.map((shape) => shape.label.length).reduce((sum, length) => sum + length, 0)).toBe(IMPORT_LIMITS.labelCharactersInAll)
    expect(drawn.shapes[99]?.label).toHaveLength(IMPORT_LIMITS.labelCharacters)
    expect(drawn.shapes[100]?.label).toBe('')
    const sign = String.fromCodePoint(0x1f600)
    const cut = (await drawing(`a: ${'x'.repeat(IMPORT_LIMITS.labelCharacters - 1)}${sign}`)).shapes[0]?.label ?? ''
    expect(cut).toBe('x'.repeat(IMPORT_LIMITS.labelCharacters - 1))
  })

  it('finds a quote, a comment and a block string that never close in a megabyte by one search', async () => {
    expect(await refusal(`a: "${'x'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`"""${'x\n'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`a: |md ${'x '.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(await refusal(`a: ${'|'.repeat(MEGABYTE)}`)).toEqual({ kind: 'damaged' })
    expect(labels(await drawing(`a: ${'${'.repeat(100_000)}\nb`))).toHaveLength(2)
  })

  it('walks twice the entries in twice the steps: a key is looked up once where it is named', () => {
    const lookups = (shapes: number): number => {
      const walk = new Walk(atEveryBound(shapes))
      walk.to(Number.MAX_SAFE_INTEGER)
      return walk.things.length + walk.lines.length
    }
    expect(lookups(1000) / lookups(500)).toBeCloseTo(2, 0)
  })

  itByTheClock('reads a file at every bound in a time that grows with its bytes: twice the text takes under four times as long', () => {
    const walked = (shapes: number) => () => {
      const walk = new Walk(atEveryBound(shapes))
      walk.to(Number.MAX_SAFE_INTEGER)
    }
    const half = quickestOf(5, walked(500), steadyMs)
    const whole = quickestOf(5, walked(1000), steadyMs)
    expect(whole).toBeLessThan(half * 4)
  })
})
