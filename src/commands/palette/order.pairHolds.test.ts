import { describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../meta'
import type { CommandDef } from '../meta'
import { foundHow, known, pairHolds } from './order'
import type { Found, Listed } from './order'
import type { StepsAside } from './stepsAside'
import { listed } from './testkit'

/*
 * When a pair of ./stepsAside.ts holds for what was typed (`pairHolds` of ./order.ts), on made-up pairs; and the step under rows that wait
 * asking it, on a made-up table that stands in for the app's in this file alone. The pairs of the app by their typings: ./order.test.ts.
 */

const { ASIDE } = vi.hoisted(() => ({ ASIDE: 'view.pondLilac' }))
const LED = 'view.pondLilyPad'
const OTHER = 'view.pondOther'

vi.mock('./stepsAside', async (theApps) => {
  const table = await theApps<typeof import('./stepsAside')>()
  const withABeginning: StepsAside = { aside: ASIDE, for: table.THE_ROW_UNDER_IT, when: 'whether or not the other can run', upTo: ['pond lil'], from: 'pond l', underRowsThatWait: true, why: 'Made up: a pair with a beginning that holds under rows that wait.' }
  return { ...table, STEPS_ASIDE: [withABeginning] }
})

const command = (id: string, title: string, more: Partial<CommandDef> = {}): CommandDef => ({ id, title, group: 'View', run: () => {}, ...more })
const pair = (more: Partial<StepsAside> = {}): StepsAside => ({ aside: ASIDE, for: LED, when: 'whether or not the other can run', why: 'Made up.', ...more })

/** A command as a typing finds it, with a row that can run or waits. */
function foundRow(def: CommandDef, typed: string, enabled: boolean): Found<Listed> {
  const [made] = splitDefs([def])
  const how = foundHow(known(made), typed)
  if (!how) throw new Error(`“${typed}” does not find ${def.id}`)
  return { ...how, row: { command: made, enabled } }
}

describe('a pair holds for what was typed', () => {
  it('where the list reads what is meant, and elsewhere only where the pair says in Basic too', () => {
    expect(pairHolds(pair(), 'pond', true, [])).toBe(true)
    expect(pairHolds(pair(), 'pond', false, [])).toBe(false)
    expect(pairHolds(pair({ inBasicToo: true }), 'pond', false, [])).toBe(true)
  })

  it('unless the command it names in `unless` is listed and can run', () => {
    const heldOffBy = pair({ unless: OTHER })
    const other = command(OTHER, 'Pond other')
    expect(pairHolds(heldOffBy, 'pond', true, [foundRow(other, 'pond', true)])).toBe(false)
    expect(pairHolds(heldOffBy, 'pond', true, [foundRow(other, 'pond', false)])).toBe(true)
    expect(pairHolds(heldOffBy, 'pond', true, [])).toBe(true)
  })

  it('on the way to one of its wordings and for it whole, and no further', () => {
    const withAnEnd = pair({ upTo: ['pond lil', 'lake'] })
    for (const typed of ['p', 'pond', 'pond l', 'pond lil', 'la', 'lake']) expect(pairHolds(withAnEnd, typed, true, []), typed).toBe(true)
    for (const typed of ['pond lily', 'pond lil x', 'lil', 'lakes']) expect(pairHolds(withAnEnd, typed, true, []), typed).toBe(false)
    expect(pairHolds(pair({ upTo: [] }), 'pond', true, [])).toBe(false)
  })

  it('from its beginning on, and not on the way to it', () => {
    const withABeginning = pair({ from: 'pond l' })
    for (const typed of ['pond l', 'pond lil', 'pond lily pad']) expect(pairHolds(withABeginning, typed, true, []), typed).toBe(true)
    for (const typed of ['p', 'pond', 'pond x', 'lily']) expect(pairHolds(withABeginning, typed, true, []), typed).toBe(false)
  })
})

describe('the step under rows that wait', () => {
  it('holds from the beginning of its pair and not before: short of it the rows that can run stand as their names put them', () => {
    const waits = 'view.pondLab'
    const defs = [command(waits, 'Pond lab', { enabled: () => false }), command(ASIDE, 'Pond lilac'), command(LED, 'Pond lily pad')]
    const rows = (typed: string) => listed(splitDefs(defs), typed).map((row) => row.command.id)
    expect(rows('pond l')).toEqual([waits, LED, ASIDE])
    expect(rows('pond')).toEqual([waits, ASIDE, LED])
  })
})
