// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs/index'
import { resetApp, ui } from '../../../commands/defs/testkit'
import { findingsListedAgain, intendedFact, registerRule } from '../../../factory/advice'
import { lineToFinishDoc } from '../../../factory/advice/testkit'
import { readFactory } from '../../../factory/engine/graph'
import type { ArchDocument } from '../../../model/types'
import { parseDocument, serializeDocument } from '../../../model/validate'
import { openDocumentFromText } from '../../../persistence/documents'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { bakery, savedWithOldKey } from '../../../testing/olderFileOfAgents'
import { tooLarge } from '../../../testing/tooLarge'
import './index'

/**
 * The count in the message of an opening is taken from the list that the runtime has published for the drawing
 * on the stage: an opening reads the drawing and asks the rules as often with the older key as without it, and
 * the count is the one that a reading of the drawing by itself gives.
 */

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../../sim/simStore', () => ({ useSim: { getState: () => ({ playing: false, toggle: vi.fn(), stop: vi.fn(), burst: vi.fn() }) } }))

// Every reading of a drawing goes through this one function: the row counts its askings.
vi.mock('../../../factory/engine/graph', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../factory/engine/graph')>()
  return { ...actual, readFactory: vi.fn(actual.readFactory) }
})

/** The sentence as the message holds it, after a space. */
const SENTENCE = (count: number): string => ` ${count === 1 ? '1 finding' : `${count.toLocaleString('en-US')} findings`} about running this drawing ${count === 1 ? 'is' : 'are'} listed again.`

/** How often the rules were asked: an added rule that sees nothing counts each time. */
let rulesAsked = 0
let takeBack: (() => void)[] = []

beforeAll(() => registerAllCommands())

beforeEach(() => {
  localStorage.clear()
  resetApp(lineToFinishDoc())
  ui().setAppMode('factory')
  ui().setFactoryView('build')
  takeBack = [registerRule({ code: 'rows.counts', level: 'hint', title: 'Counts', find: () => ((rulesAsked += 1), []) })]
})

afterEach(() => {
  for (const back of takeBack) back()
  ui().holdPhase(null)
})

/** Opens the text as a pasted text is opened. Answers the one message, and how often the drawing was read and the rules were asked for it. */
function opened(text: string): { message: string; tone: string; reads: number; rules: number } {
  useUI.setState({ toasts: [] })
  vi.mocked(readFactory).mockClear()
  rulesAsked = 0
  openDocumentFromText(text)
  const said = ui().toasts
  expect(said).toHaveLength(1)
  return { message: said[0]!.message, tone: said[0]!.tone, reads: vi.mocked(readFactory).mock.calls.length, rules: rulesAsked }
}

/** What a reading of the drawing by itself counts: the drawing as the file gives it, read and advised for this alone. */
function countedAlone(text: string): number {
  const { doc } = parseDocument(text)
  return findingsListedAgain(doc, readFactory(doc))
}

/** The bakery with a second phase in which the taster comes in. */
function inTwoPhases(): ArchDocument {
  const doc = bakery('three')
  doc.phases = [{ id: 'today', name: 'Today' }, { id: 'pilot', name: 'Pilot' }]
  doc.nodes.taster!.phase = 'pilot'
  return doc
}

function withIntended(): ArchDocument {
  const doc = bakery('three')
  doc.nodes.oven!.factory = { facts: { [intendedFact('releaseWithoutReview')]: 'yes' } }
  return doc
}

const CASES: readonly [string, () => ArchDocument, number][] = [
  ['three agents at work', () => bakery('three'), 3],
  ['one agent alone', () => bakery('one'), 1],
  ['one finding marked as intended', withIntended, 2],
  ['a drawing in two phases', inTwoPhases, 3],
]

describe('the count of the findings listed again, taken from the published list', () => {
  it.each(CASES)('reads the drawing and asks the rules no more often with the older key than without it: %s', (_name, make) => {
    const doc = make()
    const without = opened(serializeDocument(doc))
    const withKey = opened(savedWithOldKey(make(), true))
    expect(without.message).toBe('Opened "Bakery line".')
    expect(withKey.message).toContain('listed again.')
    expect([withKey.reads, withKey.rules]).toEqual([without.reads, without.rules])
    expect(without.rules).toBeGreaterThan(0)
  })

  it.each(CASES)('says the count that a reading of the drawing by itself gives: %s', (_name, make, count) => {
    const text = savedWithOldKey(make(), true)
    expect(opened(text)).toMatchObject({ message: `Opened "Bakery line".${SENTENCE(count)}`, tone: 'info' })
    expect(countedAlone(text)).toBe(count)
  })

  it('says the same count when the same file is opened over itself', () => {
    const text = savedWithOldKey(bakery('three'), true)
    opened(text)
    const again = opened(text)
    expect(again.message).toBe(`Opened "Bakery line".${SENTENCE(3)}`)
    expect(useDoc.getState().doc.name).toBe('Bakery line')
  })

  it('says the count of the whole drawing while a phase of the drawing before it held the stage', () => {
    opened(serializeDocument(inTwoPhases()))
    ui().holdPhase({ phase: 'today', shapes: ['mixer', 'oven'], gone: [] })
    expect(opened(savedWithOldKey(inTwoPhases(), true)).message).toBe(`Opened "Bakery line".${SENTENCE(3)}`)
  })

  it('counts what an added rule lists, and writes thousands with a comma', () => {
    const many = Array.from({ length: 5000 }, (_, at) => ({ id: `rows.many:mixer:o${at}`, code: 'rows.many', level: 'hint', at: { node: 'mixer' }, all: [{ node: 'mixer' }], title: 'Many', say: 'Said.', involves: { nodes: ['mixer'], edges: [] }, outcome: `o${at}`, intendedAt: null }))
    takeBack.push(registerRule({ code: 'rows.many', level: 'hint', title: 'Many', find: () => many } as unknown as Parameters<typeof registerRule>[0]))
    const text = savedWithOldKey(bakery('three'), true)
    const withKey = opened(text)
    expect(withKey.message).toBe(`Opened "Bakery line".${SENTENCE(5003)}`)
    expect(countedAlone(text)).toBe(5003)
    const without = opened(serializeDocument(bakery('three')))
    expect([withKey.reads, withKey.rules]).toEqual([without.reads, without.rules])
  })

  it('says the name alone for a drawing too large to run, for plain shapes and in Basic, and asks nothing more', () => {
    const large = opened(savedWithOldKey(tooLarge(), true))
    expect(large.message).not.toContain('listed again')
    expect([large.reads, large.rules]).toEqual(Object.values(opened(serializeDocument(tooLarge()))).slice(2))
    expect(opened(savedWithOldKey(bakery('plain'), true)).message).toBe('Opened "Bakery line".')
    ui().setAppMode('basic')
    expect(opened(savedWithOldKey(bakery('three'), true))).toMatchObject({ message: 'Opened "Bakery line".', reads: 0, rules: 0 })
  })
})
