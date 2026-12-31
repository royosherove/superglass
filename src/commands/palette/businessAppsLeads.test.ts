// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { SHIPPED_PACKS } from '../../model/defaults'
import { chooseShell } from '../../store/shellChoice'
import type { Shell } from '../../store/shellChoice'
import { registerEveryCommand } from '../defs/everyCommand'
import type { ListState } from './firstRows'
import { leadsTo } from './packLeads'
import { enter, offered } from './tableStates'
import { listed } from './testkit'

/*
 * THE PACK “BUSINESS APPS” IN THE LIST OF COMMANDS. Its shapes stand behind every older row until one is named (`FIRST_SETS` of
 * ../../model/arrivals.ts): ./pastFirstSetsCases.ts walks what is typed on the way. Here: each name leads to its shape, one word finds the CRMs,
 * and a word that begins a name of the pack stays with the older shape that it names.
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
const SHAPES = SHIPPED_PACKS.find((pack) => pack.id === 'business-apps')?.shapes ?? []
const CRMS = ['crm', 'salesforce', 'hubspot', 'dynamics-365', 'zoho-crm', 'pipedrive'].map((name) => c(`business-apps-${name}`))
const LISTS: readonly (readonly [shell: Shell, state: ListState, toAddAShape: boolean])[] = (['full', 'lean'] as const).flatMap((shell) =>
  (['B0', 'BASIC'] as const).flatMap((state) => [false, true].map((toAddAShape) => [shell, state, toAddAShape] as const)),
)

describe('the list of commands with the pack “Business apps”', () => {
  it.each(LISTS)('leads to each shape for its name, lists the six CRMs for “crm”, and leads to the Till for “sale” (the %s UI, %s, opened to add a shape: %s)', (shell, state, toAddAShape) => {
    chooseShell(shell)
    enter(state)
    const list = offered()
    expect(SHAPES.length).toBeGreaterThan(0)
    for (const { id, name } of SHAPES) expect(leadsTo(list, name.toLowerCase(), toAddAShape).to?.id, name).toBe(c(id))
    const found = listed(list, 'crm', [], toAddAShape).map((row) => row.command.id)
    expect(found[0]).toBe(CRMS[0])
    expect(found).toEqual(expect.arrayContaining(CRMS))
    expect(leadsTo(list, 'sale', toAddAShape).to?.id).toBe(c('everyday-till'))
  })

  it.each(LISTS)('leads to Help desk for “helpdesk”, and lists the shapes of the pack for what a person says of them (the %s UI, %s, opened to add a shape: %s)', (shell, state, toAddAShape) => {
    chooseShell(shell)
    enter(state)
    const list = offered()
    const found = (typed: string) => listed(list, typed, [], toAddAShape).map((row) => row.command.id.replace(c('business-apps-'), ''))
    for (const [typed, brings] of Object.entries({
      helpdesk: ['help-desk', 'intercom', 'zendesk'],
      ticketing: ['help-desk', 'zendesk'],
      'support tickets': ['help-desk', 'zendesk'],
      'email marketing': ['marketing-app', 'hubspot', 'marketo'],
      'web traffic': ['web-analytics', 'google-analytics'],
    })) {
      const rows = found(typed)
      expect(rows, typed).toEqual(expect.arrayContaining(brings))
    }
    expect(found('helpdesk')[0]).toBe('help-desk')
  })
})
