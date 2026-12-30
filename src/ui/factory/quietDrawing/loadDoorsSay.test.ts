import { describe, expect, it } from 'vitest'
import { FACTORY_VIEW_IDS, FACTORY_VIEW_NAMES } from '../../../api/view'
import { noLoadByAction } from '../../../factory/whileQuiet'
import { createDocument } from '../../../model/defaults'
import { factoryViewParts } from '../slots'

/*
 * What an action in the tab is told where it asks for a load of a drawing in which nothing says how work runs,
 * held against what the window does: the views that the sentence names are the ones that play the load as they open.
 */
describe('what an action is told where it asks for a load of such a drawing', () => {
  it('names the views that play the load as they open, each by its name, and no other', async () => {
    await Promise.all(FACTORY_VIEW_IDS.map((view) => import(`../${view}/index.ts`)))
    const playLoad = FACTORY_VIEW_IDS.filter((view) => factoryViewParts(view).part === 'load').map((view) => FACTORY_VIEW_NAMES[view])
    expect(playLoad.length).toBeGreaterThan(0)
    expect(noLoadByAction(createDocument('Bakery'))).toContain(`(the views ${playLoad.join(' and ')} work the load out as they open)`)
  })
})
