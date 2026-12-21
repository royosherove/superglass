// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRule } from '../../../factory/advice'
import { readFactory } from '../../../factory/engine/graph'
import { serializeDocument } from '../../../model/validate'
import { initPersistence, openFromFile, openFromText, reopenPrevious, shutdownPersistence } from '../../../persistence'
import { PREVIOUS_KEY } from '../../../persistence/storage'
import { jsonFile, recordToasts, visit } from '../../../persistence/testing/app'
import { useUI } from '../../../store/uiStore'
import { bakery, savedWithOldKey } from '../../../testing/olderFileOfAgents'
import { inNewTab } from '../../docTabs/openTabs'
import './index'

/**
 * The count of the findings listed again at every door that opens a drawing, with the store of files and the
 * view as the app has them: a picked file, a pasted text, a tab beside and the copy that this browser kept. At
 * each the drawing is read and the rules are asked as often with the older key as without it.
 */

vi.mock('../../../samples', async () => (await import('../../../persistence/testing/app')).fakeSamplesModule())

// Every reading of a drawing goes through this one function: the rows count its askings.
vi.mock('../../../factory/engine/graph', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../factory/engine/graph')>()
  return { ...actual, readFactory: vi.fn(actual.readFactory) }
})

const FILE = 'Bakery line.superglass.json'
const LISTED = ' 3 findings about running this drawing are listed again.'

let toasts: ReturnType<typeof recordToasts>
/** How often the rules were asked: an added rule that sees nothing counts each time. */
let rulesAsked = 0
let takeBack = (): void => {}

/** The store of files as a first visit has it, or with `kept` as the copy of the drawing that was open before. */
function start(kept?: string): void {
  shutdownPersistence()
  localStorage.clear()
  sessionStorage.clear()
  if (kept !== undefined) localStorage.setItem(PREVIOUS_KEY, kept)
  visit()
  initPersistence()
  useUI.setState({ appMode: 'factory' })
}

beforeEach(() => {
  start()
  toasts = recordToasts()
  takeBack = registerRule({ code: 'rows.counts', level: 'hint', title: 'Counts', find: () => ((rulesAsked += 1), []) })
})

afterEach(() => {
  takeBack()
  shutdownPersistence()
  toasts.stop()
})

type Door = (text: string) => Promise<void> | void

const DOORS: readonly [string, Door, string][] = [
  ['a picked file', (text) => openFromFile(jsonFile(FILE, text)), `Opened “${FILE}”.`],
  ['a pasted text', (text) => openFromText(text), 'Opened "Bakery line".'],
  ['a tab beside', (text) => inNewTab(() => openFromFile(jsonFile(FILE, text))), `Opened “${FILE}”.`],
]

/** Goes through the door. Answers the first message, and how often the drawing was read and the rules were asked on the way. */
async function through(door: Door, text: string): Promise<{ message: string; tone: string; asked: [number, number] }> {
  toasts.clear()
  vi.mocked(readFactory).mockClear()
  rulesAsked = 0
  await door(text)
  const first = toasts.all[0]!
  return { message: first.message, tone: first.tone, asked: [vi.mocked(readFactory).mock.calls.length, rulesAsked] }
}

describe('the count of the findings listed again at each door', () => {
  it.each(DOORS)('is said after the name and costs no reading and no asking of the rules: %s', async (_name, door, name) => {
    const without = await through(door, serializeDocument(bakery('three')))
    start()
    const withKey = await through(door, savedWithOldKey(bakery('three'), true))
    expect(without).toMatchObject({ message: name, tone: 'success' })
    expect(withKey).toMatchObject({ message: `${name}${LISTED}`, tone: 'info' })
    expect(withKey.asked).toEqual(without.asked)
    expect(without.asked[1]).toBeGreaterThan(0)
  })

  it('is said by Reopened with the tone of Opened, and costs no reading and no asking of the rules', async () => {
    const kept = ' The one you had open is kept: File, Reopen previous.'
    start(serializeDocument(bakery('three')))
    const without = await through(() => reopenPrevious(), '')
    start(savedWithOldKey(bakery('three'), true))
    const withKey = await through(() => reopenPrevious(), '')
    expect(without).toMatchObject({ message: `Reopened "Bakery line".${kept}`, tone: 'success' })
    expect(withKey).toMatchObject({ message: `Reopened "Bakery line".${LISTED}${kept}`, tone: 'info' })
    expect(withKey.asked).toEqual(without.asked)
    expect(without.asked[1]).toBeGreaterThan(0)
  })
})
