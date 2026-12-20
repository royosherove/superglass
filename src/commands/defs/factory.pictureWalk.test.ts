// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { describeFactory } from '../../api/factoryText'
import { takeRunOff, useRun } from '../../factory/runStore'
import { resolveNodeFactory } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import { madeToSayWork } from '../../model/testing/madeToSayWork'
import type { ArchDocument } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useUI } from '../../store/uiStore'
import { installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { cameOfDoor } from './startedTestkit'
import { press, resetApp } from './testkit'

/*
 * Every example in which nothing says how work runs, walked once: the text of the factory says no figure for a
 * shape on which none was set, and in Build each key of a run comes to what it comes to once the drawing says
 * how work runs.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const QUIET = SAMPLES.map(({ id }) => ({ id, doc: loadSample(id) as ArchDocument })).filter(({ doc }) => notMeantToRun(doc))
/** The keys of "Next step", "Previous step", Page Down, Page Up and "Send one piece of work now". */
const KEYS = ["'", ';', 'PageDown', 'PageUp', 'E']

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

afterEach(() => {
  takeRunOff()
  useUI.setState({ appMode: 'basic', factoryView: 'build', viewMode: '2d' })
})

/** The lines under "Parts" that tell a shape: not a heading, not what a shape says of itself, not the shapes that take no part. */
function partLines(doc: ArchDocument): string[] {
  const lines = describeFactory(doc).split('\n')
  const from = lines.indexOf('Parts')
  return lines.slice(from + 1, lines.indexOf('', from)).filter((line) => line.includes(': ') && !/^\s+(said|Take no part): /.test(line))
}

/** The ids of the shapes that store a number of their own, in the drawing and in every diagram inside it. */
function shapesWithNumbers(doc: ArchDocument): string[] {
  return [doc, ...Object.values(doc.diagrams ?? {})].flatMap((content) =>
    Object.values(content.nodes)
      .filter((node) => Object.values(node.factory ?? {}).some((value) => typeof value === 'number'))
      .map((node) => node.id),
  )
}

describe('every example in which nothing says how work runs', () => {
  it('counts the two drawings of an open factory and a drawing of plain boxes among them, and no example drawn with agents', () => {
    const ids = QUIET.map(({ id }) => id)
    expect(ids).toEqual(expect.arrayContaining(['open-factory-ticket-line', 'open-factory-page-line', 'tiny']))
    expect(ids.filter((id) => ['abstract-one-station', 'abstract-factory', 'five-loops'].includes(id))).toEqual([])
  })

  it('says no figure in "Parts" of its text for a shape on which nothing was set', () => {
    for (const { id, doc } of QUIET) {
      const own = shapesWithNumbers(doc)
      const parts = partLines(doc).filter((line) => !own.some((shape) => line.trimStart().startsWith(`${shape} `)))
      // Such a line stands where a shape takes part in a run: in the attack tree none does.
      const takesPart = Object.values(doc.nodes).some((node) => resolveNodeFactory(doc, node).role !== 'none')
      expect(parts.length > 0, id).toBe(takesPart)
      // After who does the work there such a part says nothing, or what is marked "set" (who does the work, a kind).
      const usual = parts.flatMap((line) => line.split(' · ').slice(1)).filter((said) => !said.startsWith('set: '))
      expect(usual, id).toEqual([])
    }
  })

  it('says in its text no line that reads it as a factory and lists no built-in scenario', () => {
    for (const { id, doc } of QUIET) {
      const text = describeFactory(doc)
      expect(text, id).not.toMatch(/This drawing runs as|Work starts at|Nothing starts work yet|No shape takes part in a run yet|built in\): /)
      expect(text, id).not.toContain('\n\n\n')
    }
  })

  /** Presses the key on the example in Build and says what came of it, on the example as it is or with a kind of work of its own. */
  function pressedOn(doc: ArchDocument, key: string, says: 'as it is' | 'with a kind of work'): ReturnType<typeof cameOfDoor> {
    resetApp(says === 'as it is' ? doc : madeToSayWork(doc))
    useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null })
    useUI.setState({ toasts: [] })
    press(key)
    const came = cameOfDoor()
    useRun.getState().pause()
    takeRunOff()
    return came
  }

  it('comes at each key of a run in Build to what it comes to with a kind of work of its own, and most of them start something', () => {
    for (const key of KEYS) {
      const started = QUIET.filter(({ id, doc }) => {
        const came = pressedOn(doc, key, 'as it is')
        expect(came, `${id} ${key}`).toEqual(pressedOn(doc, key, 'with a kind of work'))
        return came[0]
      })
      expect(started.length, key).toBeGreaterThan(QUIET.length / 2)
    }
  })
})
