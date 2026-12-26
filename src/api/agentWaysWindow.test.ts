import { describe, expect, it } from 'vitest'
import { AGENT_WAYS, agentWayOf } from './agentWays'

/**
 * The commands that open one of the six windows that the view action `open` opens: each has that action as
 * its way and is owed no longer. The action opens no window that saves a file at one key or one press: what the
 * table says of those commands is held by src/api/agentWaysSavingWindows.test.ts, and no row is owed under the
 * word of the action.
 * The page opens each window by the door of its command (src/remote/windowDoors.test.ts), and the action is
 * held and relayed as server/agent/windowTypedHold.test.ts and server/windowOnePage.test.ts say.
 */
const BY_THE_ACTION = [
  'help.shortcuts',
  'help.tutorials',
  'help.learnView',
  'help.tutorial.',
  'file.openFactoryFolder',
  'file.settings',
  'roadmap.show',
  'explain.showPicture',
  'settings.zoneWalls',
  'settings.cardStay',
  'settings.connections',
  'settings.iconPacks',
  'settings.textSize',
  'voice.hearing',
  'voice.choose',
] as const

describe('the table of ways: a window of the app that the view action opens', () => {
  it.each(BY_THE_ACTION)('%s answers the view action "open" and is not owed', (id) => {
    expect(agentWayOf(id)).toEqual({ view: 'open' })
    expect(Object.keys(AGENT_WAYS.owed)).not.toContain(id)
  })

  it('gives every tutorial of the family the same way', () => {
    expect(agentWayOf('help.tutorial.first-steps')).toEqual({ view: 'open' })
  })

  it('leaves no row owed under the word open', () => {
    expect(Object.values(AGENT_WAYS.owed).filter((word) => (word as string) === 'open')).toEqual([])
  })
})
