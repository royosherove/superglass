// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { doc } from '../../commands/defs/testkit'
import { BASIC_PLACE, classicBarsHere, escCloses, escLetGo, forgetClassicBars, layEscDoor, layRewording, nameLeads, nameLeadsHere, placeNow, placeOf, saidInUse, setClassicBars } from './leanPlace'
import type { LetGo } from './leanPlace'

/* Where a person is in the simple UI (UI-v2): asked of the interface's store at the instant it is asked. */

afterEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  layEscDoor(null)
})

describe('the open place of the simple UI', () => {
  it('is the open view while the interface is AI factory, a view that was added among them, and Basic in the plain interface, whatever view stands open under it', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    expect(placeNow()).toBe('observe')
    useUI.setState({ factoryView: 'x-costs' })
    expect(placeNow()).toBe('x-costs')
    useUI.setState({ appMode: 'basic' })
    expect([placeNow(), BASIC_PLACE]).toEqual(['basic', 'basic'])
    expect(placeOf({ appMode: 'factory', factoryView: 'build' })).toBe('build')
  })
})

describe('the door of the simple UI’s words, for a sentence that is read outside its two lines', () => {
  const CLASSIC = 'Opens the Agent tab, ready to type. Again for Design'
  const reworded = (sentence: string): string => sentence.replace('the Agent tab', 'the chat')

  afterEach(() => {
    layRewording(null)
    startShell('full')
  })

  it('answers the sentence as it is written while the classic UI is in use, also where a rewording is laid, and in the simple UI until the folder has laid one; then it answers the simple UI’s words; a second line that is not there stays away', () => {
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    startShell('lean')
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    layRewording(reworded)
    expect(saidInUse(CLASSIC)).toBe('Opens the chat, ready to type. Again for Design')
    expect(saidInUse(undefined)).toBeUndefined()
    startShell('full')
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    expect(saidInUse(undefined)).toBeUndefined()
  })
})

describe('Escape’s door of the simple UI', () => {
  it('with no door laid, asked, answers that nothing was closed, and what a press let go is told to nobody (a guard)', () => {
    expect(escCloses()).toBeNull()
    expect(() => escLetGo('tool', doc())).not.toThrow()
  })

  it('with a door laid has the folder close its next thing and answers what that was; hands it what a press let go with the document as it stood; and with the door taken away answers nothing again', () => {
    const told: Array<[LetGo, boolean]> = []
    const before = doc()
    const closes = ['panel', 'page', null] as const
    let asked = 0
    layEscDoor({ closeNext: () => closes[asked++], letGo: (what, was) => void told.push([what, was === before]) })
    expect([escCloses(), escCloses(), escCloses()]).toEqual(['panel', 'page', null])
    escLetGo('out', before)
    expect(told).toEqual([['out', true]])
    layEscDoor(null)
    expect([escCloses(), asked]).toEqual([null, 3])
  })
})

describe('the classic bars of the simple UI, by place', () => {
  const KEY = 'superglass.lean.bars'
  /** How often the browser was asked for the key, or told it, by a spy's calls. */
  const ofKey = (calls: unknown[][]): number => calls.filter(([key]) => key === KEY).length

  beforeEach(() => {
    localStorage.clear()
    startShell('lean')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    forgetClassicBars()
    startShell(null)
    localStorage.clear()
  })

  it('keeps “Advanced bars here” for each place apart: on in Build it is off in Story and in Basic, and the browser’s object holds Build alone; off again, Build is out of it; a page that starts reads what was kept when it is first asked, once, and takes nothing but “on”', async () => {
    setClassicBars('build', true)
    expect([classicBarsHere('build'), classicBarsHere('story'), classicBarsHere(BASIC_PLACE)]).toEqual([true, false, false])
    expect(localStorage.getItem(KEY)).toBe('{"build":true}')
    // With no place named it answers for the open one.
    useUI.setState({ appMode: 'factory', factoryView: 'story' })
    expect(classicBarsHere()).toBe(false)
    useUI.setState({ factoryView: 'build' })
    expect(classicBarsHere()).toBe(true)
    setClassicBars('x-costs', true)
    setClassicBars('build', false)
    expect([classicBarsHere('build'), localStorage.getItem(KEY)]).toEqual([false, '{"x-costs":true}'])

    // A page that starts in the simple UI: the files anew, over what the browser keeps.
    localStorage.setItem(KEY, '{"build":true,"observe":"yes","story":false}')
    const read = vi.spyOn(Storage.prototype, 'getItem')
    vi.resetModules()
    const choice = await import('../../store/shellChoice')
    const fresh = await import('./leanPlace')
    choice.startShell('lean')
    expect(ofKey(read.mock.calls)).toBe(0)
    expect([fresh.classicBarsHere('build'), fresh.classicBarsHere('observe'), fresh.classicBarsHere('story')]).toEqual([true, false, false])
    expect(ofKey(read.mock.calls)).toBe(1)
  })

  it('reads nothing as the file loads; and while the classic UI is in use it answers “off”, reads nothing and writes nothing (a guard)', async () => {
    localStorage.setItem(KEY, '{"build":true}')
    const [read, write] = [vi.spyOn(Storage.prototype, 'getItem'), vi.spyOn(Storage.prototype, 'setItem')]
    vi.resetModules()
    const fresh = await import('./leanPlace')
    expect(fresh.classicBarsHere('build')).toBe(false)
    fresh.setClassicBars('story', true)
    fresh.forgetClassicBars()
    expect([ofKey(read.mock.calls), ofKey(write.mock.calls)]).toEqual([0, 0])
  })

  it('forgets every place’s classic bars at once, and the browser’s object is empty; with none kept, forgetting writes nothing', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    forgetClassicBars()
    expect(ofKey(write.mock.calls)).toBe(0)
    setClassicBars('build', true)
    setClassicBars('observe', true)
    forgetClassicBars()
    expect([classicBarsHere('build'), classicBarsHere('observe'), localStorage.getItem(KEY)]).toEqual([false, false, '{}'])
  })
})

describe('where Enter and a double press open a name in place', () => {
  const selects = (nodeIds: string[], edgeIds: string[] = []): void => useUI.setState({ selection: { nodeIds, edgeIds } })
  /** The places where the name leads now, asked of each view of the app's own list and of the plain interface. */
  function leadsIn(): string[] {
    const places: string[] = []
    for (const factoryView of FACTORY_VIEWS) {
      useUI.setState({ appMode: 'factory', factoryView })
      if (nameLeads()) places.push(factoryView)
    }
    useUI.setState({ appMode: 'basic' })
    if (nameLeads()) places.push(BASIC_PLACE)
    return places
  }

  afterEach(() => {
    startShell('full')
    selects([])
    vi.restoreAllMocks()
  })

  it('the name leads in the simple UI, in Build and on a plain diagram, with one thing selected; not in the six other places, not with several things or none, not in the classic UI', () => {
    startShell('lean')
    expect(FACTORY_VIEWS).toHaveLength(7)
    selects(['a'])
    expect(leadsIn(), 'one shape').toEqual(['build', BASIC_PLACE])
    selects([], ['ab'])
    expect(leadsIn(), 'one connector').toEqual(['build', BASIC_PLACE])
    const notOne: Array<[string[], string[]]> = [[[], []], [['a', 'b'], []], [[], ['ab', 'bc']], [['a'], ['ab']]]
    for (const [nodeIds, edgeIds] of notOne) {
      selects(nodeIds, edgeIds)
      expect(leadsIn(), `${nodeIds.length} shapes and ${edgeIds.length} connectors`).toEqual([])
    }
    startShell('full')
    selects(['a'])
    expect(leadsIn(), 'the classic UI').toEqual([])
  })

  it('names lead in a place whatever is selected there: in the simple UI in Build and on a plain diagram, with nothing selected and with several things; in none of the six other places, and nowhere in the classic UI', () => {
    const here = (): string[] => {
      const places: string[] = FACTORY_VIEWS.filter((factoryView) => {
        useUI.setState({ appMode: 'factory', factoryView })
        return nameLeadsHere()
      })
      useUI.setState({ appMode: 'basic' })
      return nameLeadsHere() ? [...places, BASIC_PLACE] : places
    }
    startShell('lean')
    expect(here(), 'nothing selected').toEqual(['build', BASIC_PLACE])
    selects(['a', 'b'], ['ab'])
    expect(here(), 'several things selected').toEqual(['build', BASIC_PLACE])
    startShell('full')
    expect(here(), 'the classic UI').toEqual([])
  })

  it('in the classic UI it answers no before the interface’s store is read (a guard)', () => {
    selects(['a'])
    const read = vi.spyOn(useUI, 'getState')
    expect([nameLeads(), read.mock.calls.length]).toEqual([false, 0])
  })
})
