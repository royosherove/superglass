import { describe, expect, it } from 'vitest'
import { contrast } from '../../model/colors'
import { declarations, sheet } from '../../styles/testing/sheet'
import { colourOf } from '../../styles/testing/themes'

/**
 * The ground of the chip of a name (./nameChip.css) where the chip stands on the card "New pack installed"
 * (../packs/packCard.css): how far it is from the ground of the card, with the pointer away and with the pointer
 * on the card. Each ground is read from the sheet that declares it and followed through the tokens of a theme:
 * no colour is written here and nothing is drawn.
 */

function ground(path: string, selector: string): string {
  const value = declarations(sheet(path), selector).get('background')
  if (value === undefined) throw new Error(`${selector} of ${path} declares no background`)
  return value
}

const CHIP = ground('ui/kit/nameChip.css', '.k-namechip')
const CARD = { away: ground('ui/packs/packCard.css', '.pack-card'), on: ground('ui/packs/packCard.css', '.pack-card__show:hover') }

/** The contrast that the ground of the chip keeps to the ground of the card at the least, by theme and by where the pointer is. */
const TOLD_BY = { dark: { away: 1.23, on: 1.46 }, light: { away: 1.13, on: 1.09 } }

describe('the ground of the chip of a name on the card New pack installed', () => {
  it('is told from the ground of the card with the pointer away and on the card, in the dark colours and in the light ones', () => {
    const tooFaint = (['dark', 'light'] as const).flatMap((theme) =>
      (['away', 'on'] as const)
        .map((pointer) => ({ theme, pointer, least: TOLD_BY[theme][pointer], ratio: contrast(colourOf(theme, CHIP), colourOf(theme, CARD[pointer])) }))
        .filter(({ ratio, least }) => ratio < least),
    )
    expect(tooFaint).toEqual([])
  })

  it('is not the ground of a field to type in', () => {
    expect(CHIP).not.toBe(ground('styles/kit.css', '.k-input'))
  })
})
