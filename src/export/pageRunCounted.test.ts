import { describe, expect, it, vi } from 'vitest'
import * as fillRun from '../model/fillRun'
import { roomFor } from '../testing/time'
import { renderSvg } from './svg'
import { entriesOf } from './testing/lanterns'
import { onLinenIntoIndigo, pageOf, printShop } from './testing/printShop'

vi.mock('../model/fillRun', async (original) => {
  const real = await original<typeof fillRun>()
  return { ...real, canvasRun: vi.fn(real.canvasRun) }
})

/*
 * What a canvas that runs costs a saved SVG, by counts: the run of the canvas is asked once, where the flat
 * drawing is laid, and the writer reads what the page carries.
 */

const MANY = 2_000
const asked = vi.mocked(fillRun.canvasRun)

describe(`a saved SVG of a drawing of ${MANY} boxes on a canvas that runs`, () => {
  // Measured: under 2 s for this file with its imports, beside other runs; held as 5.
  it('asks the run of the canvas once and holds one gradient, which its page names', () => {
    const doc = onLinenIntoIndigo(printShop(MANY))
    asked.mockClear()
    const { svg } = renderSvg(doc)
    expect(asked).toHaveBeenCalledTimes(1)
    const entries = entriesOf(svg)
    expect(entries).toHaveLength(1)
    expect(pageOf(svg)?.fill).toContain(`url(#${entries[0].id}) `)
    expect(svg.match(/ data-id="press-/g)).toHaveLength(MANY)
  }, roomFor(5))
})
