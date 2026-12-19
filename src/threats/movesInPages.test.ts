import { describe, expect, it } from 'vitest'
import { bulletsOf, onOneLine, read } from '../testing/pages'
import { ROWS_BOUND } from './check'
import { moveSaid } from './moves'
import { INSIDE_LISTED } from './text'

/** The row of a page's table that holds these letters. */
const rowWith = (page: string, letters: string): string => read(page).split('\n').find((line) => line.startsWith('|') && line.includes(letters)) ?? ''

describe.each([
  ['docs/cli.md', ' threats <diagram>` |'],
  ['docs/mcp.md', '| `get_threat_model` |'],
])('the row of %s on the list of a threat model', (page, letters) => {
  it('says which flows that cross say a move, in the words of the list', () => {
    expect(rowWith(page, letters)).toContain(`each flow that crosses and changes its level says whether it ${moveSaid('falls')} or ${moveSaid('climbs')}; one that ${moveSaid('stays')} says neither`)
  })

  it('says the line of a diagram inside a shape that shows levels, and how many such lines the list has', () => {
    expect(rowWith(page, letters)).toContain(`A diagram inside a shape that shows levels has a line of its own, with its name: ${INSIDE_LISTED} such lines at the most, then a count of the rest`)
  })
})

describe('docs/api.md on what the answer about a threat model read', () => {
  it('names the levels of the diagrams inside shapes with their bound and the count of the rest', () => {
    const bullet = onOneLine(bulletsOf(read('docs/api.md')).find((one) => one.startsWith('- `read` is what was read')) ?? '')
    expect(bullet).toContain(`\`levelsInside\` has one entry for each diagram inside a shape that shows levels (at most ${ROWS_BOUND}; \`levelsInsideUnlisted\` counts the rest)`)
  })
})

describe('the pages on a flow that skips a level of trust', () => {
  const SKIPS = 'A flow that crosses a trust boundary skips a level where the two layers it joins and a layer it passes each hold a trust boundary'

  it('docs/cli.md says that a flow which skips a level crosses a trust boundary, which layers hold one, and that a layer without one is no level', () => {
    expect(rowWith('docs/cli.md', ' threats <diagram>` |')).toContain(`${SKIPS}; a layer without one is no level.`)
  })

  it('docs/api.md says it of the rows, with the layers a row names, where a layer without a trust boundary leaves no row, and that a row can stand where the answer names no levels', () => {
    const bullet = onOneLine(bulletsOf(read('docs/api.md')).find((one) => one.startsWith('- `rows` is what to look at')) ?? '')
    expect(bullet).toContain(`${SKIPS}; the row names only the passed layers that hold one.`)
    expect(bullet).toContain('A layer without a trust boundary is no level: a flow that begins or ends on one, or that passes only such layers, has no such row, and such a layer elsewhere in the diagram takes no such row away, so a row can stand in a diagram whose levels the answer does not name (`read.levels`, `read.levelsInside`).')
  })
})

describe('docs/design-document.md on the part Threat model', () => {
  it('says the line of a diagram inside a shape that shows levels, and how many such lines the part has', () => {
    expect(rowWith('docs/design-document.md', '| Threat model |')).toContain(`with a line of its own for each diagram inside a shape that shows levels (${INSIDE_LISTED} at the most, then a count of the rest)`)
  })
})
