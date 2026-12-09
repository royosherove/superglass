import { variableWritten } from '../../api/variables.mjs'
import type { Cell } from './axes.ts'
import { AXES } from './axes.ts'

/*
 * THE TABLE'S SIZES, chosen by the one variable `SUPERGLASS_ROOM`: `short`: the fault rows
 * alone; `pairs`: with the lot of pairs; `long`: with every row. Apart from ./rows.ts, so that the browser file
 * learns its size without drawing the lot (eight seconds in the runner and again in each worker).
 */
const SIZES = ['short', 'pairs', 'long'] as const
type Size = (typeof SIZES)[number]

/** The sizes a browser case walks today. The lot of pairs and LONG are drawn and held by ./rows.test.ts; the steps that bring their cells up are the table's second sitting's. */
const WALKED: readonly Size[] = ['short']

/**
 * The size a run asks for: null where the variable is not set (the table stands aside). A word that is no size,
 * or a size no case walks yet, is an error that says so: a run is never green on rows it did not walk.
 */
export function sizeAsked(word: string | undefined): Size | null {
  if (word === undefined) return null
  const size = SIZES.find((one) => one === word)
  if (!size) throw new Error(`${variableWritten('ROOM')} is "${word}": it is ${SIZES.join(', ')}, or not set.`)
  if (!WALKED.includes(size)) throw new Error(`${variableWritten('ROOM')} is "${word}": its rows are not walked yet (they are drawn and held by src/stageRoom/tries/rows.test.ts; no browser case reads them). Today "${WALKED.join('", "')}" runs: the fault rows.`)
  return size
}

/** The screen factors the fault rows are run at: 2 is a dense laptop screen. */
export const SCREEN_FACTORS: readonly Cell['deviceScaleFactor'][] = AXES.deviceScaleFactor
