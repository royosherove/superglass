// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { registerAllCommands } from '../../commands/defs/index'
import { commandHint } from '../../commands/meta'
import { PLACE_SAYS } from '../../factory/words/leanLines'
import { FACTORY_VIEW_INFO } from './views'

/*
 * What is the difference between the Story view and the Phases view? Each of the two
 * answers it wherever it says what it is for: a story tells work through a drawing that stays as it is, and the
 * phases change the drawing itself. A person meets that sentence in three places: the tab's tip in the classic
 * UI, the place's sentence in the simple UI (its line, and its button at a rest of the pointer), and the second
 * line of the row that goes there in the list of commands.
 */
const STAYS = 'the drawing stays the same'
const CHANGES = /the drawing itself changes? phase by phase/

function saysTheDifference(story: string | undefined, phases: string | undefined): void {
  expect(story).toContain(STAYS)
  expect(phases).toMatch(CHANGES)
}

beforeAll(() => {
  registerAllCommands()
})

describe('Story says that the drawing stays the same, and Phases that the drawing itself changes phase by phase', () => {
  it('in the tips of the classic UI’s two tabs', () => {
    saysTheDifference(FACTORY_VIEW_INFO.story.about, FACTORY_VIEW_INFO.phases.about)
  })

  it('in the simple UI’s sentences of the two places', () => {
    saysTheDifference(PLACE_SAYS.story, PLACE_SAYS.phases)
  })

  it('in the list of commands, under “Go to Story” and “Go to Phases”', () => {
    saysTheDifference(commandHint('factory.view.story'), commandHint('factory.view.phases'))
  })
})
