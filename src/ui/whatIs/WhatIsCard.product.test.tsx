// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { conceptById, createNode } from '../../model/defaults'
import { linkOf } from '../../model/explanationRead'
import { MAKERS_PAGE, productFacts, productIds } from '../../model/productFacts'
import { kindSentence } from '../../model/shapeWords'
import { useDoc } from '../../store/docStore'
import type { Box } from '../kit/placement'
import { closeCard, openCard } from './open'
import { card, explain, now, PLAIN_WORDS, pointAt, rest, theCardOnAPage, wait, words } from './testing/cardOnPage'

vi.mock('../layerSign/box', () => ({ layerSignBox: (): Box | null => null }))
vi.mock('../diagramPicture/usePicture', () => ({ loadPictureMaker: async () => () => null, usePicture: () => null }))

/*
 * The card of a shape that is a named product, in a DOM without layout: the two sentences of the table in the
 * place of the kind's one sentence, the link to the maker's page, and that every other shape's card is what it
 * was. Every product is read from the table (src/model/productFacts.ts); no row asks the network.
 */

theCardOnAPage()
afterEach(() => act(() => closeCard()))

const PRODUCTS = productIds().map((id) => ({ id, ...productFacts(id)! }))
const OPENCLAW = productFacts('openclaw')!

/** Lays a shape of `concept` on the drawing, under the id "laid". */
const lay = (concept: string, label?: string) =>
  act(() => useDoc.setState(({ doc }) => ({ doc: { ...doc, nodes: { ...doc.nodes, laid: createNode({ id: 'laid', layerId: doc.layers[0].id, concept, ...(label === undefined ? {} : { label }) }) } } })))
/** The pointer rests on the laid shape. */
const restOnLaid = () => {
  pointAt('laid')
  rest()
}
const parts = (of: Element | null | undefined = card()) => [...(of?.children ?? [])].map((part) => part.className)
const paragraphs = (of: Element | null | undefined = card()) => [...(of?.querySelectorAll('.whatis__product p') ?? [])].map((line) => line.textContent)
const links = (of: Element | null | undefined = card()) => [...(of?.querySelectorAll('a') ?? [])].map((link) => [link.textContent, link.getAttribute('href'), link.target, link.rel])
const open = () => document.querySelector<HTMLElement>('[role="dialog"]')

describe('the card of a shape that is a named product', () => {
  it.each(PRODUCTS)('says of $id its name, then the two sentences of the table to the letter in the place of the kind’s one sentence, then the line of the link with its host', ({ id, is, page }) => {
    lay(id)

    restOnLaid()

    expect(parts()).toEqual(['whatis__name', 'whatis__product'])
    expect(card()?.querySelector('.whatis__name')?.textContent).toBe(conceptById(id)?.name)
    expect(paragraphs()).toEqual([is, `${MAKERS_PAGE} (${linkOf(page)?.host})`])
  })

  it.each(PRODUCTS)('has one link for $id: to the address of the table, in a new tab, with no referrer and no handle on the app’s window', ({ id, page }) => {
    lay(id)

    restOnLaid()

    expect(links()).toEqual([[MAKERS_PAGE, page, '_blank', 'noopener noreferrer']])
  })

  it('takes the pointer: a group named after its shape, which the pointer can go onto', () => {
    lay('openclaw')

    restOnLaid()

    expect([card()?.getAttribute('role'), card()?.getAttribute('aria-label'), card()?.hasAttribute('data-pressable')]).toEqual(['group', 'What OpenClaw is', true])
  })

  it('a click on the link is the link’s alone: it does not let the card go', () => {
    lay('openclaw')
    restOnLaid()
    const link = card()?.querySelector('a')
    // The page would follow the link: a test's page has nowhere to go.
    link?.addEventListener('click', (click) => click.preventDefault())

    for (const type of ['pointerdown', 'pointerup', 'click']) act(() => void link?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true })))

    expect(paragraphs()[0]).toBe(OPENCLAW.is)
  })

  it('in Basic is headed by the name of the shape with the product’s name under it, and says the product’s part', () => {
    now({ appMode: 'basic' })
    lay('openclaw', 'Our helper')

    restOnLaid()

    expect(card()?.querySelector('.whatis__name')?.textContent).toBe('Our helper')
    expect(card()?.querySelector('.whatis__kind')?.textContent).toBe('OpenClaw')
    expect(paragraphs()[0]).toBe(OPENCLAW.is)
  })

  it('shows the app’s own sentences and the app’s own address whatever the shape’s label says', () => {
    lay('openclaw', 'https://other.example/')

    restOnLaid()

    expect(paragraphs()[0]).toBe(OPENCLAW.is)
    expect(links()).toEqual([[MAKERS_PAGE, OPENCLAW.page, '_blank', 'noopener noreferrer']])
  })

  it.each(PRODUCTS)('stands the two sentences of $id in a box of their own, which is the one that gives way, with the line of the link after it and never in it; the sentences are longer than the two lines they keep', ({ id, is }) => {
    lay(id)

    restOnLaid()

    const part = card()?.querySelector('.whatis__product')
    expect([...(part?.children ?? [])].map((one) => one.className)).toEqual(['whatis__is', 'explain'])
    expect(part?.querySelector('.whatis__is')?.textContent).toBe(is)
    expect(part?.querySelector('.whatis__is a')).toBeNull()
    // A line of the card has about 55 letters.
    expect(is.length).toBeGreaterThan(2 * 55)
  })

  it('stands between the name and a person’s own words', () => {
    lay('openclaw')
    explain(['laid'], [], PLAIN_WORDS)

    restOnLaid()

    expect(parts()).toEqual(['whatis__name', 'whatis__product', 'whatis__words'])
    expect(words()).toBe('Never merges alone.')
  })

  it('stands under a shape the card of a wait speaks for without its head, and the product’s part still shows', () => {
    lay('openclaw')
    now({ waitCard: { node: 'laid' } })

    restOnLaid()

    expect(parts()).toEqual(['whatis__product'])
    expect(paragraphs()[0]).toBe(OPENCLAW.is)
  })

  it('the open card says the product’s part too, and Tab comes to the link first', () => {
    lay('openclaw')

    act(() => openCard({ node: 'laid' }, 'keys'))
    wait(1)

    expect(open()?.getAttribute('aria-label')).toBe('What OpenClaw is')
    expect(paragraphs(open())).toEqual([OPENCLAW.is, `${MAKERS_PAGE} (openclaw.ai)`])
    expect(open()?.querySelector('.whatis__sentence')).toBeNull()
    expect(open()?.querySelector('a[href], button')?.textContent).toBe(MAKERS_PAGE)
  })
})

describe('the card of a shape that is no named product', () => {
  it.each(['always-on-agent', 'claude-code'])('is what it was for %s: its name over its one sentence, no link, and the pointer goes through it', (concept) => {
    lay(concept)

    restOnLaid()

    expect(parts()).toEqual(['whatis__name', 'whatis__sentence'])
    expect(card()?.querySelector('.whatis__sentence')?.textContent).toBe(kindSentence({ concept, kind: 'box' }))
    expect([links(), card()?.getAttribute('role')]).toEqual([[], 'tooltip'])
  })

  it.each(['x-mine.openclaw', 'not-in-the-catalogue', 'constructor'])('has no product’s part where the concept is %s: the shape is a plain outline, and its card in Basic says its name alone', (concept) => {
    now({ appMode: 'basic' })
    lay(concept)

    restOnLaid()

    expect(parts()).toEqual(['whatis__name'])
  })
})
