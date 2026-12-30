import { describe, expect, it } from 'vitest'
import { BLOCK_BOUND } from './blockForm'
import { BLOCK_OPTIONS, optionsSet } from './blockOptions'
import { readBlock } from './readBlock'

const DIAGRAM = { format: 'made-up', name: 'Orders' }

/** A text of JSON that is a block and exactly so many characters long. */
const blockOfLength = (length: number): string => {
  const empty = JSON.stringify({ diagram: '' })
  return JSON.stringify({ diagram: 'a'.repeat(length - empty.length) })
}

describe('reading the attribute of a block', () => {
  it('gives the diagram as it was written and the options that are set', () => {
    expect(readBlock(JSON.stringify({ diagram: DIAGRAM }))).toEqual({ diagram: DIAGRAM })
    expect(readBlock(JSON.stringify({ diagram: DIAGRAM, view: '3d', height: 480 }))).toEqual({ diagram: DIAGRAM, view: '3d', height: 480 })
    expect(readBlock(JSON.stringify({ height: 480, diagram: null }))).toEqual({ diagram: null, height: 480 })
  })

  it('passes over a key that is no option and an option with a value that it does not take, without an error', () => {
    expect(readBlock(JSON.stringify({ diagram: DIAGRAM, theme: 'dark', layers: ['a'], toolbar: null }))).toEqual({ diagram: DIAGRAM })
    for (const view of ['4d', '3D', 3, null, ['3d'], { is: '3d' }]) expect(readBlock(JSON.stringify({ diagram: DIAGRAM, view })), JSON.stringify(view)).toEqual({ diagram: DIAGRAM })
    for (const height of ['480', 99, 4001, 480.5, -480, null, [480]]) expect(readBlock(JSON.stringify({ diagram: DIAGRAM, height })), JSON.stringify(height)).toEqual({ diagram: DIAGRAM })
    expect(readBlock('{"diagram":{},"height":1e999}')).toEqual({ diagram: {} })
  })

  it('takes an option only from the object itself: a key that names what every object is made of sets nothing', () => {
    expect(readBlock('{"diagram":{},"__proto__":{"view":"3d","height":480}}')).toEqual({ diagram: {} })
    expect(readBlock('{"__proto__":{"diagram":{}}}')).toEqual({ refused: 'no diagram' })
    expect(readBlock('{"constructor":{"prototype":{"diagram":{}}}}')).toEqual({ refused: 'no diagram' })
    expect(({} as Record<string, unknown>).view).toBeUndefined()
  })

  it('refuses a text that is longer than the bound before it reads any of it, and reads one that is as long as the bound', () => {
    expect(readBlock(blockOfLength(BLOCK_BOUND))).toEqual({ diagram: 'a'.repeat(BLOCK_BOUND - JSON.stringify({ diagram: '' }).length) })
    expect(readBlock(blockOfLength(BLOCK_BOUND + 1))).toEqual({ refused: 'too long' })
    // No JSON at all, and still the length is what it says.
    expect(readBlock('{'.repeat(BLOCK_BOUND + 1))).toEqual({ refused: 'too long' })
  })

  it('refuses a text that is no JSON, however deep it nests, and never throws', () => {
    for (const text of ['', ' ', '{', 'undefined', "{'diagram':{}}", '{"diagram":{}} and more', '['.repeat(200_000)]) expect(readBlock(text), text.slice(0, 20)).toEqual({ refused: 'no JSON' })
    const deep = `${'['.repeat(200_000)}${']'.repeat(200_000)}`
    expect(['no JSON', 'no diagram']).toContain((readBlock(deep) as { refused: string }).refused)
  })

  it('refuses what is no text at all, as an element without the attribute hands it over, and never throws', () => {
    for (const given of [null, undefined, 7, true, {}, ['{"diagram":{}}'], { length: 3 }]) expect(readBlock(given), String(given)).toEqual({ refused: 'no JSON' })
  })

  it('refuses JSON that holds no diagram', () => {
    for (const text of ['null', '7', '"diagram"', '[]', '[{"diagram":{}}]', '{}', '{"Diagram":{}}', '{"view":"3d"}']) expect(readBlock(text), text).toEqual({ refused: 'no diagram' })
  })
})

describe('the table of the options of a block', () => {
  it('names view, play, screen, names and height, each with what it takes, what holds where it is not set, and one sentence', () => {
    expect(BLOCK_OPTIONS.map(({ name }) => name)).toEqual(['view', 'play', 'screen', 'names', 'height'])
    for (const { name, takes, default: unset, says } of BLOCK_OPTIONS) {
      expect(takes, name).toMatch(/^[a-z0-9][^.\n]+$/)
      expect(unset, name).toMatch(/^[a-z][^.\n]+$/)
      expect(says, name).toMatch(/^[A-Z][^.\n]+\.$/)
    }
  })

  it('view takes 2d and 3d; play takes auto; screen takes phone and computer; names takes off; height takes a whole number of pixels from 100 to 4000', () => {
    const takes = (name: string, value: unknown) => BLOCK_OPTIONS.find((option) => option.name === name)?.holds(value)
    expect(['2d', '3d'].map((value) => takes('view', value))).toEqual([true, true])
    expect(['2D', '', 2, null, undefined].map((value) => takes('view', value))).toEqual([false, false, false, false, false])
    expect(['auto', true, 'on', '', null, undefined].map((value) => takes('play', value))).toEqual([true, false, false, false, false, false])
    expect(['phone', 'computer', 'tablet', true, '', null, undefined].map((value) => takes('screen', value))).toEqual([true, true, false, false, false, false, false])
    expect(['off', 'on', false, '', null, undefined].map((value) => takes('names', value))).toEqual([true, false, false, false, false, false])
    expect([100, 480, 4000].map((value) => takes('height', value))).toEqual([true, true, true])
    expect([99, 4001, 480.5, '480', Number.NaN, Infinity, null, undefined].map((value) => takes('height', value))).toEqual([false, false, false, false, false, false, false, false])
  })

  it('tells what is set in the order of the table, whatever order it came in, and takes nothing from what is no object or is only inherited', () => {
    expect(Object.entries(optionsSet({ height: 480, play: 'auto', other: 1, view: '3d' }))).toEqual([['view', '3d'], ['play', 'auto'], ['height', 480]])
    for (const given of [undefined, null, 'view', 7, ['3d'], Object.create({ view: '3d' })]) expect(optionsSet(given)).toEqual({})
  })
})
