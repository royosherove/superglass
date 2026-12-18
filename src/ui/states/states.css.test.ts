import { describe, expect, it } from 'vitest'
import { declarations, followed, sheet } from '../../styles/testing/sheet'
import { LEGEND_GAP, legendRoom } from '../factory/legendContent'
import { CARD_WIDTH } from './room'

/**
 * Where the card States stands and how large its marks are, as its sheet says it (a test's page lays nothing
 * out). The legend of the factory views stands at the same edge of the stage: its own rule of room
 * (`legendRoom`) is asked here with the card's box, so the two never lie on each other.
 */
const TOKENS = declarations(sheet('styles/tokens.css'), ':root')
const CARD = declarations(sheet('ui/states/states.css'), '.states-card.states-card')
const MARK = declarations(sheet('ui/states/states.css'), '.states-card__mark')
const LEGEND = declarations(sheet('ui/factory/legend.css'), '.factory-legend.factory-legend')

/** A length of a sheet in pixels: its tokens followed, then a sum of products of plain numbers. */
function pixels(value: string): number {
  const sum = followed(value, TOKENS)
    .replace(/^calc\((.*)\)$/, '$1')
    .replaceAll('px', '')
  return sum.split('+').reduce((total, term) => total + term.split('*').reduce((product, factor) => product * Number(factor), 1), 0)
}

describe('where the card States stands', () => {
  it('stands at the left edge of the stage where the legend stands, above the row of the playback bar', () => {
    expect(CARD.get('position')).toBe('absolute')
    expect(CARD.get('left')).toBe(LEGEND.get('left'))
    const row = pixels('calc(var(--sp-3) + var(--control-h) + 2 * var(--sp-1) + 2px)')
    expect(pixels(CARD.get('bottom')!)).toBeGreaterThan(row)
  })

  it('reaches into what the legend takes for the bottom row, so the legend stands on top of it with its gap between them', () => {
    const stage = { width: 932, height: 584 }
    const floor = pixels(LEGEND.get('--legend-floor')!)
    const left = pixels(CARD.get('left')!)
    const lower = pixels(CARD.get('bottom')!)
    expect(lower).toBeLessThan(floor)
    for (const height of [40, 87, 204]) {
      const box = { left, top: stage.height - lower - height, right: left + 123, bottom: stage.height - lower }
      const room = legendRoom(stage, { left, bottom: floor }, [box])
      expect(stage.height - room.bottom, `a card ${height} high`).toBe(box.top - LEGEND_GAP)
      expect(room.height).toBeGreaterThan(100)
    }
  })

  it('is no wider than the column that its rule of room keeps for it', () => {
    expect(CARD.get('max-width')).toMatch(new RegExp(`^min\\(${CARD_WIDTH}px, `))
  })

  it('says the row that is on by a ring round it, not by a colour alone, in a line as high as every other', () => {
    const press = declarations(sheet('ui/states/states.css'), '.states-card__press')
    const on = declarations(sheet('ui/states/states.css'), ".states-card__press[aria-pressed='true']")
    expect(press.get('border')).toBe('0')
    expect(on.get('border')).toBe('1px solid currentColor')
    expect(press.get('height')).toBe('100%')
    expect(press.get('box-sizing')).toBe('border-box')
  })

  it('draws a mark 14 pixels wide at the least, and larger with a larger text', () => {
    for (const side of ['width', 'height']) {
      const [, least, grows] = /^max\((\d+)px, ([\d.]+)em\)$/.exec(MARK.get(side) ?? '') ?? []
      expect(Number(least), side).toBeGreaterThanOrEqual(14)
      expect(Number(grows), side).toBeGreaterThan(1)
    }
  })
})
