import { describe, expect, it } from 'vitest'
import { contrast, INK_LIGHT } from '../model/colors'
import { DEFAULT_SETTINGS, createNode } from '../model/defaults'
import { withCanvasRun, withFillRun } from '../model/fillRun'
import type { NodeItem } from '../model/types'
import { READS } from './palette'
import { groundsOfCanvas, groundsOfName, NAME_READS, readingOf, readsOn, unreadOn } from './reads'

const NAVY = '#0c2340'
const SAND = '#fdf9ec'

const shape = (input: Partial<Parameters<typeof createNode>[0]>, style: Partial<NodeItem['style']> = {}): NodeItem => {
  const node = createNode({ id: 'a', layerId: 'l', ...input })
  return { ...node, style: { ...node.style, ...style } }
}

describe('whether a colour can be read on another', () => {
  it('white reads on navy and not on sand, and navy the other way round', () => {
    expect([readsOn('#ffffff', [NAVY], READS.words), readsOn('#ffffff', [SAND], READS.words)]).toEqual([true, false])
    expect([readsOn(NAVY, [NAVY], READS.words), readsOn(NAVY, [SAND], READS.words)]).toEqual([false, true])
  })

  it('the automatic ink and a colour that nobody gave read on anything', () => {
    expect(readsOn('auto', [NAVY, SAND], READS.words)).toBe(true)
    expect(readsOn(undefined, [NAVY, SAND], READS.words)).toBe(true)
  })

  it('a colour that lies on several is read on every one of them, or it does not read', () => {
    expect(readsOn('#ffffff', [NAVY, '#1d1f24'], READS.words)).toBe(true)
    expect(readsOn('#ffffff', [NAVY, SAND], READS.words)).toBe(false)
  })

  it('a line needs less than words do: grey on white is a line and no word', () => {
    expect([readsOn('#8a8a8a', ['#ffffff'], READS.line), readsOn('#8a8a8a', ['#ffffff'], READS.words)]).toEqual([true, false])
  })
})

describe('what a name is read against', () => {
  it('a canvas is its colour, and with a gradient both of its ends', () => {
    expect(groundsOfCanvas({ ...DEFAULT_SETTINGS, background: SAND })).toEqual([SAND])
    expect(groundsOfCanvas(withCanvasRun(DEFAULT_SETTINGS, { from: NAVY, to: SAND }))).toEqual([NAVY, SAND])
  })

  it('a name on its shape is read against the fill, and with a gradient against both of its ends', () => {
    expect(groundsOfName(shape({ kind: 'box' }, { fill: NAVY }), [SAND])).toEqual([NAVY])
    const node = shape({ kind: 'box' })
    expect(groundsOfName({ ...node, style: withFillRun(node.style, { from: NAVY, to: SAND }) }, ['#ffffff'])).toEqual([NAVY, SAND])
  })

  it('a name beside its shape, the title of a zone and a text are read against the canvas', () => {
    const database = shape({ concept: 'database', theme: 'tiles' }, { fill: NAVY })
    expect(database.kind).toBe('art')
    for (const node of [database, shape({ kind: 'zone' }, { fill: NAVY }), shape({ kind: 'text' })]) expect(groundsOfName(node, [SAND])).toEqual([SAND])
  })

  it('through a see-through shape the canvas is seen: a faint navy on sand is nearly sand', () => {
    const [ground] = groundsOfName(shape({ kind: 'box' }, { fill: NAVY, opacity: 0.1 }), [SAND])
    expect(readsOn('#ffffff', [ground], READS.words)).toBe(false)
    expect(readsOn(NAVY, [ground], READS.words)).toBe(true)
  })
})

/** Colours alone: whether words in one can be told from what they stand on. */

const WHITE = '#ffffff'
const BLACK = '#000000'

describe('words on what they stand on', () => {
  it('are unread under the least contrast, with the contrast that they have and the ground of it', () => {
    expect(unreadOn(WHITE, [WHITE], BLACK)).toEqual({ contrast: 1, on: WHITE, least: NAME_READS })
    expect(unreadOn(BLACK, [WHITE], BLACK)).toBeNull()
  })

  it('are read where they read on one of several grounds, and are measured on the best of them', () => {
    expect(unreadOn(WHITE, [WHITE, '#20242c'], BLACK)).toBeNull()
    expect(readingOf(WHITE, ['#ffffff', '#eeeeee', '#f6f6f6']).on).toBe('#eeeeee')
  })

  it('need no more than the ink that the app would choose reaches on a middling ground', () => {
    const middling = '#ff6b63'
    const automatic = contrast(INK_LIGHT, middling)
    expect(automatic).toBeLessThan(NAME_READS)
    expect(unreadOn(WHITE, [middling], INK_LIGHT)).toBeNull()
    expect(unreadOn(middling, [middling], INK_LIGHT)).toEqual({ contrast: 1, on: middling, least: automatic })
  })

  it('are held to another least where whoever asks wants more', () => {
    expect(unreadOn('#767676', [WHITE], BLACK, 4.5)).toBeNull()
    expect(unreadOn('#8a8a8a', [WHITE], BLACK)).toBeNull()
    expect(unreadOn('#8a8a8a', [WHITE], BLACK, 4.5)).toMatchObject({ least: 4.5 })
  })
})
