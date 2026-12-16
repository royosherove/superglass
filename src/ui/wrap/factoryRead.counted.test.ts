// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp, select, toasts } from '../../commands/defs/testkit'
import { runCommand } from '../../commands/registry'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { forgetWraps, wrapShapes } from './commands'
import { line, MIDDLE } from './fixtures'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

// Every asking of the engine's reading is counted; the reading itself is the real one.
const read = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../factory/engine')>()
  const readFactory: typeof real.readFactory = (...given) => {
    read.times++
    return real.readFactory(...given)
  }
  return { ...real, readFactory }
})

/** The line of six shapes whose story has five steps, as it is, and with the stories a test asks for in their place. */
function drawing(stories?: 'none' | 'empty list' | 'no step'): ArchDocument {
  const doc = line()
  if (stories === 'none') delete doc.factory
  if (stories === 'empty list') doc.factory!.scenarios = []
  if (stories === 'no step') doc.factory!.scenarios[0].steps = []
  return doc
}

/**
 * How often the factory is read by a wrap of the four middle shapes, and then by the Unwrap of the new shape. In
 * AI factory one reading of each is the window's own: it keeps a graph of the drawing and reads it anew when the
 * drawing changes.
 */
function readings(doc: ArchDocument, appMode: 'factory' | 'basic' = 'factory'): { wrap: number; unwrap: number } {
  resetApp(doc)
  useUI.setState({ appMode })
  forgetWraps()
  read.times = 0
  const made = wrapShapes(MIDDLE, { concept: 'step', label: 'Checks' }) as string
  const wrap = read.times
  select([made])
  read.times = 0
  runCommand('diagram.unwrap')
  expect(toasts().at(-1)).toMatch(/^Unwrapped “Checks”: 4 shapes are back /)
  return { wrap, unwrap: read.times }
}

describe('how often a wrap and an Unwrap by a person read the drawing as a factory', () => {
  beforeAll(() => registerAllCommands())

  afterEach(() => useUI.setState({ appMode: 'factory' }))

  it('in a drawing with no story a wrap reads the factory once, for the graph that the window keeps, and the Unwrap once more, for its way in', () => {
    expect(readings(drawing('none'))).toEqual({ wrap: 1, unwrap: 2 })
    expect(readings(drawing('empty list'))).toEqual({ wrap: 1, unwrap: 2 })
  })

  it('in a drawing whose stories have no step a wrap and the Unwrap read the factory as often as with no story', () => {
    expect(readings(drawing('no step'))).toEqual({ wrap: 1, unwrap: 2 })
  })

  it('in a drawing with a story that has a step the Unwrap reads the factory twice more, for the stories before and after it', () => {
    expect(readings(drawing())).toEqual({ wrap: 1, unwrap: 4 })
    expect(toasts().at(-1)).not.toMatch(/stor(y|ies)/)
  })

  it('in Basic a wrap reads the factory no time and the Unwrap once, for its way in, whatever stories the drawing tells', () => {
    for (const doc of [drawing('none'), drawing('no step'), drawing()]) expect(readings(doc, 'basic')).toEqual({ wrap: 0, unwrap: 1 })
  })
})
