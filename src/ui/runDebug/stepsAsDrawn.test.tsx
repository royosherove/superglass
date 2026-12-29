// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { doc, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { getCommand, isEnabled, runCommand } from '../../commands/registry'
import { useRun } from '../../factory'
import { goToNextBreak } from '../../factory/breakStop'
import { doorway } from '../../factory/engine/testcases'
import { factoryDoc, scenario } from '../../factory/engine/testkit'
import { DEFAULT_FACTORY_DOC } from '../../model/factory'
import type { ArchDocument, NodeItem } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { setBreakpoints, useRunDebug } from '../../store/runDebug'
import { breakpointsSaidNow, installBreakStops, stopSaysNow, stopWordsNow } from '../breakpoints/onStop'
import { stopFacts } from '../runWatch/facts'
import { watchRows } from '../runWatch/rows'
import { StopRows } from '../runWatch/StopRows'
import { STEP_BACK, STEP_INTO, STEP_OUT, STEP_OVER } from './ids'
import { setCardOpen } from './open'
import { RunDebugCard } from './RunDebugCard'
import { unsay, useSaid } from './said'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
// The stage cannot travel in a page with no scene.
vi.mock('../../factory/runStore', async (original) => ({ ...(await original<typeof import('../../factory/runStore')>()), showDiagram: vi.fn() }))

/*
 * What is said of a stop at a breakpoint and of a step calls each shape by the name that the stage draws: under
 * a phase from which on a shape has another name, that name. Each row plays the engine's "doorway" twice, with
 * no phase in hand and with the later one, and holds that the two say the same but for the names. An agent that
 * reads the view is told the names of the file under either.
 */

const LATER = 'p_later'
/** The names of the file, the longer of two that begin alike first, and those that the later phase draws. */
const NAMES: ReadonlyArray<readonly [string, string]> = [
  ['Kiln again', 'Second oven'],
  ['Kiln', 'First oven'],
  ['Changes', 'Mail slot'],
  ['Shipped', 'Loading dock'],
  ['Someone looks', 'Night watch'],
  ['Compile', 'Lathe'],
]
const asLater = (text: string): string => NAMES.reduce((said, [file, drawn]) => said.replaceAll(file, drawn), text)

/** The doorway in two phases, with one piece of work that is told in three steps. */
function drawing(): ArchDocument {
  const spec = doorway()
  const made = factoryDoc(spec.shapes, spec.connectors, spec.inner)
  // Build is the name of a view of the app too.
  made.nodes.first.label = 'Kiln'
  made.nodes.second.label = 'Kiln again'
  const told = scenario({ id: 's_told', name: 'One change', steps: [{ id: 's1', hops: [{ edge: 'd1' }], say: 'It is made.' }, { id: 's2', hops: [{ edge: 'd2' }], say: 'It is made once more.' }, { id: 's3', hops: [{ edge: 'd3' }], say: 'It leaves.' }] })
  made.factory = { scenarios: [told], kinds: [], office: DEFAULT_FACTORY_DOC.office, kept: [] }
  made.phases = [{ id: 'p_first', name: 'First' }, { id: LATER, name: 'Later' }]
  const later = (nodes: Record<string, NodeItem>): void => {
    for (const shape of Object.values(nodes)) {
      const drawn = NAMES.find(([file]) => file === shape.label)?.[1]
      if (drawn) shape.later = [{ from: LATER, label: drawn }]
    }
  }
  later(made.nodes)
  for (const diagram of Object.values(made.diagrams ?? {})) later(diagram.nodes)
  return made
}

const run = () => useRun.getState()
const showPhase = (phase: string | null): void => act(() => ui().showPhase(phase))

let host: HTMLDivElement
let root: Root

function open(view: 'build' | 'story' | 'simulate', phase: string | null): void {
  act(() => {
    useRunDebug.setState({ kept: [], stopped: null, byStop: null, cardAway: false })
    unsay()
    ui().showPhase(null)
    resetApp(drawing())
    bridge.store = { getState: () => ({ invalidate: () => {} }) } as unknown as typeof bridge.store
    ui().setFactoryView(view)
    run().wantPart(view === 'simulate' ? 'load' : 'lead')
    run().ensure()
  })
  showPhase(phase)
  act(() => run().ensure())
}

/** The same said twice: with no phase in hand, and with the later one. */
function twice(view: 'build' | 'story' | 'simulate', say: () => string[]): [file: string[], drawn: string[]] {
  open(view, null)
  const file = say()
  open(view, LATER)
  return [file, say()]
}

const press = (command: string): void => {
  act(() => void runCommand(command))
  act(() => void vi.advanceTimersByTime(400))
}
/** What the card shows, and what is said of a step in its place or as a message. */
const shown = (): string => [host.querySelector('[data-testid="run-debug-card"]')?.textContent ?? '', useSaid.getState().said ?? '', ...toasts()].join('\n')
const whyNot = (command: string): string => commandUnavailable(command) ?? ''

beforeAll(async () => {
  await registerEveryCommand()
  installBreakStops()
}, 240_000)

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  setCardOpen(true)
  host = document.createElement('div')
  host.className = 'app__overlay'
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<RunDebugCard />))
})

afterEach(() => {
  act(() => {
    root.unmount()
    ui().showPhase(null)
    run().follow(null)
  })
  host.remove()
  bridge.store = null
  vi.useRealTimers()
})

describe('a step names the shapes as the stage draws them', () => {
  it('on the card, stop after stop, of the open diagram and of the one inside a shape', () => {
    const [file, drawn] = twice('simulate', () => {
      act(() => run().follow(0, { camera: false }))
      return [STEP_OVER, STEP_INTO, STEP_OVER, STEP_BACK, STEP_OUT, STEP_OVER].map((command) => {
        press(command)
        return shown()
      })
    })
    expect(drawn).toEqual(file.map(asLater))
    for (const [name] of [NAMES[1], NAMES[5]]) expect(file.join('\n')).toContain(name)
    for (const [name] of NAMES) expect(drawn.join('\n')).not.toContain(name)
  })

  it('on the card of a told story, and in why a step does not go into a shape', () => {
    const [file, drawn] = twice('story', () => {
      press(STEP_OVER)
      return [shown(), whyNot(STEP_INTO)]
    })
    expect(file[1]).toContain('Kiln')
    expect(drawn).toEqual(file.map(asLater))
  })

  it('where a press goes into the shape, hop by hop', () => {
    const [file, drawn] = twice('build', () => {
      press(STEP_OVER)
      press(STEP_INTO)
      return [shown()]
    })
    expect(file[0]).toContain('inside Kiln too')
    expect(drawn).toEqual(file.map(asLater))
  })

  it('makes the same steps under either name', () => {
    const [file, drawn] = twice('simulate', () => {
      act(() => run().follow(0, { camera: false }))
      const at: string[] = []
      for (let presses = 0; presses < 20 && isEnabled(getCommand(STEP_OVER)!); presses++) {
        press(STEP_OVER)
        at.push(`${run().time}`)
      }
      return at
    })
    expect(file.length).toBeGreaterThan(1)
    expect(drawn).toEqual(file)
  })
})

describe('a stop at a breakpoint names the shapes as the stage draws them', () => {
  const stopAt = (shape: string): void =>
    act(() => {
      setBreakpoints(doc(), [shape], true)
      expect(goToNextBreak()).toBe(true)
    })
  const message = (): string => toasts().find((words) => /^(Paused at|Passed) /.test(words)) ?? ''

  it('in the message, in the words of the chip and in those that are read out', () => {
    const [file, drawn] = twice('simulate', () => {
      stopAt('first')
      return [message(), stopSaysNow() ?? '', stopWordsNow() ?? '']
    })
    for (const words of file) expect(words).toContain('Kiln')
    expect(drawn).toEqual(file.map(asLater))
  })

  it('at the head of the values that the run has there and in where the work goes next, and turns with the phase', () => {
    const list = (): string => JSON.stringify(watchRows(stopFacts()!))
    const [file, drawn] = twice('simulate', () => {
      stopAt('first')
      return [list()]
    })
    expect(JSON.parse(file[0]).head.shape).toBe('Kiln')
    expect(file[0]).toContain('Kiln again')
    expect(drawn).toEqual(file.map(asLater))
    act(() => root.render(<StopRows node="first" />))
    expect(host.textContent).toContain('Second oven')
    showPhase(null)
    expect(host.textContent).toContain('Kiln again')
    expect(list()).toBe(file[0])
  })

  it('and tells an agent that reads the view the name of the file, as with no phase in hand', () => {
    const [file, drawn] = twice('simulate', () => {
      stopAt('first')
      return [JSON.stringify(breakpointsSaidNow(false))]
    })
    // The words of the stop, and where the work goes next.
    expect(file[0]).toContain('Paused at Kiln')
    expect(file[0]).toContain('Kiln again')
    expect(drawn).toEqual(file)
  })

  it('says of a breakpoint that the story will not stop at which one it is', () => {
    const [file, drawn] = twice('story', () => {
      act(() => {
        setBreakpoints(doc(), ['src'], true)
        run().play()
        run().pause()
      })
      return toasts().filter((words) => words.includes('will not stop this story'))
    })
    expect(file).toHaveLength(1)
    expect(file[0]).toContain('Changes')
    expect(drawn).toEqual(file.map(asLater))
  })
})
