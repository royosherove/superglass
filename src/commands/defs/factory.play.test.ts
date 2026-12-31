// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PLAY_ALL_TITLE } from '../../factory/words/loadTitles'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { factoryViewParts } from '../../ui/factory/slots'
import { viewHasTab } from '../../ui/factory/views'
import { FACTORY_ONLY } from '../interface'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

/*
 * "play" typed whole in the palette (a word that led with
 * a command before the fifth view came leads with it still). The word is the run's play and pause, the command of
 * the key P; "Play all the work from the start" came with Bottleneck, under a shorter title that began with the same word,
 * so by the titles alone it stood first and Enter left the open view for Bottleneck with the load playing.
 *
 * Held on the registry as a page starts: the app's own commands, the fifth view on the strip from the first paint
 *, nothing registered by a view's folder and no view made to wait. ./factory.test.ts holds the word
 * of a view that waits for its card, ./views.test.ts with every view's own commands in the registry.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const PLAYS = 'run.toggle'
const STREAM = 'factory.stream'

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const found = (query: string) => paletteRows(allCommands(), query).filter((row): row is PaletteItem => row.type === 'command')
const ids = (query: string) => found(query).map((row) => row.command.id)

describe('“play” typed whole in the palette, as a page starts', () => {
  it('has both commands that begin with the word in the list, and both can run', () => {
    expect(factoryViewParts('bottleneck')).toEqual({})
    expect(viewHasTab('bottleneck')).toBe(true)
    const rows = found('play')
    for (const id of [PLAYS, STREAM]) expect(rows.find((row) => row.command.id === id), id).toMatchObject({ enabled: true })
  })

  it('leads with “Play or pause the scenario” in each of AI factory’s five views, the stream’s command under it', () => {
    for (const view of FACTORY_VIEWS) {
      useUI.setState({ appMode: 'factory', factoryView: view })
      for (const typed of ['play', 'Play', 'PLAY', ' play ']) {
        const rows = found(typed)
        expect(rows[0], `“${typed}” in ${view}`).toMatchObject({ command: { id: PLAYS, title: 'Play or pause the scenario' }, enabled: true })
        expect(rows[1].command.id, `“${typed}” in ${view}, the second row`).toBe(STREAM)
      }
    }
  })

  it('leaves the stream its own words: its title, and the words only it has', () => {
    for (const view of FACTORY_VIEWS) {
      useUI.setState({ appMode: 'factory', factoryView: view })
      for (const typed of ['play the whole stream', 'whole stream', 'play stream', 'play whole']) expect(ids(typed)[0], `“${typed}” in ${view}`).toBe(STREAM)
      expect(found('play the whole stream')[0].command.title).toBe(PLAY_ALL_TITLE)
    }
  })

  it('leads with the data flow’s play in Basic, as it did: the run’s play is greyed there, under everything with the word that can run', () => {
    useUI.setState({ appMode: 'basic' })
    const rows = found('play')
    expect(rows[0]).toMatchObject({ command: { id: 'flow.toggle', title: 'Play data flow' }, enabled: true })
    const at = rows.findIndex((row) => row.command.id === PLAYS)
    expect(at).toBeGreaterThan(0)
    expect(rows[at]).toMatchObject({ enabled: false, blocked: true, hint: FACTORY_ONLY })
    expect(rows.slice(at).filter((row) => row.enabled && !row.also).map((row) => row.command.id)).toEqual([])
    // Back in AI factory, where the commands were registered again with their keys, the word is the run's still.
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    expect(ids('play').slice(0, 2)).toEqual([PLAYS, STREAM])
  })
})
