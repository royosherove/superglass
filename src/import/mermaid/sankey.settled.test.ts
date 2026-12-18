import { describe, expect, it } from 'vitest'
import { checkDiagram } from '../../api/check'
import { withSankeysSettled } from '../../geometry/sankeySettle'
import { sankeyOfFile } from './sankey'

/* The drawing of a Mermaid Sankey file is laid as the app lays it: nothing is left for the first opening to settle. */

const FLOWS = ['sankey-beta', 'Mill,Bakery,5', 'Mill,Feed,3', 'Bakery,Shops,2', 'Bakery,Market,2', 'Feed,Farms,1', 'Shops,Homes,2', 'Market,Homes,1'].join('\n')

describe('the drawing of a Mermaid Sankey file', () => {
  it('is settled: settling it once more hands back the very drawing', () => {
    const opened = sankeyOfFile('flows.mmd', FLOWS)
    if (!('doc' in opened)) throw new Error('the file did not open')
    expect(withSankeysSettled(undefined, opened.doc)).toBe(opened.doc)
  })

  it('has no shape over another: the check of the drawing finds no overlap', () => {
    const opened = sankeyOfFile('flows.mmd', FLOWS)
    if (!('doc' in opened)) throw new Error('the file did not open')
    const found = checkDiagram(opened.doc)
    expect(JSON.stringify(found)).not.toMatch(/overlap/i)
  })
})
