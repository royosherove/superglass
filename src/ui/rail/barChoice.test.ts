// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { barPacks, packGroups } from './packGroups'

/*
 * Which packs of shapes stand on the left bar: a person's own ticks, kept in this browser under one key as one
 * object, true or false for a pack's folder. The file reads the key as it loads, so each case loads it anew over what
 * the browser keeps.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.railPacks'
/** The bar before a choice: every pack but Flow, Architecture, the pack that holds only zones and the pack that says it stays off, in the bar's order. */
const BEFORE_A_CHOICE = barPacks().map((pack) => pack.group)
const FOLDERS = packGroups().map((pack) => pack.pack)

/** The ticks loaded over what the browser keeps, with a reader that names the packs on the bar each time it is drawn. */
async function loaded(kept?: string) {
  if (kept !== undefined) localStorage.setItem(KEY, kept)
  vi.resetModules()
  const { forgetBarChoices, setOnBar, useBarChoices } = await import('./barChoice')
  const drawn: string[][] = []
  const Reader = () => {
    drawn.push(barPacks(useBarChoices()).map((pack) => pack.group))
    return null
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(createElement(Reader)))
  return {
    tick: (folders: readonly string[], on: boolean) => act(() => setOnBar(folders, on)),
    /** The bar as it began. */
    reset: () => act(() => forgetBarChoices()),
    onBar: () => drawn[drawn.length - 1],
    drawings: () => drawn.length,
  }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  window.history.replaceState(null, '', '/')
  document.body.replaceChildren()
})

describe('the packs that a person ticked for the left bar', () => {
  it('are, before a choice, every pack but Flow, Architecture, the pack that holds only zones and the packs that say they stay off, “Network”, “Files and programs”, “Data platforms”, “Threat modelling” and “Incident response” among them, in the bar’s order', async () => {
    const { onBar } = await loaded()
    expect(onBar()).toEqual(BEFORE_A_CHOICE)
    expect(onBar()).toHaveLength(FOLDERS.length - 11)
    expect(onBar().filter((name) => name === 'Flow' || name === 'Architecture' || name === 'Cloud' || name === 'Cloudflare services' || name === 'Azure services' || name === 'Google Cloud services' || name === 'Network' || name === 'Files and programs' || name === 'Data platforms' || name === 'Threat modelling' || name === 'Incident response')).toEqual([])
  })

  it('keeps each tick under one key of this browser, true or false for a pack’s folder, and draws again whoever shows the bar', async () => {
    const { tick, onBar, drawings } = await loaded()
    tick(['agents'], false)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false}')
    expect(onBar()).toEqual(BEFORE_A_CHOICE.filter((name) => name !== 'Agents'))
    tick(['flow'], true)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"flow":true}')
    // A general pack that is ticked stands where its category stands: after Access and safety, before C4 model.
    expect(onBar().slice(-5)).toEqual(['Access and safety', 'Flow', 'C4 model', 'Open Factory Spec', 'Abstract bindings'])
    tick(['agents'], true)
    expect(onBar()[0]).toBe('Agents')
    expect(drawings()).toBe(4)
    // A page that loads after the ticks begins with them.
    expect((await loaded()).onBar()).toEqual([...BEFORE_A_CHOICE.slice(0, -3), 'Flow', 'C4 model', 'Open Factory Spec', 'Abstract bindings'])
  })

  it('takes every tick off in one go, and puts every tick on: every pack stands, Flow, Architecture and Cloud in their places', async () => {
    const { tick, onBar } = await loaded()
    tick(FOLDERS, false)
    expect(onBar()).toEqual([])
    expect(Object.values(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, boolean>)).toEqual(FOLDERS.map(() => false))
    tick(FOLDERS, true)
    expect(onBar()).toEqual([...BEFORE_A_CHOICE.slice(0, -3), 'Flow', 'Architecture', 'C4 model', 'Open Factory Spec', 'Cloud', 'Abstract bindings', 'Cloudflare services', 'Azure services', 'Google Cloud services', 'Network', 'Files and programs', 'Data platforms', 'Threat modelling', 'Incident response'])
    expect(onBar()).toHaveLength(FOLDERS.length)
  })

  it('forgets every tick as the bar is put back as it began, from any ticks: the key holds nothing, as in a browser that never chose, and the next tick starts from none', async () => {
    const { tick, reset, onBar, drawings } = await loaded('{"agents":false,"flow":true}')
    expect(onBar()).not.toEqual(BEFORE_A_CHOICE)
    const drawn = drawings()
    reset()
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(onBar()).toEqual(BEFORE_A_CHOICE)
    expect(drawings()).toBe(drawn + 1)
    tick(['tools'], false)
    expect(localStorage.getItem(KEY)).toBe('{"tools":false}')
    // From no pack ticked and from every pack ticked alike.
    for (const on of [false, true]) {
      tick(FOLDERS, on)
      reset()
      expect([localStorage.getItem(KEY), onBar()], String(on)).toEqual([null, BEFORE_A_CHOICE])
    }
    // A page that loads after it begins as one that never chose.
    expect((await loaded()).onBar()).toEqual(BEFORE_A_CHOICE)
  })

  it('follows, in another tab of this browser, the bar put back as it began: the browser says that the key went, and the ticks are read anew', async () => {
    const { onBar } = await loaded('{"agents":false,"flow":true}')
    localStorage.removeItem(KEY)
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: KEY, oldValue: '{"agents":false,"flow":true}', newValue: null })))
    expect(onBar()).toEqual(BEFORE_A_CHOICE)
  })

  it('puts a pack that the ticks do not name on the bar unless it is Flow, Architecture, a pack that holds only zones or one that says it stays off, as a pack that ships later; a folder that no pack has and a value that is neither true nor false change nothing', async () => {
    const { onBar } = await loaded('{"agents":false,"no-such-pack":true,"kiro":"off","c4":0,"architecture":null}')
    expect(onBar()).toEqual(BEFORE_A_CHOICE.filter((name) => name !== 'Agents'))
  })

  it('keeps the pack that holds only zones as it keeps Flow and Architecture: a choice of an earlier day that does not name Cloud leaves it off the bar, its own tick puts it on, with every tick off it is gone, and the bar put back as it began is without it', async () => {
    const { tick, reset, onBar } = await loaded('{"agents":false,"flow":true}')
    expect([onBar().includes('Flow'), onBar().includes('Cloud')]).toEqual([true, false])
    tick(['cloud'], true)
    expect(onBar().slice(-3)).toEqual(['Open Factory Spec', 'Cloud', 'Abstract bindings'])
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"flow":true,"cloud":true}')
    tick(FOLDERS, false)
    expect(onBar()).toEqual([])
    tick(['cloud'], true)
    expect(onBar()).toEqual(['Cloud'])
    reset()
    expect([onBar(), onBar().includes('Cloud')]).toEqual([BEFORE_A_CHOICE, false])
  })

  it('is the bar of before a choice where what the browser keeps cannot be read as such an object', async () => {
    for (const kept of ['', 'not json', 'null', '7', '"agents"', '[false,false]']) {
      expect((await loaded(kept)).onBar(), kept).toEqual(BEFORE_A_CHOICE)
    }
  })

  it('keeps only the folders of packs that ship: a folder that no pack has is in no tick that is written back', async () => {
    const { tick, onBar } = await loaded('{"agents":false,"no-such-pack":true,"a-pack-that-shipped-once":false}')
    expect(onBar()).toEqual(BEFORE_A_CHOICE.filter((name) => name !== 'Agents'))
    tick(['tools'], false)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"tools":false}')
  })

  it('passes over a list, and takes an object of more than 500 folders as no choice', async () => {
    const list = await loaded('[false,true]')
    expect(list.onBar()).toEqual(BEFORE_A_CHOICE)
    list.tick(['agents'], false)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false}')
    /** Agents without its tick, among `count` folders in all. */
    const folders = (count: number) => JSON.stringify({ agents: false, ...Object.fromEntries(Array.from({ length: count - 1 }, (_, at) => [`folder-${at}`, true])) })
    expect((await loaded(folders(500))).onBar(), '500 folders').toEqual(BEFORE_A_CHOICE.filter((name) => name !== 'Agents'))
    expect((await loaded(folders(501))).onBar(), '501 folders').toEqual(BEFORE_A_CHOICE)
  })

  it('follows a tick made in another tab of this browser, and lays its own next tick over it', async () => {
    const { tick, onBar, drawings } = await loaded()
    /** The browser tells this tab that another one wrote under `key`, or cleared all that it kept (no key). */
    const told = (key: string | null) => act(() => void window.dispatchEvent(new StorageEvent('storage', { key })))
    localStorage.setItem(KEY, '{"agents":false}')
    told(KEY)
    expect(onBar()).toEqual(BEFORE_A_CHOICE.filter((name) => name !== 'Agents'))
    tick(['flow'], true)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"flow":true}')
    // What another key keeps is not the bar's: nothing is drawn again.
    const drawn = drawings()
    told('superglass.card')
    expect(drawings()).toBe(drawn)
    localStorage.clear()
    told(null)
    expect(onBar()).toEqual(BEFORE_A_CHOICE)
  })

  it('begins with the bar of before a choice in a practice session of a tutorial, whatever the browser keeps, and writes nothing', async () => {
    const kept = '{"agents":false,"flow":true}'
    const { onBar } = await loaded(kept)
    const { beginPractice, leavePracticePage, runPractice } = await import('../../persistence/practice')
    expect(onBar()).not.toEqual(BEFORE_A_CHOICE)
    window.history.replaceState(null, '', '/?tutorial=first-steps')
    expect(beginPractice()).not.toBeNull()
    let end = () => {}
    act(() => {
      end = runPractice()
    })
    expect(onBar()).toEqual(BEFORE_A_CHOICE)
    act(() => end())
    leavePracticePage()
    expect(localStorage.getItem(KEY)).toBe(kept)
  })
})
