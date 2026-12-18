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
