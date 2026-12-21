// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs/index'
import { resetApp, select, ui } from '../../../commands/defs/testkit'
import { getCommand, registerCommands, shortcutLabel, unregisterCommands } from '../../../commands/registry'
import { useRun } from '../../../factory'
import type { Finding } from '../../../factory/advice'
import { lineToFinishDoc } from '../../../factory/advice/testkit'
import { createDocument } from '../../../model/defaults'
import { openDocumentFromText } from '../../../persistence/documents'
import { useDoc } from '../../../store/docStore'
import { bakery, savedWithOldKey } from '../../../testing/olderFileOfAgents'
import { factoryViewParts, inspectorSections } from '../slots'
import { fixOpenFinding } from './actions'
import { goToFinding, stepFinding } from './goTo'
import * as store from './store'
import { useBuild } from './store'
import './index'

/**
 * What loading the view registers (docs/design/ai-factory-spec.md, 8.10): its places, what it plays, how its
 * dock starts, its sentence for the status bar, what the Agent tab offers, and the one list it hands the
 * runtime. The stores are the real ones, on "A line to finish".
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../../sim/simStore', () => ({ useSim: { getState: () => ({ playing: false, toggle: vi.fn(), stop: vi.fn(), burst: vi.fn() }) } }))

vi.mock('./store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./store')>()
  return { ...actual, findings: vi.fn(actual.findings) }
})

const parts = () => factoryViewParts('build')
const dock = () => ui().dock.build

function windowIs(height: number): void {
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
}

function hint(): string | null {
  const said = parts().hint
  return typeof said === 'function' ? said() : (said ?? null)
}

/** Opens the view as the shell does, and closes it again: what `enter` did to the dock stays. */
function open(): void {
  parts().enter?.()
  parts().leave?.()
}

// The view's commands wait for the app's own: with those in, the registry has the keys the sentence names.
beforeAll(() => registerAllCommands())

beforeEach(() => {
  vi.mocked(store.findings).mockReset()
  localStorage.clear()
  resetApp(lineToFinishDoc())
  ui().setAppMode('factory')
  ui().setFactoryView('build')
  ui().setDock({ open: false, height: 240 })
  useBuild.setState({ showIdeas: false, openFinding: null, lastEdge: null })
})

afterEach(() => windowIs(768))

describe('what the view registers', () => {
  it('fills two places, the dock and the card, and no button in the playback bar', () => {
    expect(parts().Dock).toBeDefined()
    expect(parts().Card).toBeDefined()
    expect(parts().Extras).toBeUndefined()
    // Build has no side tab of its own: its panel is Design.
    expect(parts().Panel).toBeUndefined()
  })

  it('plays the lead, and waits for the first press of P: it asks for no run when it opens', () => {
    expect(parts().part).toBe('lead')
    expect(parts().needsRun).toBeUndefined()
    parts().enter?.()
    expect(useRun.getState().run).toBeNull()
    expect(useRun.getState().status).toBe('none')
    // Going to a finding, to the next and fixing one make none either.
    stepFinding(1)
    stepFinding(1)
    fixOpenFinding()
    expect(useRun.getState().run).toBeNull()
    parts().leave?.()
  })

  it('offers the Agent tab the four things to ask of a drawing', () => {
    expect(parts().suggestions).toEqual([
      'Check this factory and fix what you can',
      'Who does what here, and where do people stand?',
      'Add a review before production',
      'Draw a factory for: ',
    ])
  })

  it('keeps the sections of the Design tab and the quick controls of the floating toolbar', () => {
    const sections = inspectorSections()
    for (const part of ['Shape', 'Connector', 'Diagram', 'ShapeQuick', 'ConnectorQuick'] as const) expect(sections[part], part).toBeDefined()
  })

  it('hands the runtime its list: the strip and the marks read what the dock reads', () => {
    const told = (list: readonly Finding[]): unknown => list.map((one) => [one.id, one.level, one.say, one.fixes.map((fix) => fix.label)])
    expect(useRun.getState().advice.length).toBeGreaterThan(0)
    expect(told(useRun.getState().advice)).toEqual(told(store.findings()))
    expect(useRun.getState().advice.map((one) => one.code)).toEqual(['loopWithoutLimit', 'badEndsHere', 'unreached'])
  })
})

describe('what the view hands the store of files', () => {
  it('counts, for the message of an opening, the findings about running a drawing that an older copy of the app kept unlisted', () => {
    openDocumentFromText(savedWithOldKey(bakery('three'), true))
    expect(ui().toasts.map((toast) => toast.message)).toEqual(['Opened "Bakery line". 3 findings about running this drawing are listed again.'])
  })
})

describe('how the dock starts', () => {
  it('is registered closed, 200 px tall in a window lower than 800 px and 240 px otherwise', () => {
    windowIs(720)
    expect(parts().dock).toMatchObject({ open: false, height: 200 })
    windowIs(799)
    expect(parts().dock?.height).toBe(200)
    // Asked again when the window has changed: the height is not fixed when the view is loaded.
    windowIs(800)
    expect(parts().dock?.height).toBe(240)
    windowIs(1000)
    expect(parts().dock).toMatchObject({ open: false, height: 240 })
  })

  it('is started by the shell from that, and by nothing of Build’s own: opening the view leaves the dock as it is and keeps nothing in the browser', () => {
    for (const height of [720, 1000]) {
      windowIs(height)
      for (const before of [
        { open: false, height: 240 },
        { open: false, height: 200 },
        { open: true, height: 240 },
        { open: false, height: 300 },
      ]) {
        ui().setDock(before)
        localStorage.clear()
        open()
        expect(dock(), `${height}: ${JSON.stringify(before)}`).toEqual(before)
        expect(Object.keys(localStorage).filter((key) => key.startsWith('superglass.build')), `${height}`).toEqual([])
      }
    }
  })
})

describe('the sentence for the status bar', () => {
  const edit = () => shortcutLabel('build.edit')
  const next = () => shortcutLabel('build.finding.next')
  const fix = () => shortcutLabel('build.fix')
  const START = 'Press / to add a shape by its name, or double-click the stage and type.'

  it('names the keys as the registry does', () => {
    expect(edit()).toBeTruthy()
    expect(next()).toBeTruthy()
    expect(fix()).toBeTruthy()
  })

  it('with a finding open names the key that fixes it and the key that goes to the next', async () => {
    const loop = store.findings()[0]
    await goToFinding(loop.id)
    // Its shape is selected too: the open finding speaks first.
    expect(ui().selection.nodeIds).toEqual(['n_agent'])
    expect(hint()).toBe(`${fix()} fixes it. ${next()} goes to the next.`)
  })

  it('names only the key that goes to the next for an open finding that offers no fix', () => {
    const loop = store.findings()[0]
    vi.mocked(store.findings).mockReturnValue([{ ...loop, fixes: [] }])
    useBuild.getState().setOpenFinding(loop.id)
    expect(hint()).toBe(`${next()} goes to the next.`)
  })

  it('with one shape in hand says the keyboard’s way on: the key of the list that adds the next shape, that Enter opens its options, the key that edits its run', () => {
    select(['n_ci'])
    expect(hint()).toBe(`/ adds the next shape, joined to this one. Enter opens its options. ${edit()} edits what it does in a run.`)
    // A finding that is gone from the list is not open any more.
    useBuild.getState().setOpenFinding('loopWithoutLimit:gone')
    expect(hint()).toMatch(/^\/ adds the next shape, joined to this one\./)
  })

  it.each([
    ['locked', { locked: true }],
    ['hidden', { visible: false }],
  ] as const)('with one shape selected while the layer in hand is %s promises no join: Enter would add nothing there', (_, patch) => {
    const above = useDoc.getState().addLayer({ relativeTo: ui().activeLayerId, where: 'above' })
    ui().setActiveLayer(above)
    select(['n_ci'])
    expect(hint()).toMatch(/^\/ adds the next shape, joined to this one\./)
    useDoc.getState().updateLayer(above, patch)
    expect(hint()).toBe(`${edit()} edits what it does in a run.`)
  })

  it('with one connector alone selected begins with Enter for its options, as a shape’s, and ends with the rename’s chord for its label', () => {
    select([], ['e_new_ticket_to_agent'])
    expect(shortcutLabel('edit.text')).toBeTruthy()
    expect(hint()).toBe(`Enter opens its options. ${edit()} edits what it does in a run. ${shortcutLabel('edit.text')} labels it.`)
  })

  it('with one connector alone goes on saying Enter and the rename’s chord while the command that edits its run has no key', () => {
    const editsRun = getCommand('build.edit')!
    unregisterCommands([editsRun.id])
    try {
      select([], ['e_new_ticket_to_agent'])
      expect(hint()).toBe(`Enter opens its options. ${shortcutLabel('edit.text')} labels it.`)
    } finally {
      registerCommands([editsRun])
    }
  })

  it('with several shapes, a connector among others or a zone selected names only the key that edits what it does in a run: nothing joins those', () => {
    select(['n_ci'], ['e_new_ticket_to_agent'])
    expect(hint()).toBe(`${edit()} edits what it does in a run.`)
    select(['n_ci', 'n_agent'])
    expect(hint()).toBe(`${edit()} edits what it does in a run.`)
    const zone = useDoc.getState().addNode({ kind: 'zone', layerId: ui().activeLayerId, x: 0, z: 0 })
    select([zone])
    expect(hint()).toBe(`${edit()} edits what it does in a run.`)
  })

  it('else says how to start drawing, the keyboard’s way first, on a drawing and on an empty diagram', () => {
    expect(hint()).toBe(START)
    resetApp(createDocument('Nothing yet'))
    ui().setAppMode('factory')
    ui().setFactoryView('build')
    expect(hint()).toBe(START)
  })

  it('names no key for the list while the list has no command: the pointer’s ways alone, and the one key with a shape in hand', () => {
    const palette = getCommand('help.palette')!
    unregisterCommands([palette.id])
    try {
      expect(hint()).toBe('Double-click to drop a shape and type, or pick a part on the left.')
      select(['n_ci'])
      expect(hint()).toBe(`${edit()} edits what it does in a run.`)
    } finally {
      registerCommands([palette])
    }
  })

  it('says nothing in another view, or in Basic', () => {
    ui().setFactoryView('story')
    expect(hint()).toBeNull()
    ui().setFactoryView('build')
    expect(hint()).not.toBeNull()
    ui().setAppMode('basic')
    expect(hint()).toBeNull()
  })
})
