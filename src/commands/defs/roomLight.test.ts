// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { commandHint, commandMeta, commandUnavailable } from '../meta'
import { paletteRows } from '../palette/model'
import { allCommands, getCommand, isEnabled, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { resetApp, toasts } from './testkit'

/*
 * "Spotlight while presenting" (what is at work stands out and the rest is slightly dimmed, by a
 * switch a person can turn at any time): the switch `useUI.roomLight` as the browser keeps it,
 * and the one command that turns it. What the switch does to the stage is held where it is decided
 * (src/factory/stage.test.ts, "in front of a room").
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SPOTLIGHT = 'factory.present.spotlight'
const KEY = 'superglass.roomLight'

/** A fresh copy of the interface's store, as a page load makes it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  const { useUI: fresh } = await import('../../store/uiStore')
  return () => fresh.getState()
}

describe('the switch of the spotlight, as the browser keeps it', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('is on at first and writes nothing until a person chooses', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    expect(ui().roomLight).toBe(true)
    ui().setRoomLight(true)
    expect(storage.items.has(KEY)).toBe(false)
  })

  it('keeps what a person chose over a reload, either way', async () => {
    const storage = memoryStorage()
    const ui = await load(storage)
    ui().setRoomLight(false)
    expect(storage.items.get(KEY)).toBe('off')
    const again = await load(storage)
    expect(again().roomLight).toBe(false)
    again().setRoomLight(true)
    expect(storage.items.get(KEY)).toBe('on')
    expect((await load(storage))().roomLight).toBe(true)
  })
})

describe('the command "Spotlight while presenting"', () => {
  beforeAll(() => registerAllCommands())
  beforeEach(() => {
    resetApp()
    useUI.setState({ roomLight: true })
    useRun.setState({ motion: 'beats' })
  })
  afterEach(() => {
    useUI.setState({ roomLight: true, presenting: false, appMode: 'factory' })
    useRun.setState({ motion: 'beats' })
  })

  const command = () => getCommand(SPOTLIGHT)!
  /** The ids the list of commands answers with, best first. */
  const found = (typed: string): string[] => paletteRows(allCommands(), typed).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))

  it('is a row of Factory in AI factory, with a tick, a hint and no key, after the factory’s own commands', () => {
    expect(command()).toMatchObject({ title: 'Spotlight while presenting', group: 'Factory' })
    expect(command().keys).toBeUndefined()
    expect(command().hidden).toBeFalsy()
    expect(commandMeta(SPOTLIGHT)?.only).toBeUndefined()
    expect(commandHint(SPOTLIGHT)).toBe('What is active stands out, the rest steps back a little')
    const factory = allCommands().filter((c) => c.group === 'Factory').map((c) => c.id)
    expect(factory.indexOf(SPOTLIGHT)).toBeGreaterThan(factory.indexOf('factory.present'))
  })

  it('turns the kept switch, and its tick says which way it stands', () => {
    expect(command().checked?.()).toBe(true)
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(false)
    expect(command().checked?.()).toBe(false)
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(true)
    expect(command().checked?.()).toBe(true)
  })

  it('runs while nobody presents and says what presenting will then show; one sentence stands at a time', () => {
    expect(isEnabled(command())).toBe(true)
    runCommand(SPOTLIGHT)
    expect(toasts()).toEqual(['Spotlight is off: while you present, the whole drawing is shown as it is.'])
    runCommand(SPOTLIGHT)
    expect(toasts()).toEqual(['Spotlight is on: while you present, what is active stands out and the rest steps back a little.'])
  })

  it('in front of a room says nothing: the stage shows what changed', () => {
    useUI.setState({ presenting: true })
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(false)
    expect(toasts()).toEqual([])
  })

  it('is turned with a run that goes in time as with one that goes in steps: not greyed, and its tick follows', () => {
    useRun.setState({ motion: 'time' })
    expect(isEnabled(command())).toBe(true)
    expect(commandUnavailable(SPOTLIGHT)).toBeUndefined()
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(false)
    expect(command().checked?.()).toBe(false)
    runCommand(SPOTLIGHT)
    expect(command().checked?.()).toBe(true)
  })

  it('says nothing that is true of a story alone: its words name no step', () => {
    const words = [commandHint(SPOTLIGHT) ?? '']
    for (let turned = 0; turned < 2; turned++) {
      runCommand(SPOTLIGHT)
      words.push(...toasts())
    }
    expect(words).toHaveLength(3)
    for (const sentence of words) expect(sentence).not.toMatch(/\bsteps? (of|in)\b|\bstory\b|each step/i)
    // No longer than the words they take the place of.
    expect(words[0].length).toBeLessThanOrEqual(62)
    expect(Math.max(words[1].length, words[2].length)).toBeLessThanOrEqual(101)
  })

  it('runs in Basic, where it is a row of View, and its tick follows the kept switch', () => {
    useUI.setState({ appMode: 'basic' })
    expect(command()).toMatchObject({ title: 'Spotlight while presenting', group: 'View' })
    expect(command().keys).toBeUndefined()
    expect(isEnabled(command())).toBe(true)
    expect(commandUnavailable(SPOTLIGHT)).toBeUndefined()
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(false)
    expect(command().checked?.()).toBe(false)
    runCommand(SPOTLIGHT)
    expect(command().checked?.()).toBe(true)
  })

  it('says in Basic what holds in Basic, in the room of the words of AI factory', () => {
    useUI.setState({ appMode: 'basic' })
    const hint = commandHint(SPOTLIGHT)
    expect(hint).toBe('What the view shows whole stands out, the rest steps back')
    expect(hint?.length).toBeLessThanOrEqual(62)
    runCommand(SPOTLIGHT)
    expect(toasts()).toEqual(['Spotlight is off: while you present, the whole drawing is shown as it is.'])
    runCommand(SPOTLIGHT)
    expect(toasts()).toEqual(['Spotlight is on: while you present, what a view shows whole stands out; the rest steps back.'])
    expect(toasts()[0].length).toBeLessThanOrEqual(101)
    // Turned off in the other interface: the sentence of Basic does not stand beside the one of off.
    useUI.setState({ appMode: 'factory' })
    runCommand(SPOTLIGHT)
    expect(toasts()).toEqual(['Spotlight is off: while you present, the whole drawing is shown as it is.'])
  })

  it('in front of a room in Basic says nothing: the stage shows what changed', () => {
    useUI.setState({ appMode: 'basic' })
    useUI.setState({ presenting: true })
    runCommand(SPOTLIGHT)
    expect(useUI.getState().roomLight).toBe(false)
    expect(toasts()).toEqual([])
  })

  it('is among the answers of the list of commands in Basic for spotlight, dim and highlight', () => {
    useUI.setState({ appMode: 'basic' })
    for (const typed of ['spotlight', 'dim', 'highlight']) expect(found(typed), typed).toContain(SPOTLIGHT)
    expect(found('spotlight')[0]).toBe(SPOTLIGHT)
  })

  it('is in the registry once and at its place after a change of the interface and back, filed where the interface that is open looks for it', () => {
    const before = allCommands().map((c) => c.id)
    expect(before.filter((id) => id === SPOTLIGHT)).toHaveLength(1)
    useUI.setState({ appMode: 'basic' })
    const basic = allCommands().map((c) => c.id)
    // Basic holds what AI factory holds, in the same order, but for what comes and goes with a view of AI factory.
    expect(basic.filter((id) => id === SPOTLIGHT)).toHaveLength(1)
    expect(basic).toEqual(before.filter((id) => basic.includes(id)))
    expect(command().group).toBe('View')
    useUI.setState({ appMode: 'factory' })
    expect(allCommands().map((c) => c.id)).toEqual(before)
    expect(command().group).toBe('Factory')
  })

  it('is among the answers of the list of commands for the owner’s own words, and first for its name', () => {
    for (const typed of ['highlight', 'dim', 'active', 'checkbox']) expect(found(typed), typed).toContain(SPOTLIGHT)
    expect(found('spotlight')[0]).toBe(SPOTLIGHT)
  })
})
