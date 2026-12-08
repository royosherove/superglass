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

/** A length the sheet writes in the card's own letters, as a number of them. */
const ems = (value: string | undefined): number => Number(/^([\d.]+)em$/.exec(value ?? '')?.[1])

describe('the sheet of the card that says what a shape is', () => {
  it.each(['.whatis__name', '.whatis__inside-words'])('breaks a word that is longer than the card at the card’s edge: %s holds a name a person typed', (part) => {
    expect(declarations(CSS, part).get('overflow-wrap')).toBe('anywhere')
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

  it('lights a link under the pointer and not the row: a click there follows the link and does not go in', () => {
    expect(declarations(CSS, '.whatis a:hover').get('background')).toBe('var(--bg-hover)')
  })

  it('gives the card a greatest height, which its words give way to and nothing else of it does', () => {
    expect(declarations(CSS, '.whatis').get('max-height')).toBe('var(--whatis-most)')
    expect(declarations(CSS, '.whatis > *').get('flex')).toBe('none')
    expect(declarations(CSS, '.whatis > .whatis__words').get('flex')).toBe('0 1 auto')
    expect(declarations(CSS, '.whatis > .whatis__words').get('min-height')).toBe('0')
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
