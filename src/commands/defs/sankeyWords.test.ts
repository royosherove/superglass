import { describe, expect, it } from 'vitest'
import { madeFromRows as saidByTheModel } from '../../model/sankeyRowsSaid'
import { madeFromRows } from './sankeyWords'

describe('the words of a Sankey about the rows of a table', () => {
  it('are written once: the app says the sentence that the command line says', () => {
    expect(madeFromRows).toBe(saidByTheModel)
  })
})
