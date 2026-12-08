// @vitest-environment jsdom
import { act } from 'react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { placeInPage, takeOutOfPage } from '../../ui/agent/testing/panelDom'
import { Toasts } from '../../ui/Toasts'
import { registerEveryCommand } from '../defs/everyCommand'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * "Said earlier" is the simple UI's own name for the list of everything the app said in a page. The command
 * that opens it is "Show recent messages", which the pop-ups register as they mount (src/ui/Toasts.tsx): the
 * table of first rows (./firstRows.ts) stands on the commands that are registered at the page's start and does
 * not hold it. Here the pop-ups are mounted beside every command of the app and of the five views: typed into
 * the list of commands, the name finds the command, and "earlier" alone leads with the row it always led with.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: ReturnType<typeof placeInPage>

beforeAll(async () => {
  await registerEveryCommand()
  page = placeInPage()
  act(() => page.root.render(<Toasts />))
}, 240_000)

afterAll(() => takeOutOfPage(page))

/** The command of the first row of the list for what is typed, in Build as the example opens. */
function firstRow(typed: string): string | undefined {
  enter('B0')
  return listed(offered(), typed)[0]?.command.id
}

describe('“said earlier”, typed into the list of commands', () => {
  it('finds the command that opens that list, “Show recent messages”, as its first row', () => {
    expect(firstRow('said earlier')).toBe('help.messages')
  })

  it('leaves “earlier” alone with the row it led with before the name was a keyword, the chat’s history (a guard)', () => {
    expect(firstRow('earlier')).toBe('agent.history')
  })
})
