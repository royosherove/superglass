import { describe, expect, it } from 'vitest'
import { parseExtension } from '../format'
import { kindOf, registerKind, workOf } from '../kinds'
import { FACTORY_VIEWS } from '../../store/uiStore'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import { BUILT_IN_VIEWS, viewKind, viewWork } from './kind'
import { costsExtension, exampleFiles } from './testing'

/*
 * The kind "view" as the registry of kinds holds it: its small row, the five views the app ships, the examples
 * it offers by name, and its work, loaded late, behind the one door every extension passes.
 */

describe('the kind "view"', () => {
  it('has a row that says what a person would ask for, and keeps ten earlier states of a view', () => {
    expect(viewKind).toMatchObject({ id: 'view', name: 'View', plural: 'Views', contract: 1, ask: 'add a view that ...', keeps: 10 })
    expect(viewKind.about).toBe('A view of the AI factory: a tab beside Build, Story, Simulate, Observe, Bottleneck, Movie and Phases.')
  })

  it('lists the five views the app ships as the strip names them, in the strip\'s order', () => {
    expect(viewKind.builtIn()).toBe(BUILT_IN_VIEWS)
    expect(BUILT_IN_VIEWS.map((view) => view.id)).toEqual([...FACTORY_VIEWS])
    expect(BUILT_IN_VIEWS.map((view) => view.name)).toEqual(FACTORY_VIEWS.map((view) => FACTORY_VIEW_INFO[view].name))
    for (const view of BUILT_IN_VIEWS) expect(view.id.startsWith('x-')).toBe(false)
  })

  it('offers its shipped example by the name its file says: "Costs"', async () => {
    const examples = (await viewKind.examples?.()) ?? []
    expect(examples.map((example) => example.name)).toEqual(['Costs'])
    expect(examples[0].extension).toEqual(costsExtension())
  })

  it('loads its work late, and the work reads the example through the one door', async () => {
    const takeBack = kindOf('view') ? null : registerKind(viewKind, viewWork)
    try {
      const work = await workOf('view')
      expect(work).toBe(await viewWork())
      expect(Object.keys(work).sort()).toEqual(['check', 'says', 'shows'])
      const read = parseExtension(costsExtension())
      expect(read.ok).toBe(true)
      if (!read.ok) return
      expect(read.extension).toMatchObject({ id: 'x-costs', kind: 'view', contract: 1, name: 'Costs', about: 'What each shape costs in a run.', accepted: false, on: true })
      expect((read.extension.content as { lens: string }).lens).toBe('cost')
      expect(work.says(read.extension.content)).toBe('It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.')
    } finally {
      takeBack?.()
    }
  })

  it('refuses each of the twelve hostile examples at the door, with the check\'s own sentence', async () => {
    const takeBack = kindOf('view') ? null : registerKind(viewKind, viewWork)
    try {
      await workOf('view')
      const files = exampleFiles('hostile')
      expect(Object.keys(files)).toHaveLength(12)
      for (const [name, file] of Object.entries(files)) {
        const read = parseExtension(file)
        expect(read.ok, name).toBe(false)
        if (read.ok) continue
        expect(read.problems.length, name).toBeGreaterThan(0)
        for (const problem of read.problems) expect(problem, name).toMatch(/\.$/)
      }
      expect(({} as { polluted?: unknown }).polluted).toBeUndefined()
    } finally {
      takeBack?.()
    }
  })
})
