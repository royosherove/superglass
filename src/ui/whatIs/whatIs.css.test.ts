import { describe, expect, it } from 'vitest'
import { subDiagramsOf } from '../../model/diagrams'
import { loadSample } from '../../samples'
import { declarations, sheet } from '../../styles/testing/sheet'
import { diagramPicture } from '../diagramPicture/picture'
import { audienceSizes } from './sizes'

/**
 * The card that says what a shape is, as its sheet says it: what a page lays out of it (the card's box, the
 * picture's 122 by 61 px) is measured in the running app.
 */
const CSS = sheet('ui/whatIs/whatIs.css')
const TOKENS = sheet('styles/tokens.css')
const EXPLAIN = sheet('ui/explain/explain.css')

/** A length the sheet writes in the card's own letters, as a number of them. */
const ems = (value: string | undefined): number => Number(/^([\d.]+)em$/.exec(value ?? '')?.[1])

describe('the sheet of the card that says what a shape is', () => {
  it.each(['.whatis__name', '.whatis__inside-words'])('breaks a word that is longer than the card at the card’s edge: %s holds a name a person typed', (part) => {
    expect(declarations(CSS, part).get('overflow-wrap')).toBe('anywhere')
  })

  it('gives a card that ends in the line of the dots a least width in the card’s own letters: 200 px and more at rest, less than the widest card, never more than its corner allows; the line itself still widens no card', () => {
    const card = declarations(CSS, '.whatis:has(> .whatis__dots)')
    const letter = Number(/^(\d+)px$/.exec(declarations(TOKENS, ':root').get('--text-sm') ?? '')?.[1])
    expect(card.get('min-width')).toBe('min(var(--whatis-least), var(--whatis-widest, var(--whatis-least)))')
    expect(ems(card.get('--whatis-least')) * letter).toBeGreaterThanOrEqual(200)
    expect(ems(card.get('--whatis-least'))).toBeLessThan(ems(declarations(CSS, '.whatis').get('--whatis-width')))
    // That the line then reads in two lines at the most is seen in the running app: 216 px wide, two lines.
    expect(declarations(CSS, '.whatis__dots').get('contain')).toBe('inline-size')
  })

  it.each([720, 1080])('lets a person’s words take a quarter of a stage %i px high in front of an audience, and no more', (stage) => {
    const words = declarations(CSS, '[data-audience] > .whatis__words')
    const letter = Number(/^(\d+)px$/.exec(String((audienceSizes(stage) as Record<string, unknown>)['--whatis-name']))?.[1])
    expect(words.get('font-size')).toBe('var(--whatis-name)')
    expect(ems(words.get('--explain-cut-at')) * letter).toBe(stage / 4)
  })

  it('says on the row of the diagram inside, and there alone, that a click goes in: the hand of a button, and the row lit under the pointer', () => {
    expect(declarations(CSS, 'button.whatis__inside').get('cursor')).toBe('pointer')
    expect(declarations(CSS, 'button.whatis__inside:hover').get('background')).toBe('var(--bg-hover)')
    // The plate of the card is no hand: a press there is the stage's.
    expect(declarations(CSS, '.whatis').get('cursor')).toBeUndefined()
  })

  it('breaks a state with no blank in it at the card’s edge: the line of a state widens no card past its bound', () => {
    expect(declarations(CSS, '.whatis__state').get('overflow-wrap')).toBe('anywhere')
  })

  it('lights a link under the pointer and not the row: a click there follows the link and does not go in', () => {
    expect(declarations(CSS, '.whatis a:hover').get('background')).toBe('var(--bg-hover)')
  })

  it('gives the card a greatest height and one order in which its parts give way: first the two sentences about a named product, down to two of their lines, then a person’s words; nothing else of it does, and nothing is drawn past its plate', () => {
    const card = declarations(CSS, '.whatis')
    expect(card.get('max-height')).toBe('var(--whatis-most)')
    expect(card.get('overflow')).toBe('hidden')
    expect(declarations(CSS, '.whatis > *').get('flex')).toBe('none')
    expect(declarations(CSS, '.whatis > .whatis__product > *').get('flex')).toBe('none')
    const [sentences, words] = [declarations(CSS, '.whatis > .whatis__product > .whatis__is'), declarations(CSS, '.whatis > .whatis__words')]
    const shrinks = (flex: string | undefined): number => Number(flex?.split(' ')[1])
    expect(words.get('flex')).toBe('0 1 auto')
    expect(words.get('min-height')).toBe('0')
    expect(shrinks(sentences.get('flex'))).toBeGreaterThanOrEqual(1000 * shrinks(words.get('flex')))
    // Two lines of an explanation.
    expect(ems(sentences.get('min-height'))).toBe(2 * Number(declarations(EXPLAIN, '.explain').get('line-height')))
  })

  it('parts the sentences about a product from the line of its link by what an explanation keeps between two paragraphs, in the card too, where the card’s own gap is part of it', () => {
    const between = ems(declarations(EXPLAIN, '.explain').get('gap'))
    expect(ems(declarations(CSS, '.whatis__is').get('margin-bottom'))).toBe(between)
    expect(ems(declarations(CSS, '.whatis > .whatis__product > .whatis__is').get('margin-bottom')) + ems(declarations(CSS, '.whatis').get('gap'))).toBeCloseTo(between)
  })

  it('fades the last line of sentences that are cut, and no line of sentences that are whole', () => {
    expect(declarations(CSS, '.whatis__is').get('mask-image')).toBeUndefined()
    expect(declarations(CSS, ".whatis__is[data-cut='true']").get('mask-image')).toBe('linear-gradient(to bottom, #000 calc(100% - 1.4em), transparent)')
  })

  it('holds the open card to that height not counting its own foot: a press on "More" shows no fewer words', () => {
    const open = declarations(CSS, '.whatis-open__card')
    expect(open.get('max-height')).toBe('calc(var(--whatis-most) + var(--whatis-foot))')
    expect(ems(open.get('--whatis-foot'))).toBeGreaterThan(0)
  })

  it('shows the words of the open card, for a room, as large as the words of the card "More" was pressed on', () => {
    expect(declarations(CSS, '[data-audience] > .whatis__all').get('font-size')).toBe(declarations(CSS, '[data-audience] > .whatis__words').get('font-size'))
  })

  it('shows the small picture, at rest, as many pixels wide as the picture has hairlines across: a hairline is one pixel there', () => {
    const card = declarations(CSS, '.whatis')
    const letter = Number(/^(\d+)px$/.exec(declarations(TOKENS, ':root').get('--text-sm') ?? '')?.[1])
    expect(card.get('--whatis-sentence')).toBe('var(--text-sm)')
    expect(declarations(CSS, '.whatis__picture').get('--whatis-picture')).toBe('round(up, calc((var(--whatis-width) - 2 * var(--whatis-pad)) * 0.4), 1px)')
    const shownWide = Math.ceil((ems(card.get('--whatis-width')) - 2 * ems(card.get('--whatis-pad'))) * 0.4 * letter)

    const doc = loadSample('ai-software-factory')
    if (!doc) throw new Error('the example is gone')
    const svg = diagramPicture(doc, Object.keys(subDiagramsOf(doc))[0]) ?? ''
    const drawnWide = Number((/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ')[2])
    const hairline = Math.max(...[...svg.matchAll(/stroke-width="([^"]+)"/g)].map((found) => Number(found[1])))

    expect(drawnWide / hairline).toBeCloseTo(shownWide, 0)
  })
})
