import { describe, expect, it } from 'vitest'
import { EXTENSION_FORMAT, EXTENSION_LIMITS, EXTENSION_VERSION } from '../format'
import type { Extension } from '../format'
import { PACK_LIMITS } from './manifest'
import type { PackMember } from './packExtensions'
import { PLAN_SAYS, planMembers, planMembersOfInstall } from './planMembers'
import type { MemberPlanned } from './planMembers'

/**
 * The plan of the views and rules of the packs that one install would write: what a later pack is told of an id
 * and of a place that an earlier pack takes. Every table, name and amount here is made up: a beekeeper's packs.
 */

const MOST = EXTENSION_LIMITS.extensions
const MOST_OF_A_PACK = PACK_LIMITS.extensionFiles

function made(id: string, over: Partial<Extension> = {}): Extension {
  return { format: EXTENSION_FORMAT, version: EXTENSION_VERSION, id, kind: 'view', contract: 1, name: `Honey of ${id}`, about: 'What each hive gave.', by: 'person', made: '', changed: '', accepted: false, on: true, content: { title: 'Honey', columns: ['hive', 'jars'] }, ...over }
}
const member = (id: string, over: Partial<Extension> = {}): PackMember => ({ extension: made(id, over), says: 'It adds a tab.' })

type Row = Record<string, unknown>
const row = (id: string): Row => ({ id, kind: 'view', name: `Honey of ${id}`, about: '', by: 'person', made: 'then', changed: 'then', accepted: true, on: true })
const standing = (count: number): Row[] => Array.from({ length: count }, (_, index) => row(`x-frame-${index}`))
const SHIPS: Row[] = [{ kind: 'view', id: 'build', name: 'Build' }]
const listing = (over: Row = {}): Row => ({ kinds: [], builtIn: SHIPS, extensions: [], takenOut: [], ...over })

const add = (id: string): MemberPlanned => ({ id, does: 'add' })
const left = (id: string, why: string): MemberPlanned => ({ id, does: 'left', why })
const EITHER = [false, true]

describe('the plan of the views and rules of the packs of one install', () => {
  it.each(EITHER)('leaves a member whose id an earlier pack of the install brings, in other words too (replace %s)', (replace) => {
    const packs = [[member('x-honey')], [member('x-honey', { name: 'Nectar', about: 'Other words.' })]]
    expect(planMembersOfInstall(packs, listing(), [], replace)).toStrictEqual([[add('x-honey')], [left('x-honey', PLAN_SAYS.earlierPack)]])
  })

  it('leaves it whatever became of the first: an earlier pack whose member was left for its name', () => {
    const packs = [[member('x-honey', { name: 'Build' })], [member('x-honey')], [member('x-wax')]]
    expect(planMembersOfInstall(packs, listing(), [], false)).toStrictEqual([[left('x-honey', PLAN_SAYS.shipsName)], [left('x-honey', PLAN_SAYS.earlierPack)], [add('x-wax')]])
  })

  it('says a second member of one pack as a second of its pack, where an earlier pack brings the id too', () => {
    const packs = [[member('x-honey')], [member('x-honey'), member('x-honey')]]
    expect(planMembersOfInstall(packs, listing(), [], false)[1]).toStrictEqual([left('x-honey', PLAN_SAYS.earlierPack), left('x-honey', PLAN_SAYS.second)])
  })

  it.each<[number, string[]]>([
    [MOST - 1, ['add', 'left']],
    [MOST - 2, ['add', 'add', 'left']],
  ])('counts what an earlier pack adds against the most of a workspace: %i stand, one new id a pack', (stand, expected) => {
    const packs = expected.map((_, at) => [member(`x-swarm-${at}`)])
    const plans = planMembersOfInstall(packs, listing({ extensions: standing(stand) }), [], false)
    expect(plans.map(([one]) => one.does)).toEqual(expected)
    expect(plans.at(-1)).toStrictEqual([left(`x-swarm-${expected.length - 1}`, PLAN_SAYS.full)])
  })

  it('counts the most of a pack a pack: the twelfth member of a second pack is no member after the most', () => {
    const pack = (name: string): PackMember[] => Array.from({ length: MOST_OF_A_PACK + 1 }, (_, index) => member(`x-${name}-${index}`))
    const plans = planMembersOfInstall([pack('spring'), pack('autumn')], listing(), [], false)
    for (const plan of plans) expect(plan.map((one) => one.does)).toEqual([...Array.from({ length: MOST_OF_A_PACK }, () => 'add'), 'left'])
    expect(plans[1].at(-1)).toMatchObject({ why: PLAN_SAYS.pastTheMost })
  })

  it('answers one plan a pack, each as long as its members, and walks each list of the listing and the read once', () => {
    const walked = { builtIn: 0, extensions: 0, takenOut: 0, read: 0 }
    const counted = (list: Row[], name: keyof typeof walked): Row[] =>
      new Proxy(list, {
        get(target, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) walked[name] += 1
          return Reflect.get(target, key, receiver) as unknown
        },
      })
    const stands = listing({ builtIn: counted(SHIPS, 'builtIn'), extensions: counted(standing(3), 'extensions'), takenOut: counted([{ id: 'x-gone', kind: 'view', name: 'Honey', accepted: true }], 'takenOut') })
    const packs = Array.from({ length: 12 }, (_, pack) => Array.from({ length: MOST_OF_A_PACK }, (_, index) => member(`x-hive-${pack}-${index}`)))
    const plans = planMembersOfInstall(packs, stands, counted([row('x-frame-0'), row('x-frame-1')], 'read'), false)
    expect(plans.map((plan) => plan.length)).toEqual(packs.map((pack) => pack.length))
    expect(plans.flat()).toHaveLength(144)
    expect(plans.flat().filter((one) => one.does === 'add')).toHaveLength(MOST - 3)
    expect(walked).toEqual({ builtIn: SHIPS.length, extensions: 3, takenOut: 1, read: 2 })
  })

  it('answers no plan for packs that are no list, and an empty plan in the place of a pack that is no list', () => {
    const noList: unknown[] = [null, undefined, 'x-honey', 7, { length: 2, 0: [member('x-honey')] }]
    for (const packs of noList) expect(planMembersOfInstall(packs as PackMember[][], listing(), [], false)).toStrictEqual([])
    const packs = [null, 'x-honey', { length: 1, 0: member('x-honey') }, [member('x-honey')]] as unknown as PackMember[][]
    expect(planMembersOfInstall(packs, listing(), [], false)).toStrictEqual([[], [], [], [add('x-honey')]])
  })

  it('is the plan of a pack for one pack: every rule stands once', () => {
    const stands = listing({ extensions: [...standing(MOST - 2), { id: 'x-torn', kind: null }], takenOut: [{ id: 'x-gone', kind: 'view', name: 'Honey', accepted: true }] })
    const read = [made('x-frame-0', { accepted: true }), made('x-frame-1', { accepted: true, about: 'Other words.' })]
    const members = [member('x-frame-0'), member('x-frame-1'), member('x-torn'), member('x-gone'), member('build'), member('x-new'), member('x-new'), member('x-late'), null, member('x-over')] as PackMember[]
    for (const replace of EITHER) {
      const alone = planMembers(members, stands, read, replace)
      expect(planMembersOfInstall([members], stands, read, replace)).toStrictEqual([alone])
      expect(alone.map((one) => one.does)).toEqual(['same', replace ? 'change' : 'left', 'left', 'left', 'left', 'add', 'left', 'add', 'left', 'left'])
    }
  })

  it('says an id of an earlier pack in one fixed line of plain letters, no longer than the longest sentence before it', () => {
    expect(PLAN_SAYS.earlierPack).toMatch(/^[\x20-\x7e]+$/)
    expect(PLAN_SAYS.earlierPack.length).toBeLessThanOrEqual(PLAN_SAYS.shipsNameDrawn.length)
    expect(Math.max(...Object.values(PLAN_SAYS).map((sentence) => sentence.length))).toBe(122)
  })
})
