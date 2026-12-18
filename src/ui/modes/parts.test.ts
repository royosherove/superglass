import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { registerCommands, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { forgetClassicBars, setClassicBars } from '../chrome/leanPlace'
import { leanTakes, notePlayStandsIn, partAwayBecause, partShown, takenByMode } from './parts'
import type { Part } from './parts'
import { leaveBuildOnlyFirst, MODES } from './words'

/* Which parts of the window are on screen, asked of the store's two flags: the hidden interface and the distraction-free build. */

const TAKEN: Part[] = ['topBar', 'strip', 'playbackBar', 'legend', 'states', 'welcome']
const KEPT: Part[] = ['dock']
const BUILD_ONLY = MODES.buildOnly.command

beforeEach(() => {
  registerCommands([{ id: BUILD_ONLY, title: MODES.buildOnly.title, group: 'View', keys: ['Shift+Mod+\\'], run: () => {} }])
  useUI.setState({ showUI: true, buildOnly: false })
})

afterEach(() => {
  unregisterCommands([BUILD_ONLY])
  useUI.setState({ showUI: true, buildOnly: false })
})

describe('which parts of the window are on screen', () => {
  it('has every part there with the interface shown and no mode on', () => {
    for (const part of [...TAKEN, ...KEPT]) expect(partShown(part), part).toBe(true)
  })

  it('takes the top bar, the strip, the playback bar, the legend, the card of the states and the welcome card in the distraction-free build, and keeps the dock', () => {
    useUI.setState({ buildOnly: true })
    for (const part of TAKEN) expect(partShown(part), part).toBe(false)
    for (const part of KEPT) expect(partShown(part), part).toBe(true)
  })

  it('has no part there while the interface is hidden, in the mode and out of it', () => {
    for (const buildOnly of [false, true]) {
      useUI.setState({ showUI: false, buildOnly })
      for (const part of [...TAKEN, ...KEPT]) expect(partShown(part), `${part}, mode ${buildOnly}`).toBe(false)
    }
  })

  it('answers for the flags it is handed, whatever the store holds: a component asks with what it drew from', () => {
    expect(partShown('strip', { showUI: true, buildOnly: true })).toBe(false)
    expect(partShown('strip', { showUI: true, buildOnly: false })).toBe(true)
  })
})

describe('whether it is the distraction-free build that has a part off the screen', () => {
  it('is so for each part the mode takes, and for none it keeps', () => {
    useUI.setState({ buildOnly: true })
    for (const part of TAKEN) expect(takenByMode(part), part).toBe(true)
    for (const part of KEPT) expect(takenByMode(part), part).toBe(false)
  })

  it('is not so with the mode off, nor while the interface is hidden, which takes every part itself', () => {
    for (const part of TAKEN) expect(takenByMode(part), part).toBe(false)
    useUI.setState({ showUI: false, buildOnly: true })
    for (const part of TAKEN) expect(takenByMode(part), part).toBe(false)
  })
})

describe('why a command is greyed whose control stands in a part that is away', () => {
  it('says the mode’s one sentence with the mode’s key where the distraction-free build took the part', () => {
    useUI.setState({ buildOnly: true })
    const key = shortcutLabel(BUILD_ONLY)!
    expect(partAwayBecause('strip')).toBe(leaveBuildOnlyFirst(key))
    expect(partAwayBecause('topBar')).toBe(`${key} leaves the distraction-free build first`)
  })

  it('says nothing where the part is there, and nothing where the whole interface is hidden: a command says that for itself', () => {
    expect(partAwayBecause('strip')).toBeUndefined()
    useUI.setState({ buildOnly: true })
    expect(partAwayBecause('dock')).toBeUndefined()
    useUI.setState({ showUI: false })
    expect(partAwayBecause('strip')).toBeUndefined()
  })

  it('names the status bar’s button where the mode’s command has no key', () => {
    unregisterCommands([BUILD_ONLY])
    useUI.setState({ buildOnly: true })
    expect(partAwayBecause('strip')).toBe('“Bring the windows back” leaves the distraction-free build first')
  })
})

describe('what the simple UI (UI-v2) takes off the drawing', () => {
  /** What Build's shapes show. */
  const lens = (build: 'none' | 'waiting'): void => useUI.setState({ lens: { ...useUI.getState().lens, build } })
  const asItStarts = (): void => {
    useUI.setState({ appMode: 'factory', factoryView: 'build' })
    lens('none')
  }

  beforeEach(() => {
    startShell('lean')
    asItStarts()
  })

  afterEach(() => {
    forgetClassicBars()
    startShell(null)
    asItStarts()
  })

  it('takes the view bar unless the open place has its classic bars, and the legend while the open view’s shapes show nothing and the place has none; no other part but Build’s run bar, which has a row of its own; and it is no mode’s deed: the distraction-free build keeps the view bar and answers for itself alone', () => {
    expect([leanTakes('viewBar'), leanTakes('legend'), partShown('viewBar'), partShown('legend')]).toEqual([true, true, false, false])
    for (const part of [...TAKEN, ...KEPT].filter((one) => one !== 'legend')) expect([leanTakes(part), partShown(part)], part).toEqual([false, true])
    expect([takenByMode('viewBar'), takenByMode('legend'), partAwayBecause('legend')]).toEqual([false, false, undefined])
    // The shapes show something: the legend stands; the view bar is taken all the same.
    lens('waiting')
    expect([partShown('viewBar'), partShown('legend')]).toEqual([false, true])
    lens('none')
    // Classic bars in Story are not Build's.
    setClassicBars('story', true)
    expect([partShown('viewBar'), partShown('legend')]).toEqual([false, false])
    setClassicBars('build', true)
    expect([leanTakes('viewBar'), leanTakes('legend'), partShown('viewBar'), partShown('legend')]).toEqual([false, false, true, true])
    // Basic has none here: its bar is taken as a view's is.
    useUI.setState({ appMode: 'basic' })
    expect(partShown('viewBar')).toBe(false)
    useUI.setState({ appMode: 'factory' })
    // The distraction-free build keeps the view bar, takes the legend and says so for itself; the hidden interface takes both.
    useUI.setState({ buildOnly: true })
    expect([partShown('viewBar'), partShown('legend'), takenByMode('viewBar'), takenByMode('legend')]).toEqual([true, false, false, true])
    useUI.setState({ showUI: false })
    expect([partShown('viewBar'), takenByMode('viewBar'), takenByMode('legend')]).toEqual([false, false, false])
  })

  it('takes Build’s run bar while “Play” of the tool line stands in for it, and no longer: not before that fact is handed in; not where Build has its classic bars; in no other place and not on a plain diagram; and never in the classic UI, whatever was handed in', () => {
    const bar = () => [leanTakes('playbackBar'), partShown('playbackBar')]
    try {
      expect(bar()).toEqual([false, true])
      notePlayStandsIn(true)
      expect(bar()).toEqual([true, false])
      setClassicBars('build', true)
      expect(bar()).toEqual([false, true])
      forgetClassicBars()
      for (const elsewhere of [{ factoryView: 'observe' }, { factoryView: 'story' }, { appMode: 'basic', factoryView: 'build' }] as const) {
        useUI.setState(elsewhere)
        expect(bar(), JSON.stringify(elsewhere)).toEqual([false, true])
      }
      useUI.setState({ appMode: 'factory', factoryView: 'build' })
      expect(bar()).toEqual([true, false])
      startShell(null)
      expect(bar()).toEqual([false, true])
      startShell('lean')
      notePlayStandsIn(false)
      expect(bar()).toEqual([false, true])
    } finally {
      notePlayStandsIn(false)
    }
  })

  it('takes nothing while the classic UI is in use, whatever a place of the simple UI keeps (a guard)', () => {
    setClassicBars('story', true)
    startShell(null)
    for (const part of [...TAKEN, ...KEPT]) expect([leanTakes(part), partShown(part)], part).toEqual([false, true])
  })
})
