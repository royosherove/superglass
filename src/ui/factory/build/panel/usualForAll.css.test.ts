import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../../../styles/testing/sheet'

/**
 * What the sheets say of "Put the usual numbers back for everything here": it stands
 * in the flow of the rows, on a line of its own, and nothing lifts it onto what stands before them. Where it is
 * among the rows is held by usualForAll.test.tsx; what a window paints is measured in the app.
 */

const css = sheet('ui/factory/build/panel/panel.css')
const connectors = sheet('ui/factory/build/panel/connectors.css')

describe('the sheet of the button that puts every usual number back', () => {
  it('leaves it in the flow of the rows: nothing lifts it over what stands before them', () => {
    const says = declarations(css, '.bf-all')
    expect([...says.keys()].filter((property) => ['position', 'top', 'right', 'bottom', 'left', 'margin', 'margin-top', 'transform', 'float'].includes(property))).toEqual([])
  })

  it('gives it the right end of a line of its own, in the shapes’ rows and in the connectors’', () => {
    expect(declarations(css, '.bf-all').get('align-self')).toBe('flex-end')
    for (const rows of [declarations(css, '.bf-rows'), declarations(connectors, '.bc-rows')]) {
      expect(rows.get('display')).toBe('flex')
      expect(rows.get('flex-direction')).toBe('column')
    }
  })
})
