// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { describeFactory } from '../../api/factoryText'
import { takeRunOff, useRun } from '../../factory/runStore'
import { resolveNodeFactory } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useUI } from '../../store/uiStore'
import { setRunsAsFactory } from '../../ui/factory/picture/actions'
import { installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { cameOfDoor } from './startedTestkit'
import { press, resetApp } from './testkit'

/*
 * Every example that is marked as a picture, not a factory, walked once: the text of the factory says no figure
 * for a shape on which none was set, and in Build no key of a run makes one.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const MARKED = SAMPLES.map(({ id }) => ({ id, doc: loadSample(id) as ArchDocument })).filter(({ doc }) => notMeantToRun(doc))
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

describe('every example that is marked as a picture, not a factory', () => {
  it('counts the four cards of the tab "Factory specs" among them', () => {
    expect(MARKED.map(({ id }) => id)).toEqual(expect.arrayContaining(['abstract-one-station', 'abstract-factory', 'open-factory-ticket-line', 'open-factory-page-line']))
  })

  it('says no figure in "Parts" of its text for a shape on which nothing was set', () => {
    for (const { id, doc } of MARKED) {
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
    for (const { id, doc } of MARKED) {
      const text = describeFactory(doc)
      expect(text, id).not.toMatch(/This drawing runs as|Work starts at|Nothing starts work yet|No shape takes part in a run yet|built in\): /)
      expect(text, id).not.toContain('\n\n\n')
    }
  })

  /** Presses the key on the example in Build and says what came of it, with the mark as the example has it or taken off first. */
  function pressedOn(doc: ArchDocument, key: string, mark: 'as it is' | 'taken off'): ReturnType<typeof cameOfDoor> {
    resetApp(doc)
    useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null })
    if (mark === 'taken off') setRunsAsFactory(true)
    useUI.setState({ toasts: [] })
    press(key)
    const came = cameOfDoor()
    useRun.getState().pause()
    takeRunOff()
    return came
  }

  it('comes at each key of a run in Build to what it comes to with the mark taken off, and most of them start something', () => {
    for (const key of KEYS) {
      const started = MARKED.filter(({ id, doc }) => {
        const came = pressedOn(doc, key, 'as it is')
        expect(came, `${id} ${key}`).toEqual(pressedOn(doc, key, 'taken off'))
        return came[0]
      })
      expect(started.length, key).toBeGreaterThan(MARKED.length / 2)
    }
  })
})
