import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME, registerShapeTheme } from '../../art'
import ROBOT from '../../art/testing/robot.svg?raw'
import { registerCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { createDocument, createNode } from '../../model/defaults'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { chooseShapeTheme } from './themes'

// Two themes beside the classic one. Each has drawn the database; neither has drawn the queue.
registerShapeTheme({ id: 'rail-toys', name: 'Toys', description: '' }, { database: ROBOT })
registerShapeTheme({ id: 'rail-blocks', name: 'Blocks', description: '' }, { database: ROBOT })

function sample(): ArchDocument {
  const doc = createDocument('Test')
  const layerId = doc.layers[0].id
  for (const node of [
    createNode({ id: 'db', layerId, concept: 'database', theme: CLASSIC_THEME }),
    createNode({ id: 'queue', layerId, concept: 'queue', theme: CLASSIC_THEME }),
    createNode({ id: 'box', layerId, kind: 'box' }),
  ]) {
    doc.nodes[node.id] = node
  }
  doc.settings.shapeTheme = CLASSIC_THEME
  return doc
}

const doc = () => useDoc.getState().doc
const theme = () => shapeThemeOf(doc())
const undoSteps = () => useDoc.getState().past.length

/** Registers a command, replacing any of the same id. (The registry keeps what it is given: later tests see it too.) */
function command(id: string, run: () => void, extra: Partial<Command> = {}): void {
  registerCommands([{ id, title: id, group: 'View', run, ...extra }])
}

beforeEach(() => {
  useDoc.getState().setDocument(sample())
})

// In this order: the first tests run with no theme command in the registry, the later ones add them.
describe('chooseShapeTheme', () => {
  it('draws the diagram in the chosen theme: concept shapes change their picture, nothing else changes', () => {
    const before = doc()
    chooseShapeTheme('rail-toys')
    expect(theme()).toBe('rail-toys')
    expect(doc().nodes.db).toMatchObject({ kind: 'art', art: 'rail-toys/database', concept: 'database' })
    // not drawn by the theme, and not a concept at all: both stay exactly as they were
    expect(doc().nodes.queue).toBe(before.nodes.queue)
    expect(doc().nodes.box).toBe(before.nodes.box)
    expect(doc().nodes.db.position).toEqual(before.nodes.db.position)
    expect(doc().nodes.db.label).toBe(before.nodes.db.label)
  })

  it('is one undo step, and undo brings the old theme and its shapes back', () => {
    const before = doc()
    chooseShapeTheme('rail-toys')
    expect(undoSteps()).toBe(1)
    useDoc.getState().undo()
    expect(theme()).toBe(CLASSIC_THEME)
    expect(doc().nodes.db).toEqual(before.nodes.db)
  })

  it('does nothing when the diagram is in that theme already', () => {
    chooseShapeTheme(CLASSIC_THEME)
    expect(undoSteps()).toBe(0)
    chooseShapeTheme('rail-toys')
    chooseShapeTheme('rail-toys')
    expect(undoSteps()).toBe(1)
  })

  it('goes back to the classic shapes the same way', () => {
    chooseShapeTheme('rail-toys')
    chooseShapeTheme(CLASSIC_THEME)
    expect(theme()).toBe(CLASSIC_THEME)
    expect(doc().nodes.db.kind).toBe('cylinder')
    expect(doc().nodes.db.art).toBeUndefined()
  })

  it('runs the theme\'s command when there is one, and leaves the switching to it', () => {
    const runs = vi.fn()
    command('theme.rail-toys', () => {
      runs()
      useDoc.getState().setShapeTheme('rail-toys')
    })
    chooseShapeTheme('rail-toys')
    expect(runs).toHaveBeenCalledTimes(1)
    expect(theme()).toBe('rail-toys')
    expect(undoSteps()).toBe(1)
  })

  it('does not take another theme\'s command for its own', () => {
    const runs = vi.fn()
    command('theme.rail-toys', runs)
    chooseShapeTheme('rail-blocks')
    expect(runs).not.toHaveBeenCalled()
    expect(theme()).toBe('rail-blocks')
  })

  it('still ends in the chosen theme when the command declines to run or does not get there', () => {
    command('theme.rail-toys', () => {}, { enabled: () => false })
    chooseShapeTheme('rail-toys')
    expect(theme()).toBe('rail-toys')
    expect(undoSteps()).toBe(1)

    command('theme.rail-blocks', () => {})
    chooseShapeTheme('rail-blocks')
    expect(theme()).toBe('rail-blocks')
    expect(undoSteps()).toBe(2)
  })
})
