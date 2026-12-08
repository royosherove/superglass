// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../../extend/builtInKinds'
import { forgetExtensions } from '../../../extend/client'
import { forgetTaking, registerTaker, takenIds } from '../../../extend/taking'
import { holdKind } from '../../../extend/testkit'
import { viewKind } from '../../../extend/view/kind'
import { exampleFiles } from '../../../extend/view/testing'
import { factoryViewParts } from '../slots'
import { holdBuiltInViews, holdViewToContract } from '../viewContract.test'
import { allViews, viewRow } from '../viewList'
import { entryIds } from './entries'
import { take } from './index'
import { costs } from './testing'

/*
 * The host of described views is one more member of the contract the five keep (the plan of "extend", section
 * 3: "one test file holds all of them to it"). The two helpers are the views' own (../viewContract.test.ts):
 * `holdViewToContract` holds a view that is on the list, `holdBuiltInViews` loads the five views' folders and
 * holds each. Importing that file brings its own tests with it: they run here once more, beside these.
 */

describe('the host of described views, held as the five are', () => {
  it('"Costs", taken in, keeps the contract of a row and its parts: the views\' own helper holds it', () => {
    const one = take(costs())
    try {
      holdViewToContract('x-costs')
      // What the helper reads of it: a card and a dock, no suggestions, the load, no key.
      const parts = factoryViewParts('x-costs')
      expect(parts.Card).toBeDefined()
      expect(parts.Dock).toBeDefined()
      expect(parts.suggestions).toBeUndefined()
      expect(viewRow('x-costs')?.command).toBe('factory.view.x-costs')
    } finally {
      one.giveBack()
    }
    expect(viewRow('x-costs')).toBeUndefined()
  })

  it('the kind "view" is held by the kit of extensions with the five held by `holdBuiltInViews`', async () => {
    registerBuiltInKinds()
    const stopTaker = registerTaker('view', take)
    try {
      const examples = (await viewKind.examples?.()) ?? []
      const hostile = Object.entries(exampleFiles('hostile')).map(([name, extension]) => ({ name, extension }))
      await holdKind('view', {
        builtIn: holdBuiltInViews,
        examples,
        hostile,
        lists: () => ({ rows: allViews().map((row) => [row.view, row.name]), entries: entryIds(), parts: Object.keys(factoryViewParts('x-costs')) }),
        // The example is changed as an agent would change it: one column more, the same name.
        change: (extension) => {
          const next = JSON.parse(JSON.stringify(extension)) as { content: { dock: { blocks: Array<{ columns: string[] }> } } }
          next.content.dock.blocks[0].columns.push('tokens')
          return next
        },
      })
      expect(takenIds()).toEqual([])
      expect(viewRow('x-costs')).toBeUndefined()
    } finally {
      stopTaker()
      forgetTaking()
      await forgetExtensions()
    }
  })
})
