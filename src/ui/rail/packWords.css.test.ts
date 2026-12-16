import { expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

it('breaks a word that is longer than its line on a pack\u2019s page, in the name of the pack and in what it says, so that nothing of it is cut', () => {
  const styles = sheet('ui/rail/rail.css')
  for (const place of ['.rail-pack__name', '.rail-pack__body > p']) expect(declarations(styles, place).get('overflow-wrap'), place).toBe('anywhere')
})

it('breaks such a word in the title of a pack\u2019s section too, so that the arrow of the title stays in sight', () => {
  expect(declarations(sheet('ui/rail/rail.css'), '.picks__title').get('overflow-wrap')).toBe('anywhere')
})

it('breaks a word that is longer than a tooltip inside the tooltip, so that what a pack says does not run out of its box', () => {
  expect(declarations(sheet('styles/kit.css'), '.k-tooltip').get('overflow-wrap')).toBe('anywhere')
})
