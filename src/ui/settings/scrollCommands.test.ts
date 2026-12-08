// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { resetApp } from '../../commands/defs/testkit'
import { commandMeta } from '../../commands/meta'
import { getCommand, runCommand } from '../../commands/registry'
import { SCROLLS } from '../../pointer/scroll'
import { loadSample } from '../../samples'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { chooseGesture, resetGestures } from './choices'
import { isSaid, resetScroll, scrollInUse } from './scrollChoices'
import { SCROLL_COMMANDS } from './scrollCommands'

/*
 * The three commands of what scrolling on the diagram does, on the real registry: what each is called, that the
 * one in force is ticked, what each does and says.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  // A browser that keeps nothing: what the store read of the last case's is read anew, as when all was cleared.
  window.dispatchEvent(new StorageEvent('storage', { key: null }))
  resetApp(loadSample('ticket-to-pull-request')!)
  resetScroll()
  resetGestures()
})

const command = (scroll: (typeof SCROLLS)[number]) => getCommand(SCROLL_COMMANDS[scroll].id)!
const messages = () => useUI.getState().toasts.map((toast) => toast.message)
const ticked = () => SCROLLS.filter((scroll) => command(scroll).checked?.())

describe('the three commands of scrolling', () => {
  it('are called by what scrolling will do, stand in View, and have no key', () => {
    expect(SCROLLS.map((scroll) => [command(scroll).id, command(scroll).title, command(scroll).group, command(scroll).keys])).toEqual([
      ['settings.scrollZooms', 'Scrolling zooms the diagram', 'View', undefined],
      ['settings.scrollPans', 'Scrolling pans the diagram, as on a track pad', 'View', undefined],
      ['settings.scrollByDevice', 'Scrolling: mouse zooms, track pad pans', 'View', undefined],
    ])
  })

  it('are found by a person’s words for scrolling and by no word that leads to another command', () => {
    for (const scroll of SCROLLS) {
      expect(command(scroll).keywords).toBe('scroll scrolling wheel magic smooth two fingers')
      expect(commandMeta(command(scroll).id)?.hint).toBeUndefined()
    }
  })

  it('tick the one in force: “Zooms” with nothing set', () => {
    expect(ticked()).toEqual(['zoom'])
    runCommand(SCROLL_COMMANDS.byDevice.id)
    expect(ticked()).toEqual(['byDevice'])
    runCommand(SCROLL_COMMANDS.pan.id)
    expect(ticked()).toEqual(['pan'])
  })

  it('make the choice at once and say what scrolling does now, one message at a time', () => {
    runCommand(SCROLL_COMMANDS.byDevice.id)
    expect(scrollInUse()).toBe('byDevice')
    expect(messages()).toEqual(['A mouse wheel zooms and two fingers on a track pad pan. A Magic Mouse or a smooth wheel is taken for a track pad.'])
    runCommand(SCROLL_COMMANDS.pan.id)
    expect(messages()).toEqual(['Scrolling pans, with a mouse wheel too. To zoom, pinch, or hold Ctrl and scroll.'])
    runCommand(SCROLL_COMMANDS.zoom.id)
    expect(scrollInUse()).toBe('zoom')
    expect(messages()).toEqual(['Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, drag on empty space.'])
  })

  it('name the pan by the gesture this person gave it', () => {
    chooseGesture('pan', 'rightDrag')
    runCommand(SCROLL_COMMANDS.zoom.id)
    expect(messages().at(-1)).toBe('Scrolling zooms about the pointer, with any mouse and with two fingers. To pan, right-drag.')
  })

  it('a choice by a command is a choice made here: the word about the default is owed no more', () => {
    expect(isSaid('zoomed')).toBe(false)
    runCommand(SCROLL_COMMANDS.zoom.id)
    expect(isSaid('zoomed')).toBe(true)
  })
})
