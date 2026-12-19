// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { arrow, box, drawn, file as pages, page } from '../drawio/testing/file'
import { sankeysOf } from '../model/sankey'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { barGoes, waits } from './converting'
import { canOpenOther, keepsOthersOf, offersOtherReadings, openOther } from './drawioAsShapes'
import { openDocumentFromFile } from './files'
import { initPersistence, shutdownPersistence } from './index'
import { showPage, visit } from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/*
 * A draw.io page that opened as a Sankey can be had as shapes and connectors, and a page whose wide connectors
 * were turned down as a Sankey can be had as one: the message offers one command, and the command opens the page
 * so. Every drawing here is made up: a quarry whose mill fills a yard and a tip, and a year of a farm.
 */

const thick = (width: number): string => `strokeWidth=${width};endArrow=none`
const WORKS = [box('a', 'Quarry', 0, 0), box('b', 'Mill', 240, 0), box('c', 'Yard', 480, 0), box('d', 'Tip', 480, 120), arrow('e1', 'a', 'b', thick(50)), arrow('e2', 'b', 'c', thick(30), 'by rail'), arrow('e3', 'b', 'd', thick(20))]
const drawioFile = (text: string, name = 'works.drawio'): File => new File([text], name, { type: '' })

/** The message that stands last, with the command that it offers. */
const lastSaid = (): { message: string; tone: string; action?: string } => {
  const { message, tone, action } = useUI.getState().toasts.at(-1)!
  return { message, tone, action }
}

/** The diagram in front: its name, how many Sankeys it holds, and the names of its shapes. */
const inFront = () => {
  const { doc } = useDoc.getState()
  return { name: doc.name, sankeys: sankeysOf(doc).length, shapes: Object.values(doc.nodes).map(({ label }) => label), lines: Object.values(doc.edges).map(({ label }) => label) }
}

/** The commands that stand in for those of the app, and each word of whether the one for shapes, and the one for a Sankey, is laid. */
const OPEN_AS_SHAPES = 'test.openAsShapes'
const OPEN_AS_SANKEY = 'test.openAsSankey'
let laid: boolean[]
let sankeyLaid: boolean[]
/** The pages that the message about the file that was opened last names. */
let named: readonly string[]
const canOpenAsShapes = (): boolean => canOpenOther('shapes')
const openAsShapes = (): void => openOther('shapes')

/** A year of a farm drawn with thick lines: it ends where it began, so it is turned down as a Sankey. */
const YEAR = [box('a', 'Sow', 0, 0), box('b', 'Reap', 240, 0), box('c', 'Store', 480, 0), arrow('e1', 'a', 'b', thick(10)), arrow('e2', 'b', 'c', thick(10)), arrow('e3', 'c', 'a', thick(9))]

beforeEach(() => {
  laid = []
  sankeyLaid = []
  offersOtherReadings({
    lay: (reading, offered) => void (reading === 'shapes' ? laid : sankeyLaid).push(offered),
    ofMessage: (opens) => {
      named = opens?.pages ?? []
      return opens === null ? undefined : opens.reading === 'shapes' ? OPEN_AS_SHAPES : OPEN_AS_SANKEY
    },
  })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  initPersistence()
  barGoes()
  vi.spyOn(waits, 'frame').mockResolvedValue(undefined)
  vi.spyOn(waits, 'rest').mockImplementation((ms) => (ms > 1000 ? new Promise(() => undefined) : Promise.resolve()))
  vi.spyOn(waits, 'now').mockReturnValue(0)
})

afterEach(() => {
  shutdownPersistence()
  vi.restoreAllMocks()
  showPage()
})

describe('a draw.io page that opened as a Sankey', () => {
  it('says so in a message that offers one command, which is laid and can run while the Sankey is in front', async () => {
    expect(canOpenAsShapes()).toBe(false)
    expect(await openDocumentFromFile(drawioFile(drawn(...WORKS)))).toBe(true)
    expect(inFront()).toMatchObject({ name: 'works', sankeys: 1 })
    expect(lastSaid()).toEqual({
      message: 'Opened “works.drawio” as a new diagram. Opened page 1 as a Sankey: 3 bands. Its amounts are the widths as drawn, not figures from a table. Left out: 1 other thing that was not read. The draw.io file stays as it is.',
      tone: 'info',
      action: OPEN_AS_SHAPES,
    })
    expect(canOpenAsShapes()).toBe(true)
    expect(canOpenOther('sankey')).toBe(false)
    expect([laid, sankeyLaid]).toEqual([[true], [false]])
  })

  it('opens as its shapes and connectors by that command, with the sentence of a file that opens so, once', async () => {
    await openDocumentFromFile(drawioFile(drawn(...WORKS)))
    openAsShapes()
    expect(inFront()).toEqual({ name: 'works', sankeys: 0, shapes: ['Quarry', 'Mill', 'Yard', 'Tip'], lines: expect.arrayContaining(['by rail']) })
    expect(lastSaid()).toMatchObject({ message: expect.stringMatching(/^Opened “works\.drawio” as a new diagram\. The draw\.io file stays as it is\./), tone: 'success' })
    expect(lastSaid().message).not.toContain('Sankey')
    expect(lastSaid().action).toBeUndefined()
    expect(canOpenAsShapes()).toBe(false)
    expect(laid).toEqual([true, false])
  })

  it('of a file of several pages opens as shapes by its own number, and a page that is no Sankey offers nothing', async () => {
    await openDocumentFromFile(drawioFile(pages(page(...WORKS), page(box('x', 'Alone', 0, 0)))))
    expect(lastSaid().action).toBe(OPEN_AS_SHAPES)
    openAsShapes()
    expect(lastSaid().message).toMatch(/^Opened page 1 of “works\.drawio” as shapes and connectors\. The draw\.io file stays as it is\./)
    expect(inFront()).toMatchObject({ sankeys: 0, shapes: ['Quarry', 'Mill', 'Yard', 'Tip'] })
  })

  it('offers nothing for a file that opened as shapes, and forgets the Sankey of the file before it', async () => {
    await openDocumentFromFile(drawioFile(drawn(...WORKS)))
    const sankey = useDoc.getState().doc
    await openDocumentFromFile(drawioFile(drawn(box('x', 'Alone', 0, 0)), 'alone.drawio'))
    expect(lastSaid().action).toBeUndefined()
    expect(laid).toEqual([true, false])
    useDoc.getState().setDocument(sankey)
    expect(canOpenAsShapes()).toBe(false)
  })
})

describe('a draw.io page whose wide connectors were turned down as a Sankey', () => {
  const WHY = 'Page 1 opened as shapes and connectors, not as a Sankey: its wide connectors lead round in a circle.'

  it('opens as shapes, says why in a message that offers the command of the Sankey, which is laid and can run while the page is in front', async () => {
    expect(await openDocumentFromFile(drawioFile(drawn(...YEAR), 'year.drawio'))).toBe(true)
    expect(inFront()).toMatchObject({ name: 'year', sankeys: 0, shapes: ['Sow', 'Reap', 'Store'] })
    expect(lastSaid()).toEqual({ message: `Opened “year.drawio” as a new diagram. ${WHY} The draw.io file stays as it is.`, tone: 'success', action: OPEN_AS_SANKEY })
    expect([canOpenOther('sankey'), canOpenAsShapes()]).toEqual([true, false])
    expect([laid, sankeyLaid]).toEqual([[false], [true]])
  })

  it('says nothing of a Sankey and offers no command where its wide connectors are far from even at a shape', async () => {
    // A trunk of routers with a switch hung on one: the router takes in 8 and gives out 13.
    const trunk = [box('a', 'Edge', 0, 0), box('b', 'Core', 240, 0), box('c', 'Hall', 480, 0), box('d', 'Switch', 240, 120), arrow('e1', 'a', 'b', thick(8)), arrow('e2', 'b', 'c', thick(8)), arrow('e3', 'b', 'd', thick(5))]
    expect(await openDocumentFromFile(drawioFile(drawn(...trunk), 'trunk.drawio'))).toBe(true)
    expect(lastSaid()).toEqual({ message: 'Opened “trunk.drawio” as a new diagram. The draw.io file stays as it is.', tone: 'success' })
    expect([canOpenOther('sankey'), canOpenAsShapes()]).toEqual([false, false])
  })

  it('opens as a Sankey by that command, with the sentence of a file that opens as one, once', async () => {
    await openDocumentFromFile(drawioFile(drawn(...YEAR), 'year.drawio'))
    openOther('shapes')
    expect(inFront()).toMatchObject({ sankeys: 0 })
    openOther('sankey')
    expect(inFront()).toMatchObject({ name: 'year', sankeys: 1, shapes: ['Sow', 'Reap', 'Store'] })
    expect(lastSaid().message).toMatch(/^Opened “year\.drawio” as a new diagram\. Opened page 1 as a Sankey: 3 bands\. Its amounts are the widths as drawn, not figures from a table\. The draw\.io file stays as it is\./)
    expect(lastSaid().action).toBeUndefined()
    expect(canOpenOther('sankey')).toBe(false)
    expect(sankeyLaid).toEqual([true, false])
  })

  it('of a file of several pages opens by its own number, and a page that got no tab keeps no reading', async () => {
    await openDocumentFromFile(drawioFile(pages(page(...YEAR), page(...WORKS)), 'plans.drawio'))
    expect(lastSaid().action).toBe(OPEN_AS_SANKEY)
    // No keeper of tabs stands in this test, so page 2 got no tab: its reading as shapes is not kept.
    expect([laid.at(-1), sankeyLaid.at(-1)]).toEqual([false, true])
    openOther('sankey')
    expect(lastSaid().message).toMatch(/^Opened page 1 of “plans\.drawio” again\. Opened page 1 as a Sankey: 3 bands\. Its amounts are the widths as drawn, not figures from a table\. The draw\.io file stays as it is\./)
  })
})

describe('the command of the message about a draw.io file', () => {
  it('opens the page that the message names while another diagram stands in front, where the command of the list cannot run', async () => {
    await openDocumentFromFile(drawioFile(drawn(...WORKS)))
    const sankey = useDoc.getState().doc
    useDoc.getState().setDocument({ ...sankey, id: 'another', name: 'Another' })
    expect([canOpenAsShapes(), canOpenOther('shapes', named), canOpenOther('sankey', named)]).toEqual([false, true, false])
    openOther('shapes', named)
    expect(inFront()).toMatchObject({ name: 'works', sankeys: 0, shapes: ['Quarry', 'Mill', 'Yard', 'Tip'] })
    expect(canOpenOther('shapes', named)).toBe(false)
  })

  it('names the pages of its own file alone: after the next file it opens nothing of the file before', async () => {
    await openDocumentFromFile(drawioFile(drawn(...WORKS)))
    const first = named
    await openDocumentFromFile(drawioFile(drawn(...YEAR), 'year.drawio'))
    expect(named).not.toEqual(first)
    expect([canOpenOther('shapes', first), canOpenOther('sankey', first), canOpenOther('sankey', named)]).toEqual([false, false, true])
    openOther('shapes', first)
    expect(inFront()).toMatchObject({ name: 'year', sankeys: 0 })
  })
})

describe('the other reading of a draw.io page whose diagram is no longer open', () => {
  it('is let go, and its command with it; that of a diagram that stays open is kept', async () => {
    await openDocumentFromFile(drawioFile(drawn(...WORKS)))
    const sankey = useDoc.getState().doc.id
    keepsOthersOf((diagram) => diagram === sankey)
    expect([canOpenAsShapes(), laid]).toEqual([true, [true]])
    keepsOthersOf(() => false)
    expect([canOpenAsShapes(), canOpenOther('shapes', named), laid]).toEqual([false, false, [true, false]])
  })
})
