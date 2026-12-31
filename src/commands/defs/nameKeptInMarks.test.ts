// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory'
import { subDiagramsOf } from '../../model/diagrams'
import { useDoc } from '../../store/docStore'
import { CLOSES, expectNameSaidSafely } from '../../testing/namesSaid'
import { carryBarSays, planSend } from '../layerSend'
import { commandHint } from '../meta'
import { runCommand } from '../registry'
import { crossingSays } from './crossesWords'
import { registerAllCommands } from './index'
import { resetApp, sampleDocument, select, toasts, ui } from './testkit'
import { reachStepSays } from './threatReachWords'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(registerAllCommands)
beforeEach(() => void resetApp())

const last = (): string => toasts().at(-1) ?? ''

/** What the app says once `command` ran on a drawing whose layer in hand has that name. */
function ofALayer(command: string, name: string): string {
  const drawing = sampleDocument()
  drawing.layers[0].name = name
  resetApp(drawing)
  ui().togglePanel('layers')
  runCommand(command)
  return last()
}

/** The drawing with a view of that name, with which it opens. */
function withStartView(name: string): void {
  const drawing = sampleDocument()
  drawing.views = [{ id: 'porch', name, pose: { position: [0, 900, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }, start: true }]
  resetApp(drawing)
}

/** Puts a scenario of that name in hand. */
function inHand(name: string): void {
  resetApp()
  ui().setScenario(useDoc.getState().addScenario({ name }))
}

/** The shape a with a diagram of that name inside; it stays selected. */
function withDiagramInside(name: string): void {
  resetApp()
  select(['a'])
  runCommand('diagram.create')
  const made = Object.keys(subDiagramsOf(useDoc.getState().doc))[0]
  useDoc.getState().renameSubDiagram(made, name)
}

/** What the list of commands says of a run that is beside one of that name. */
function besideRun(name: string): string | undefined {
  useRun.setState({ comparing: { what: 'kept', whatIf: null, name, summary: {} as never, run: null } })
  return commandHint('run.compare')
}

describe('a name of the drawing in what a command says', () => {
  const says: Record<string, (name: string) => string> = {
    'a layer that is deleted': (name) => ofALayer('layer.delete', name),
    'a layer that is locked': (name) => ofALayer('layer.toggleLock', name),
    'a layer that is hidden': (name) => ofALayer('layer.toggleVisible', name),
    'the layer that shapes would go to': (name) => {
      const drawing = sampleDocument()
      drawing.layers[1].name = name
      return carryBarSays(planSend(drawing, ['a'], 1)!)
    },
    'a view that the drawing opened with': (name) => {
      withStartView(name)
      runCommand('view.startView.clear')
      return last()
    },
    'a scenario that is deleted': (name) => {
      inHand(name)
      runCommand('scenario.delete')
      return last()
    },
    'a diagram that other shapes open too': (name) => {
      withDiagramInside(name)
      runCommand('diagram.applySimilar.shape')
      return last()
    },
  }
  it.each(Object.entries(says))('%s: it stays inside its marks, and a plain one is said to the letter', (_, sentence) => {
    expectNameSaidSafely(sentence)
  })

  const whole: Record<string, (name: string) => string> = {
    'the view that the drawing opens with no longer': (name) => {
      withStartView(name)
      runCommand('view.startView')
      return last()
    },
    'the scenario to play': (name) => {
      inHand(name)
      return commandHint('run.toggle') ?? ''
    },
    'the scenario in hand': (name) => {
      inHand(name)
      return commandHint('scenario.pick') ?? ''
    },
    'the scenario to copy': (name) => {
      inHand(name)
      return commandHint('scenario.duplicate') ?? ''
    },
  }
  it.each(Object.entries(whole))('%s: so it is where the name is said whole', (_, sentence) => {
    expectNameSaidSafely(sentence, { whole: true })
  })

  const closing = `Odd${CLOSES} back`
  it.each([
    ['a zone that flows cross', () => crossingSays(closing, 1, 1), '2 flows cross “Odd’ back”: 1 goes in, 1 comes out.'],
    ['the shape of a reach', () => reachStepSays({ way: 'from', name: closing, step: 1, steps: 2, shapes: 1, checks: 0 }), 'From “Odd’ back”, step 1 of 2: 1 shape so far.'],
    ['a run that the one on the stage is beside', () => besideRun(closing), 'Now beside “Odd’ back”. Again: stop comparing'],
  ])('%s: a mark that would close the place is said as the single one', (_, sentence, said) => {
    expect(sentence()).toBe(said)
  })
})

describe('what is said of a layer and its copy', () => {
  const duplicated = (name: string): string => ofALayer('layer.duplicate', name)

  it('names both where the name of the copy has room', () => {
    expect(duplicated('Kitchen')).toBe('Duplicated “Kitchen” as “Kitchen copy”, right above it.')
    expect(duplicated('x'.repeat(35))).toBe(`Duplicated “${'x'.repeat(35)}” as “${'x'.repeat(35)} copy”, right above it.`)
  })

  it('names the layer alone where the copy has none: the two would read the same', () => {
    expect(duplicated('x'.repeat(36))).toBe(`Duplicated “${'x'.repeat(36)}”. The copy is right above it.`)
    expect(duplicated('x'.repeat(130))).toBe(`Duplicated “${'x'.repeat(39)}…”. The copy is right above it.`)
  })

  it('keeps each of the two names inside its marks', () => {
    expect(duplicated(`Odd${CLOSES} back`)).toBe('Duplicated “Odd’ back” as “Odd’ back copy”, right above it.')
  })
})
