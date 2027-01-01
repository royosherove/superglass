// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { registerEveryCommand } from '../defs/everyCommand'
import type { Command } from '../registry'
import type { ListState } from './firstRows'
import { paletteRows } from './model'
import type { PaletteItem } from './model'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * A NAME STANDS ABOVE A DESCRIPTION (`aNameBeforeADescription`), further down. First: A WHOLE WORD STANDS ABOVE LETTERS (`aWholeWordBeforeLetters` of ./order.ts), on the real registry and on a few commands of its own: a row that has what was
 * typed as a word of its title, of another name or of the everyday words of its shape stands above every row that only has its letters somewhere.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

// The choice of interface outlives a test: every other file of the folder reads the classic UI's list.
afterEach(() => chooseShell('full'))

const LISTS: readonly (readonly [shell: Shell, state: ListState])[] = [
  ['full', 'B0'],
  ['full', 'BASIC'],
  ['lean', 'B0'],
  ['lean', 'BASIC'],
]
const DOORS = [false, true]

function listOf(shell: Shell, state: ListState): Command[] {
  chooseShell(shell)
  enter(state)
  return offered()
}

const command = (title: string, enabled = true): Command => ({ id: title, title, group: 'Edit', run: () => {}, ...(enabled ? {} : { enabled: () => false }) })
const titlesOf = (commands: readonly Command[], typed: string): string[] => paletteRows(commands, typed).filter((row): row is PaletteItem => row.type === 'command').map((row) => row.command.title)

describe('a row that has the word typed whole', () => {
  it.each(LISTS)('leads over rows that only have its letters, whatever came first (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const first: Readonly<Record<string, readonly string[]>> = {
      ads: ['Ads account', 'Google Ads'],
      hr: ['HR system'],
      erp: ['ERP system'],
      host: ['Code host'],
      // By an everyday word of the shape.
      etl: ['Ingestion job'],
      async: ['Message broker'],
    }
    for (const toAddAShape of DOORS) {
      for (const [typed, titles] of Object.entries(first)) expect(listed(list, typed, [], toAddAShape).slice(0, titles.length).map((row) => row.command.title), typed).toEqual(titles)
    }
  })

  it.each(LISTS)('takes no row from one that has the word, or begins with it, or has its letters for initials (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const lead = (typed: string): string | undefined => listed(list, typed)[0]?.command.title
    expect(lead('home')).toBe('Zoom to fit')
    // Initials lead over an everyday word and over a resource icon that has the word: “AWS IoT: Fire TV”.
    expect(lead('tv')).toBe('Top view')
    expect(lead('ml')).toBe('Move layer up')
    // One letter is no word to lead by.
    expect(listed(list, 'q')[0]?.positions).toHaveLength(1)
  })

  it.each(LISTS)('gives way to a shape that has the word among its everyday words and in its title, where it is a part of a joined word of the title: “mail” is Email (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    for (const toAddAShape of DOORS) {
      const titles = listed(list, 'mail', [], toAddAShape).map((row) => row.command.title)
      expect(titles[0]).toBe('Email')
      expect(titles.slice(0, 4)).toContain('AWS WorkMail')
      // No shape has these words for everyday ones: a part of a joined word still stands above letters.
      expect(listed(list, 'workmail', [], toAddAShape)[0]?.command.title).toBe('AWS WorkMail')
    }
    if (state === 'BASIC') expect(listed(list, 'now')[0]?.command.title).toBe('ServiceNow')
  })

  it.each(LISTS)('leaves a greyed row that is called so in its place: “delete” is Delete (%s UI, %s)', (shell, state) => {
    expect(listed(listOf(shell, state), 'delete')[0]).toMatchObject({ enabled: false, command: { id: 'edit.delete' } })
  })

  it('takes no row from a command that has the word among its keywords: “name” with a shape selected is Rename', () => {
    expect(titlesOf([{ ...command('Rebread'), keywords: 'oven bread' }, command('Buy some bread')], 'bread')).toEqual(['Buy some bread', 'Rebread'])
    for (const shell of ['full', 'lean'] as const) expect(listed(listOf(shell, 'B1'), 'name')[0]?.command.id, shell).toBe('edit.text')
  })

  it('keeps the order of the rows that have the word, and of those that only have its letters', () => {
    const rows = ['Broadside', 'Two sides', 'Side by side', 'Set it down early'].map((title) => command(title))
    expect(titlesOf(rows, 'side')).toEqual(['Side by side', 'Two sides', 'Set it down early', 'Broadside'])
    expect(titlesOf([command('Broad oats'), command('Bake on a tray'), command('Loaf of oat')], 'oat')).toEqual(['Loaf of oat', 'Broad oats', 'Bake on a tray'])
  })
})

describe('a shape whose title has the typed word whole', () => {
  it.each(LISTS)('leads over shapes that have it only as the end of a joined word, and so does a service of AWS (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const first: Readonly<Record<string, readonly string[]>> = {
      docs: ['Docs portal', 'Docs release', 'AWS WorkDocs'],
      sync: ['Realtime sync', 'AWS AppSync'],
      fabric: ['AWS RTB Fabric', 'Elastic Fabric Adapter', 'AWS AppFabric'],
      guru: ['AWS DevOps Guru', 'AWS CodeGuru'],
    }
    for (const toAddAShape of DOORS) {
      for (const [typed, titles] of Object.entries(first)) expect(listed(list, typed, [], toAddAShape).slice(0, titles.length).map((row) => row.command.title), typed).toEqual(titles)
      // The joined word typed out is its own name, and a command or a resource icon that has the word moves no shape.
      expect(listed(list, 'workdocs', [], toAddAShape)[0]?.command.title).toBe('AWS WorkDocs')
      expect(listed(list, 'house', [], toAddAShape)[0]?.command.title).toBe('ClickHouse')
      expect(listed(list, 'route', [], toAddAShape)[0]?.command.title).toBe('OpenRouter')
    }
  })

  it.each(LISTS)('leads over shapes that hold it only in what is said about them (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    const first: Readonly<Record<string, string>> = {
      payments: 'Payments and billing',
      gpu: 'GPU capacity',
      framework: 'Agent framework',
      online: 'Online shop',
      'sensitive data': 'Sensitive data masking',
    }
    for (const toAddAShape of DOORS) for (const [typed, title] of Object.entries(first)) expect(listed(list, typed, [], toAddAShape)[0]?.command.title, typed).toBe(title)
    expect(listed(list, 'payments').map((row) => row.command.title)).toContain('AWS Payment Cryptography')
  })

  it.each(LISTS)('moves no row for a word that is only begun, or that the title has without another typed word (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    expect(listed(list, 'quer')[0]?.command.title).toBe('AWS HealthLake')
    expect(listed(list, 'run it')[0]?.command.title).not.toBe('Run log')
  })

  it.each(LISTS)('takes no row where it is a product, a service of AWS or a resource icon, nor from a shape that is called so (%s UI, %s)', (shell, state) => {
    const list = listOf(shell, state)
    expect(listed(list, 'machines')[0]?.command.title).not.toContain('Azure')
    expect(listed(list, 'metrics')[0]?.command.title).toBe('Monitoring')
    expect(listed(list, 'sql')[0]?.command.title).not.toBe('Azure SQL Database')
    expect(listed(list, 'tasks')[0]?.command.title).not.toBe('Google Cloud Tasks')
  })
})

describe('rows that only scattered letters found', () => {
  it('stand with those that can run first', () => {
    expect(titlesOf([command('Bread oven', false), command('Baker is on duty')], 'bdu')).toEqual(['Baker is on duty'])
    expect(titlesOf([command('Oven timer', false), command('Oat biscuit maker')], 'otme')).toEqual(['Oat biscuit maker', 'Oven timer'])
  })

  it('stay as they are where a command that takes something away would come to lead', () => {
    for (const [shell, state] of LISTS.filter(([ui]) => ui === 'full')) expect(listed(listOf(shell, state), 'delte')[0]).toMatchObject({ enabled: false, command: { id: 'edit.delete' } })
  })
})
