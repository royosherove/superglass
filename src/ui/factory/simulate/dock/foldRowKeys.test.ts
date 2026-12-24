import { describe, expect, it } from 'vitest'
import { keyOnFoldRow } from './foldRowKeys'
import type { FoldRow } from './foldRowKeys'

/*
 * What a key does on a row of a table whose rows fold, on small made lists of rows: places and counts alone, no
 * page, no store. What the two tables do with an answer is held where they are drawn: Shapes.test.tsx and
 * src/ui/factory/added/host.test.tsx.
 */

const plain = (id: string): FoldRow => ({ id, holds: 0, under: null })
const shelf: FoldRow = { id: 'shelf', holds: 2, under: null }
const on = (under: string, id: string, holds = 0): FoldRow => ({ id, holds, under })

/** A shelf with its two jars folded away, between two plain rows: three rows listed. */
const FOLDED: readonly FoldRow[] = [plain('door'), shelf, plain('floor')]
/** The same shelf unfolded: five rows listed, the jars at the places 2 and 3. */
const UNFOLDED: readonly FoldRow[] = [plain('door'), shelf, on('shelf', 'jar'), on('shelf', 'lid'), plain('floor')]
const ONE: readonly FoldRow[] = [plain('only')]

const go = (to: number) => ({ does: 'go', to })
const CHOOSE = { does: 'choose' }

describe('a key on a row of a table whose rows fold', () => {
  it('goes one row on with Arrow down and one back with Arrow up, past the ends too: the table holds the place', () => {
    expect(keyOnFoldRow('ArrowDown', FOLDED, 0, false)).toEqual(go(1))
    expect(keyOnFoldRow('ArrowUp', FOLDED, 2, false)).toEqual(go(1))
    expect(keyOnFoldRow('ArrowDown', FOLDED, FOLDED.length - 1, false)).toEqual(go(FOLDED.length))
    expect(keyOnFoldRow('ArrowUp', FOLDED, 0, false)).toEqual(go(-1))
  })

  it('goes to the first listed row with Home and to the last with End, from any row', () => {
    for (const at of [0, 2, UNFOLDED.length - 1]) {
      expect(keyOnFoldRow('Home', UNFOLDED, at, false)).toEqual(go(0))
      expect(keyOnFoldRow('End', UNFOLDED, at, false)).toEqual(go(UNFOLDED.length - 1))
    }
  })

  it('goes the count of rows it is handed with a page key, not held to the ends', () => {
    expect(keyOnFoldRow('PageDown', UNFOLDED, 1, false, 3)).toEqual(go(4))
    expect(keyOnFoldRow('PageUp', UNFOLDED, 4, false, 3)).toEqual(go(1))
    expect(keyOnFoldRow('PageDown', UNFOLDED, 1, false, 8)).toEqual(go(9))
    expect(keyOnFoldRow('PageUp', UNFOLDED, 1, false, 8)).toEqual(go(-7))
  })

  it('answers nothing to a page key where no count is handed', () => {
    expect(keyOnFoldRow('PageDown', UNFOLDED, 1, false)).toBeNull()
    expect(keyOnFoldRow('PageUp', UNFOLDED, 1, false)).toBeNull()
  })

  it('unfolds a folded row that holds rows with Arrow right, and on an unfolded one goes to the first row inside', () => {
    expect(keyOnFoldRow('ArrowRight', FOLDED, 1, false)).toEqual({ does: 'fold', open: true })
    expect(keyOnFoldRow('ArrowRight', UNFOLDED, 1, true)).toEqual(go(2))
  })

  it('folds an unfolded row with Arrow left, also one that is listed under another', () => {
    expect(keyOnFoldRow('ArrowLeft', UNFOLDED, 1, true)).toEqual({ does: 'fold', open: false })
    const deeper: readonly FoldRow[] = [shelf, on('shelf', 'box', 1), on('box', 'pin')]
    expect(keyOnFoldRow('ArrowLeft', deeper, 1, true)).toEqual({ does: 'fold', open: false })
  })

  it('goes with Arrow left to the row that a row is listed under, where that row has nothing unfolded', () => {
    expect(keyOnFoldRow('ArrowLeft', UNFOLDED, 3, false)).toEqual(go(1))
    // A folded row that holds rows and is itself listed under another.
    const deeper: readonly FoldRow[] = [plain('door'), shelf, on('shelf', 'box', 1), plain('floor')]
    expect(keyOnFoldRow('ArrowLeft', deeper, 2, false)).toEqual(go(1))
  })

  it('answers minus 1 to Arrow left on a row whose row above is not among the listed', () => {
    expect(keyOnFoldRow('ArrowLeft', [plain('door'), on('attic', 'trunk')], 1, false)).toEqual(go(-1))
  })

  it('answers the place itself, and not nothing, to an arrow that goes nowhere: the key is still the table\'s', () => {
    expect(keyOnFoldRow('ArrowRight', FOLDED, 0, false)).toEqual(go(0))
    expect(keyOnFoldRow('ArrowLeft', FOLDED, 2, false)).toEqual(go(2))
    // Folded already and listed under nothing.
    expect(keyOnFoldRow('ArrowLeft', FOLDED, 1, false)).toEqual(go(1))
  })

  it('chooses the row on Enter and on Space, whatever the row holds', () => {
    for (const key of ['Enter', ' ']) {
      expect(keyOnFoldRow(key, FOLDED, 0, false)).toEqual(CHOOSE)
      expect(keyOnFoldRow(key, FOLDED, 1, false)).toEqual(CHOOSE)
      expect(keyOnFoldRow(key, UNFOLDED, 1, true)).toEqual(CHOOSE)
    }
  })

  it('answers nothing to a key that is not of the table', () => {
    for (const key of ['Escape', 'Tab', 'k', 'Delete', 'Spacebar', '']) expect(keyOnFoldRow(key, UNFOLDED, 1, true, 8)).toBeNull()
  })

  it('answers every key in a table of one row', () => {
    expect(keyOnFoldRow('ArrowDown', ONE, 0, false, 8)).toEqual(go(1))
    expect(keyOnFoldRow('ArrowUp', ONE, 0, false, 8)).toEqual(go(-1))
    expect(keyOnFoldRow('PageDown', ONE, 0, false, 8)).toEqual(go(8))
    expect(keyOnFoldRow('Home', ONE, 0, false, 8)).toEqual(go(0))
    expect(keyOnFoldRow('End', ONE, 0, false, 8)).toEqual(go(0))
    expect(keyOnFoldRow('ArrowRight', ONE, 0, false, 8)).toEqual(go(0))
    expect(keyOnFoldRow('ArrowLeft', ONE, 0, false, 8)).toEqual(go(0))
    expect(keyOnFoldRow('Enter', ONE, 0, false, 8)).toEqual(CHOOSE)
  })

  it('answers a row that holds rows and is the last listed as any other: it unfolds, and unfolded goes one place past the end', () => {
    const last: readonly FoldRow[] = [plain('door'), shelf]
    expect(keyOnFoldRow('ArrowRight', last, 1, false)).toEqual({ does: 'fold', open: true })
    expect(keyOnFoldRow('ArrowRight', last, 1, true)).toEqual(go(2))
    expect(keyOnFoldRow('ArrowDown', last, 1, true)).toEqual(go(2))
  })
})
