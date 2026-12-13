import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

describe('the area that ends the Library’s index: “AWS” and the cloud makers’ packs', () => {
  const styles = sheet('ui/rail/rail.css')
  const area = declarations(styles, '.rail-library__area')

  it('is set off from the names above it by one line, the line that stands over the foot of the index', () => {
    expect(area.get('border-top')).toBe('1px solid var(--line)')
    expect(declarations(styles, '.rail-library__foot').get('border-top')).toBe(area.get('border-top'))
  })

  it('says its word quietly: in the colour and the size of the counts beside the names', () => {
    const count = declarations(styles, '.rail-library__count')
    expect([area.get('color'), area.get('font-size')]).toEqual([count.get('color'), count.get('font-size')])
  })
})
