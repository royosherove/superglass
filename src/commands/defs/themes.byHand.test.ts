// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme, shapeThemes } from '../../art'
import robot from '../../art/testing/robot.svg?raw'
import { createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { keyHint } from '../context'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands, getCommand, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { doc, resetApp, sampleDocument, toasts } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())
// A stand-in of the shipped sets: Toys and Quill say that their lines are drawn by hand. No set of the build says it yet.
vi.mock('../../art/shippedSets', async (original) => ({ ...(await original<typeof import('../../art/shippedSets')>()), FREEHAND_SETS: new Set(['toys', 'quill']) }))

beforeAll(() => {
  // Toys and Quill draw lines by hand (above); Crates draws them exact, as Classic shapes does.
  registerShapeTheme({ id: 'toys', name: 'Toys', description: '' }, { slack: robot })
  registerShapeTheme({ id: 'quill', name: 'Quill', description: '' }, { slack: robot })
  registerShapeTheme({ id: 'crates', name: 'Crates', description: '' }, { slack: robot })
  registerAllCommands()
})

/** The sample diagram of plain shapes in Classic shapes; with `concept`, one shape more that every set here draws anew. */
function plain(concept = false): ArchDocument {
  const document = sampleDocument()
  document.settings.shapeTheme = 'classic'
  if (concept) document.nodes.slack = createNode({ id: 'slack', layerId: 'base', concept: 'slack', theme: 'classic', x: 0, z: 300 })
  return document
}

/** What is said after the commands of these sets ran in this order: the message of the last one. */
function saidAfter(document: ArchDocument, ...sets: string[]): string {
  resetApp(document)
  for (const set of sets) runCommand(`theme.${set}`)
  expect(doc().settings.shapeTheme).toBe(sets.at(-1))
  expect(toasts()).toHaveLength(1)
  return toasts()[0]
}

/** The way back, with the key as the registry says it: read when a row runs, after the commands are registered. */
const undo = (): string => `Undo${keyHint('edit.undo')} brings back`

describe('what is said after a change of icon set that turns the lines', () => {
  it('says that lines and names are drawn by hand too, in place of the sentence that no shape changes', () => {
    expect(saidAfter(plain(), 'toys')).toBe(`Icon set: Toys. Lines and names are drawn by hand too. ${undo()} Classic shapes.`)
  })

  it('says it too where shapes of the concept library were drawn anew', () => {
    expect(saidAfter(plain(true), 'toys')).toBe(`Icon set: Toys. Lines and names are drawn by hand too. ${undo()} Classic shapes.`)
  })

  it('says that lines are exact again on the way back to a set that draws them exact', () => {
    expect(saidAfter(plain(), 'toys', 'crates')).toBe(`Icon set: Crates. Lines are exact and names are printed again. ${undo()} Toys.`)
    expect(saidAfter(plain(true), 'quill', 'classic')).toBe(`Icon set: Classic shapes. Lines are exact and names are printed again. ${undo()} Quill.`)
  })

  it('says nothing new from one set to another with the same lines', () => {
    expect(saidAfter(plain(), 'toys', 'quill')).toBe(`Icon set: Quill. No shape here changes with it. ${undo()} Toys.`)
    expect(saidAfter(plain(), 'crates')).toBe(`Icon set: Crates. No shape here changes with it. ${undo()} Classic shapes.`)
    expect(saidAfter(plain(true), 'toys', 'quill')).toBe(`Icon set: Quill. ${undo()} Toys.`)
  })

  it('is one line of 120 letters at the most with the key written out, between the two longest names of the sets there are', () => {
    expect(keyHint('edit.undo')).toMatch(/^ \(.+\)$/)
    const longest = Math.max(...shapeThemes().map((set) => set.name.length))
    for (const said of [saidAfter(plain(), 'toys'), saidAfter(plain(), 'toys', 'classic')]) {
      expect(said).not.toContain('\n')
      const names = said.includes('Lines are exact and names are printed again.') ? 'Classic shapes'.length + 'Toys'.length : 'Toys'.length + 'Classic shapes'.length
      expect(said.length - names + 2 * longest).toBeLessThanOrEqual(120)
    }
  })
})

describe('the search words of a set that draws lines by hand', () => {
  /** The commands of sets that the list of commands finds for a word, best first. */
  const setsFound = (typed: string): string[] =>
    paletteRows(allCommands(), typed)
      .filter((row): row is PaletteItem => row.type === 'command')
      .map((row) => row.command.id)
      .filter((id) => /^theme\.(toys|quill|crates|classic)$/.test(id))

  it('are three everyday words in the keywords of its command, and of no other set', () => {
    for (const set of ['toys', 'quill']) expect(getCommand(`theme.${set}`)!.keywords).toContain('sketch pen wobbly')
    for (const set of ['crates', 'classic']) expect(getCommand(`theme.${set}`)!.keywords).not.toMatch(/sketch|\bpen\b|wobbly/)
  })

  it('find exactly those sets in the list of commands', () => {
    for (const typed of ['sketch', 'wobbly']) expect(setsFound(typed).sort(), typed).toEqual(['theme.quill', 'theme.toys'])
    expect(setsFound('pen').slice(0, 2).sort()).toEqual(['theme.quill', 'theme.toys'])
  })
})
