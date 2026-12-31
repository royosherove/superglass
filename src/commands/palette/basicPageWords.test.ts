// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { COMMANDS } from '../../find/words'
import { useDoc } from '../../store/docStore'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { reachOf } from '../../ui/find/drawingItems'
import { itemsFound } from '../../ui/find/useItemsFound'
import { everydayWords } from '../../ui/rail/library'
import { registerEveryCommand } from '../defs/everyCommand'
import type { ListState } from './firstRows'
import { MAX_RESULTS, paletteSearch } from './model'
import type { PaletteItem } from './model'
import { withItems, withShapesByWords } from './onDrawing'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE CLASSIC UI'S LIST IN BASIC, on the real registry: a shape is found there by the words that the page of its pack lists after "Also found by". It
 * stands before the rows of scattered letters alone and under every other. The other lists have such a shape among their rows.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const c = (shape: string): string => `insert.concept.${shape}`
const said = (rows: readonly PaletteItem[]): Array<[string, boolean, string | undefined]> => rows.map((row) => [row.command.id, row.enabled, row.also])

function listOf(shell: Shell, state: ListState): ReturnType<typeof offered> {
  chooseShell(shell)
  enter(state)
  return offered()
}

describe('a shape by the words of its page, in the classic UI in Basic', () => {
  it('stands before the rows of scattered letters, which keep their order, can be run, and says the word', () => {
    const list = listOf('full', 'BASIC')
    for (const [typed, shape] of [['excel', 'business-apps-spreadsheet'], ['payroll', 'business-apps-hr-system']]) {
      const { rows, byWords } = paletteSearch(list, typed)
      expect(rows.length, typed).toBeGreaterThan(0)
      expect(rows.every((row) => row.type === 'command' && row.scattered), typed).toBe(true)
      expect(said(byWords)).toEqual([[c(shape), true, typed]])
      expect(listed(list, typed)).toEqual([...byWords, ...rows])
    }
  })

  it('stands once, where the word puts it, where the scattered letters of its own name found it as well', () => {
    const list = listOf('full', 'BASIC')
    const { rows, byWords } = paletteSearch(list, 'dwh')
    const scattered = rows.filter((row) => row.type === 'command' && row.command.id === c('data-warehouse'))
    expect(scattered).toMatchObject([{ scattered: true }])
    expect(said(byWords)).toEqual([[c('data-warehouse'), true, 'dwh']])
    expect(listed(list, 'dwh')).toEqual([...byWords, ...rows.filter((row) => !scattered.includes(row))])
  })

  it('stands under every row that holds the word itself', () => {
    const list = listOf('full', 'BASIC')
    const { rows, byWords } = paletteSearch(list, 'tester')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((row) => row.type === 'command' && row.scattered)).toBe(false)
    expect(byWords.length).toBeGreaterThan(0)
    expect(listed(list, 'tester')).toEqual([...rows, ...byWords])
  })

  it('stands under what is found on the drawing, with the commands', () => {
    const list = listOf('full', 'BASIC')
    const layerId = useUI.getState().activeLayerId
    useDoc.getState().addNode({ layerId, x: 4000, z: 4000, label: 'Fivetran import' })
    const { doc } = useDoc.getState()
    const { rows, byWords } = paletteSearch(list, 'fivetran')
    const page = withShapesByWords(withItems(rows, itemsFound(doc, reachOf(doc), 'fivetran'), 'fivetran'), byWords)
    expect(page.map((row) => (row.type === 'heading' ? row.title : row.type === 'command' ? row.command.id : 'an item'))).toEqual([expect.any(String), 'an item', COMMANDS, c('business-apps-data-connector')])
  })

  it('is the first row where nothing else was found', () => {
    expect(said(listed(listOf('full', 'BASIC'), 'fivetran'))).toEqual([[c('business-apps-data-connector'), true, 'fivetran']])
  })

  it('is found by the word begun, by the word after a question, and beside a word of its own', () => {
    const list = listOf('full', 'BASIC')
    for (const typed of ['fivet', 'how do i add fivetran', 'fivetran connector']) expect(paletteSearch(list, typed).byWords.map((row) => row.command.id), typed).toContain(c('business-apps-data-connector'))
  })

  it('is not brought by a word of one letter or two, nor where another word was found nowhere', () => {
    const list = listOf('full', 'BASIC')
    for (const typed of ['f', 'fi', 'db', 'xl', 'fivetran zzyzx']) expect(paletteSearch(list, typed).byWords, typed).toEqual([])
  })

  it('holds for every word of every pack: the shape is in the list, or the list says how many more there are', () => {
    const list = listOf('full', 'BASIC')
    const byWord = new Map<string, string[]>()
    for (const { id } of CONCEPTS) for (const word of everydayWords(id).split(' ')) if (word.length >= 3) byWord.set(word, [...(byWord.get(word) ?? []), id])
    expect(byWord.size).toBeGreaterThan(900)
    const missing = [...byWord].flatMap(([word, shapes]) => {
      const { rows, byWords, more } = paletteSearch(list, word)
      expect(rows.length + byWords.length, word).toBeLessThanOrEqual(Math.max(MAX_RESULTS, rows.length + 8))
      const ids = new Set([...rows, ...byWords].flatMap((row) => (row.type === 'command' ? [row.command.id] : [])))
      return more > 0 ? [] : shapes.filter((id) => !ids.has(c(id))).map((id) => `${id} by "${word}"`)
    })
    expect(missing).toEqual([])
  }, 240_000)

  it('stands among the rows, and is laid with none, where the list reads what is meant', () => {
    for (const [shell, state] of [['lean', 'BASIC'], ['full', 'B0'], ['lean', 'B0']] as const) {
      const { rows, byWords } = paletteSearch(listOf(shell, state), 'fivetran')
      expect([byWords, rows[0].type === 'command' && rows[0].command.id], `${shell} ${state}`).toEqual([[], c('business-apps-data-connector')])
    }
  })
})
