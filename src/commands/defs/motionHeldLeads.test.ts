// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands } from '../registry'
import { registerAllCommands } from './index'
import { MOTION_HELD_COMMAND } from './motionHeldWords'
import { resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/**
 * Which command leads the list of commands for the words that a person types to stop, to start or to find what
 * moves on a line, as it led before "Stop pulsing and moving" (./motionHeldSwitch.ts) stood in the list: that
 * command is found by several of these words and takes the first row of none that led to a command by its
 * meaning.
 */

/** A kiln, a rack and the cart between them. */
function yard(): ArchDocument {
  const doc = createDocument('Kiln yard')
  const layer = doc.layers[0].id
  doc.nodes.kiln = createNode({ id: 'kiln', label: 'Kiln', x: 0, z: 0, layerId: layer })
  doc.nodes.rack = createNode({ id: 'rack', label: 'Rack', x: 400, z: 0, layerId: layer })
  doc.edges.cart = createEdge({ id: 'cart', source: 'kiln', target: 'rack' })
  return doc
}

/** Where the list is opened: in AI factory (Build) and in Basic, with nothing selected and with the cart selected. */
const PLACES = ['AI factory, nothing selected', 'AI factory, one connector selected', 'Basic, nothing selected', 'Basic, one connector selected'] as const

/** What leads for each typing, in the order of PLACES. */
const LEADS: Record<string, readonly [string, string, string, string]> = {
  pause: ['run.toggle', 'run.toggle', 'flow.toggle', 'flow.toggle'],
  paus: ['run.toggle', 'run.toggle', 'flow.toggle', 'flow.toggle'],
  stop: ['agent.stop', 'agent.stop', 'agent.stop', 'agent.stop'],
  start: ['agent.newChat', 'agent.newChat', 'agent.newChat', 'agent.newChat'],
  resume: ['run.toggle', 'run.toggle', 'agent.history', 'agent.history'],
  freeze: ['layer.toggleLock', 'layer.toggleLock', 'layer.toggleLock', 'layer.toggleLock'],
  still: ['view.shell.lean', 'view.shell.lean', 'view.shell.lean', 'view.shell.lean'],
  dashes: ['style.cycleDash', 'style.cycleDash', 'style.cycleDash', 'style.cycleDash'],
  dash: ['style.cycleDash', 'style.cycleDash', 'style.cycleDash', 'style.cycleDash'],
  dashed: ['style.cycleDash', 'style.cycleDash', 'style.cycleDash', 'style.cycleDash'],
  dotted: ['style.cycleDash', 'style.cycleDash', 'style.cycleDash', 'style.cycleDash'],
  line: ['tool.connect', 'style.line.ink', 'style.line.ink', 'style.line.ink'],
  lines: ['view.grid', 'view.grid', 'view.grid', 'view.grid'],
  animation: ['file.export.gif', 'file.export.gif', 'file.export.gif', 'file.export.gif'],
  motion: ['view.startView.slowTurn', 'view.startView.slowTurn', 'view.startView.slowTurn', 'view.startView.slowTurn'],
  glow: ['layer.down', 'layer.down', 'layer.down', 'layer.down'],
}

/**
 * One typing led by letters that happened to stand in another command: “glow” by scattered letters of “Go to the
 * layer below”. The second line of the new command says the word, and it leads.
 */
const LEADS_NOW: Record<string, string> = { glow: MOTION_HELD_COMMAND }

function openAt(place: (typeof PLACES)[number]): void {
  resetApp(yard())
  useUI.setState(place.startsWith('Basic') ? { appMode: 'basic' } : { appMode: 'factory', factoryView: 'build' })
  if (place.endsWith('one connector selected')) select([], ['cart'])
}

/** The command of the first row that the list shows for what was typed. */
const leads = (typed: string): string | undefined => paletteRows(allCommands(), typed).find((row): row is PaletteItem => row.type === 'command')?.command.id

beforeAll(() => registerAllCommands())

describe('the words that stop, start and find what moves on a line', () => {
  it.each(PLACES.map((place, at) => [place, at] as const))(
    'lead to the command that they led to, but for one that led by chance, in %s',
    (place, at) => {
      openAt(place)
      const led = Object.fromEntries(Object.keys(LEADS).map((typed) => [typed, leads(typed)]))
      expect(led).toEqual({ ...Object.fromEntries(Object.entries(LEADS).map(([typed, ids]) => [typed, ids[at]])), ...LEADS_NOW })
    },
    240_000,
  )
})
