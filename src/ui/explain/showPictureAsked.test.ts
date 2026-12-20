// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { jpegComment, photoAddress } from '../../art/testing/madePhotos'
import { readerAsked } from '../../art/testing/readerAsked'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select } from '../../commands/defs/testkit'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled } from '../../commands/registry'
import type { Explanation } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { EXPLAIN_SHOW_PICTURE } from './commands'
import { explainRows } from './menuRows'

vi.mock('../../files/pictureSize', async () => (await import('../../art/testing/readerAsked')).countedReader())
vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The state of "Show the explanation's picture large" is asked at each listing of the commands and at each
 * right-click: what it asks of a picture's first bytes is read once a picture. The rows count the readings.
 */

/** A JPEG that says no size: comments, and no frame. */
const unsized = (comment: number): string => photoAddress(Uint8Array.from([0xff, 0xd8, ...jpegComment(comment)]), 'image/jpeg')
const picture = (comment: number) => ({ block: 'picture' as const, src: unsized(comment), alt: `Picture ${comment}` })
const SHAPES = ['a', 'b', 'c', 'm']
const enabled = () => isEnabled(getCommand(EXPLAIN_SHOW_PICTURE)!)

beforeAll(() => registerAllCommands())
beforeEach(() => {
  resetApp()
  readerAsked.times = 0
})

describe('the state of "Show the explanation’s picture large", by the readings of its pictures', () => {
  it('reads each of four pictures once for four selected shapes that share them, and nothing at the second asking', () => {
    const shared: Explanation = { id: 'x_7', blocks: [picture(40), picture(41), picture(42), picture(43)] }
    useDoc.getState().explain(SHAPES, [], shared)
    select(SHAPES)
    expect(enabled()).toBe(false)
    expect(readerAsked.times).toBe(4)
    expect(enabled()).toBe(false)
    paletteRows(allCommands(), '')
    paletteRows(allCommands(), 'p')
    explainRows({ x: 400, y: 300 })
    expect(readerAsked.times).toBe(4)
  })

  it('reads the pictures of four explanations once each, a shape its own', () => {
    SHAPES.forEach((shape, n) => useDoc.getState().explain([shape], [], { id: `x_${20 + n}`, blocks: [picture(50 + 4 * n), picture(51 + 4 * n), picture(52 + 4 * n), picture(53 + 4 * n)] }))
    select(SHAPES)
    expect(enabled()).toBe(false)
    expect(readerAsked.times).toBe(16)
    expect(enabled()).toBe(false)
    paletteRows(allCommands(), '')
    expect(readerAsked.times).toBe(16)
  })
})
