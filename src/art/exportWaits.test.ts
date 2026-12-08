import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { holdOutsideSets, officialArtReady, registerShapeTheme } from './registry'

/**
 * Every export waits for a set from outside that is on its way, as it waits for the
 * later official pictures: a picture taken just after a page opened is made with
 * the set's own pictures, never with what stands in until they arrive.
 */

const LATE = { id: 'x-late', name: 'Late', description: 'For tests: a set that comes after the page opened.' }
const DRAWN = { inbox: '<svg viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" fill="#0b3d91" data-role="body"/></svg>' }

/** A drawing of one shape in the shape theme `theme`. */
function drawnIn(theme: string): ArchDocument {
  const doc = createDocument()
  const node = createNode({ concept: 'inbox', theme, layerId: doc.groundLayerId })
  return { ...doc, nodes: { [node.id]: node } }
}

/** A drawing as a file has it that was drawn in the set, read where the set is not: its shape names the set. */
function drawnInTheSet(): ArchDocument {
  const giveBack = registerShapeTheme(LATE, DRAWN)
  const doc = drawnIn(LATE.id)
  giveBack()
  return doc
}

/** A hold that the test ends by hand, as the tab's start ends its own when the first taking is over. */
function held(): { until: Promise<void>; over: () => void } {
  let over: () => void = () => {}
  const until = new Promise<void>((resolve) => {
    over = resolve
  })
  return { until, over }
}

/** Whether a promise has settled by the end of this turn of the loop. */
async function settledNow(promise: Promise<void>): Promise<boolean> {
  let settled = false
  void promise.then(() => {
    settled = true
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  return settled
}

afterEach(() => holdOutsideSets(Promise.resolve()))

describe('what every export waits for, of a set from outside', () => {
  it('waits while the set a drawing names may still be on its way, and no longer', async () => {
    const doc = drawnInTheSet()
    expect(Object.values(doc.nodes).map((node) => node.art)).toEqual(['x-late/inbox'])
    const hold = held()
    holdOutsideSets(hold.until)
    const ready = officialArtReady(doc)
    expect(await settledNow(ready)).toBe(false)

    // The set arrives, and then the first taking is over.
    const giveBack = registerShapeTheme(LATE, DRAWN)
    expect(await settledNow(ready)).toBe(false)
    hold.over()
    expect(await settledNow(ready)).toBe(true)
    giveBack()
  })

  it('does not wait for a set that is away once nothing is on its way: the stand-ins are exported', async () => {
    expect(await settledNow(officialArtReady(drawnInTheSet()))).toBe(true)
  })

  it('does not wait for a drawing that names no absent set from outside, whoever holds', async () => {
    holdOutsideSets(held().until)
    expect(await settledNow(officialArtReady(drawnIn('tiles')))).toBe(true)
    expect(await settledNow(officialArtReady())).toBe(true)

    // Nor for a drawing whose set is there.
    const doc = drawnInTheSet()
    const giveBack = registerShapeTheme(LATE, DRAWN)
    expect(await settledNow(officialArtReady(doc))).toBe(true)
    giveBack()
  })
})
