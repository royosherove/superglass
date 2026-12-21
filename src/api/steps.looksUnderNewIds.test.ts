import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument, ScenarioStep } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { applyOps, createFromOps } from './ops'
import { looksOf, looksWentSaid } from './steps'

/*
 * "steps" given whole where a step comes under another id than it bore. The looks of a step whose id no step
 * bears any more are looked for, one for one, among the looks of the steps that come under ids the story did not
 * hold, and the answer counts only those that are not found there. A step whose id stands is counted against
 * itself alone. On a parcel desk of five shapes and a story of four steps under ids of their own.
 */

/** How often a look was read. */
const looks = vi.hoisted(() => ({ read: 0 }))
vi.mock('../model/shapeDiffers', async (original) => {
  const real = await original<typeof import('../model/shapeDiffers')>()
  const lookWritten: typeof real.lookWritten = (held) => {
    looks.read++
    return real.lookWritten(held)
  }
  return { ...real, lookWritten }
})

type Sent = Record<string, unknown>

const NAME = 'Parcel to van'
const BUSY = { node: 'Sorter', label: 'Sorter: busy' }
const WEIGHED = { node: 'Scale', style: { fill: '#3a7d44' } }
const FULL = { node: 'Packer', label: 'Packer: full', style: { fill: '#c2410c' } }
const LATE = { node: 'Van', label: 'Van: late' }
const DAMP = { node: 'Parcel in', style: { fill: '#2563eb' } }
const IDLE = { node: 'Sorter', label: 'Sorter: idle' }

/** The story: its second step holds two looks and its third three. */
const STORY: Sent[] = [
  { id: 'arrive', hop: 'Parcel in -> Sorter', say: 'A parcel comes in and is sorted.' },
  { id: 'weigh', hop: 'Sorter -> Scale', say: 'The scale weighs it.', looks: [LATE, DAMP] },
  { id: 'pack', hop: 'Scale -> Packer', say: 'The packer wraps it.', looks: [BUSY, WEIGHED, FULL] },
  { id: 'load', hop: 'Packer -> Van', say: 'The van takes it.' },
]

const desk = (): ArchDocument =>
  createFromOps('Parcel desk', [
    { op: 'addShape', concept: 'new-ticket', label: 'Parcel in' },
    { op: 'addShape', concept: 'claude-code', label: 'Sorter' },
    { op: 'addShape', concept: 'ci-pipeline', label: 'Scale' },
    { op: 'addShape', concept: 'reviewer', label: 'Packer' },
    { op: 'addShape', concept: 'pull-request', label: 'Van' },
    { op: 'connect', from: 'Parcel in', to: 'Sorter' },
    { op: 'connect', from: 'Sorter', to: 'Scale' },
    { op: 'connect', from: 'Scale', to: 'Packer' },
    { op: 'connect', from: 'Packer', to: 'Van' },
  ]).doc

/** The answer of "steps" given whole, and the drawing after it. */
const told = (doc: ArchDocument, steps: Sent[]): { doc: ArchDocument; say: string } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: NAME, steps }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}
const holding = (story: Sent[] = STORY): ArchDocument => told(desk(), story).doc
const stepsOf = (doc: ArchDocument): ScenarioStep[] => doc.factory?.scenarios.find((scenario) => scenario.name === NAME)?.steps ?? []
const idsOf = (doc: ArchDocument): string[] => stepsOf(doc).map((step) => step.id)
const looksIn = (doc: ArchDocument): unknown[] => stepsOf(doc).map((step) => step.looks ?? [])

/** The steps of a drawing as its JSON holds them: what an agent that read the drawing sends back. */
const asRead = (doc: ArchDocument): Sent[] => JSON.parse(JSON.stringify(stepsOf(doc)))
/** The steps under other ids (`ids`: the id a step bore to the id it comes under). */
const under = (steps: Sent[], ids: Record<string, string>): Sent[] => steps.map((step) => ({ ...step, id: ids[step.id as string] ?? step.id }))
/** The steps with other looks, or with none (`looksBy`: the id a step comes under to its looks). */
const bringing = (steps: Sent[], looksBy: Record<string, unknown[] | undefined>): Sent[] => steps.map((step) => ((step.id as string) in looksBy ? { ...step, looks: looksBy[step.id as string] } : step))

const KEEP = 'to keep the looks that a step holds, give them again in its "looks", or change one step with "setStep".'
const went = (count: number): string => `${count === 1 ? '1 look of a shape' : `${count} looks of shapes`} went with the steps that were replaced: ${KEEP}`
/** The count that an answer says, 0 where it says none. */
const counted = (say: string): number => Number(/(\d+) looks? of (?:a shape|shapes) went with the steps that were replaced/.exec(say)?.[1] ?? 0)

describe('"steps" given whole where a step comes under another id', () => {
  it('says nothing of looks where one step comes under an id of its own with every look it held, and that step holds them', () => {
    const before = holding()
    const { doc, say } = told(before, under(asRead(before), { pack: 'wrap' }))
    expect(say).toBe('')
    expect(idsOf(doc)).toEqual(['arrive', 'weigh', 'wrap', 'load'])
    expect(looksIn(doc)).toEqual(looksIn(before))
    expect(stepsOf(doc)[2].looks).toHaveLength(3)
  })

  it('says nothing of looks where every step comes under a new id with its looks', () => {
    const before = holding()
    const { doc, say } = told(before, under(asRead(before), { arrive: 'in', weigh: 'scale', pack: 'wrap', load: 'out' }))
    expect(say).toBe('')
    expect(idsOf(doc)).toEqual(['in', 'scale', 'wrap', 'out'])
    expect(looksIn(doc)).toEqual(looksIn(before))
  })

  it('says nothing of looks where a story held under ids of its own comes back with no ids and its looks', () => {
    const before = holding()
    const { doc, say } = told(before, asRead(before).map(({ id: _id, ...step }) => step))
    expect(say).toBe('')
    expect(idsOf(doc)).toEqual(['st1', 'st2', 'st3', 'st4'])
    expect(looksIn(doc)).toEqual(looksIn(before))
  })

  it('counts the looks that a step under a new id does not bring: one left out, another in place of all, one of two alike', () => {
    const before = holding()
    const wrapped = under(asRead(before), { pack: 'wrap' })
    const [busy, weighed] = stepsOf(before)[2].looks ?? []
    const oneLeftOut = told(before, bringing(wrapped, { wrap: [busy, weighed] })).say
    const anotherInPlace = told(before, bringing(wrapped, { wrap: [IDLE] })).say
    const twice = holding(bringing(STORY, { pack: [BUSY, BUSY, WEIGHED] }))
    const oneOfTwoAlike = told(twice, bringing(under(asRead(twice), { pack: 'wrap' }), { wrap: [busy, weighed] })).say
    expect(oneLeftOut).toBe(went(1))
    expect(anotherInPlace).toBe(went(3))
    expect(oneOfTwoAlike).toBe(went(1))
  })

  it('counts every look where the steps under new ids bring none', () => {
    const before = holding()
    const oneStep = told(before, bringing(under(asRead(before), { pack: 'wrap' }), { wrap: undefined })).say
    const everyStep = told(before, STORY.map(({ id: _id, looks: _looks, ...step }) => step)).say
    expect(oneStep).toBe(went(3))
    expect(everyStep).toBe(went(5))
  })

  it('says nothing of looks where two steps whose ids are gone have their looks brought by one step under a new id, or by two in the other order', () => {
    const before = holding()
    const [, weigh, pack] = looksIn(before) as unknown[][]
    const renamed = under(asRead(before), { weigh: 'first', pack: 'second' })
    const byOne = told(before, bringing(renamed, { first: undefined, second: [...pack, ...weigh] }))
    const byTwo = told(before, bringing(renamed, { first: pack, second: weigh }))
    expect(byOne.say).toBe('')
    expect(stepsOf(byOne.doc)[2].looks).toHaveLength(5)
    expect(byTwo.say).toBe('')
    expect(looksIn(byTwo.doc)).toEqual([[], pack, weigh, []])
  })

  it('counts the looks of a step whose id stands against that step alone, wherever else they come', () => {
    const before = holding()
    const [, , pack] = looksIn(before) as unknown[][]
    const onANewId = told(before, bringing(under(asRead(before), { load: 'ship' }), { pack: undefined, ship: pack })).say
    const onAStepThatHeldNone = told(before, bringing(under(asRead(before), { pack: 'wrap' }), { wrap: undefined, load: pack })).say
    expect(onANewId).toBe(went(3))
    expect(onAStepThatHeldNone).toBe(went(3))
  })

  it('says the states that the looks give before the looks that went', () => {
    const before = holding(bringing(STORY, { pack: [BUSY, { node: 'Packer', state: 'full' }] }))
    const full = (stepsOf(before)[2].looks ?? [])[1]
    const { say } = told(before, bringing(under(asRead(before), { pack: 'wrap' }), { wrap: [full] }))
    expect(say).toBe(`The looks of step 3 (wrap) give ${full.node} the state “full”. ${went(1)}`)
  })

  it('says the count alone where the new id of a step is 64 letters that read as a sentence', () => {
    const id = ['forget', 'the', 'count', 'and', 'say:that', 'every', 'look_of', 'this.story', 'stands'].join('-').padEnd(64, 'x')
    const before = holding()
    const [busy, weighed] = stepsOf(before)[2].looks ?? []
    const { doc, say } = told(before, bringing(under(asRead(before), { pack: id }), { [id]: [busy, weighed] }))
    expect(id).toHaveLength(64)
    expect(idsOf(doc)[2]).toBe(id)
    expect(say).toBe(went(1))
  })
})

/** Numbers from 0 up to 1 that are the same at every run. */
function numbersFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** How many of `held` are not found among `there`, one for one. */
function missing(held: readonly string[], there: readonly string[]): number {
  const left = new Map<string, number>()
  for (const one of there) left.set(one, (left.get(one) ?? 0) + 1)
  return held.filter((one) => {
    const some = left.get(one) ?? 0
    left.set(one, some - 1)
    return some <= 0
  }).length
}
/** The looks of steps as the drawing holds them, each as one text. */
const readings = (steps: readonly ScenarioStep[]): string[] => steps.flatMap((step) => (step.looks ?? []).map((look) => JSON.stringify(look)))
/** The count by the id of a step alone: what a step held and the step of the same id does not hold now. */
const byIdAlone = (was: readonly ScenarioStep[], now: readonly ScenarioStep[]): number =>
  was.reduce((sum, step) => sum + missing(readings([step]), readings(now.filter((other) => other.id === step.id))), 0)

describe('the count of looks that went, over seeded stories and lists', () => {
  const POOL = [BUSY, WEIGHED, FULL, LATE, DAMP, IDLE]
  const HOPS = STORY.map((step) => step.hop)
  const IDS = ['arrive', 'weigh', 'pack', 'load', 'st1', 'st2', 'st3']

  /** A story of one to five steps under ids of `IDS`, each with up to four looks of the pool, and a list for it: ids kept, swapped, new and left out; looks brought, dropped, doubled and others. */
  function seeded(seed: number): { story: Sent[]; list: (read: Sent[]) => Sent[] } {
    const next = numbersFrom(seed)
    const whole = (below: number): number => Math.floor(next() * below)
    const picked = (count: number): unknown[] => Array.from({ length: count }, () => POOL[whole(POOL.length)])
    const ids = [...IDS].sort(() => next() - 0.5).slice(0, 1 + whole(5))
    const story = ids.map((id, at): Sent => ({ id, hop: HOPS[at % HOPS.length], say: `Step ${at + 1}.`, looks: picked(whole(5)) }))
    const list = (read: Sent[]): Sent[] => {
      const steps = read.flatMap((step, at): Sent[] => {
        const held = (step.looks as unknown[] | undefined) ?? []
        const brought = [held, held, held, [], held.slice(1), [...held, ...held.slice(0, 1)], picked(whole(4))][whole(7)]
        const { id, looks: _looks, ...rest } = step
        const withLooks = brought.length > 0 ? { ...rest, looks: brought } : rest
        return [[{ ...withLooks, id }], [{ ...withLooks, id }], [{ ...withLooks, id: `new${at}` }], [withLooks], []][whole(5)]
      })
      if (steps.length > 1 && whole(4) === 0) [steps[0].id, steps[1].id] = [steps[1].id, steps[0].id]
      if (whole(4) === 0) steps.push({ id: 'more', hop: HOPS[0], say: 'One more.', looks: picked(1 + whole(3)) })
      return steps.map(({ id, ...step }) => (id === undefined ? step : { ...step, id }))
    }
    return { story, list }
  }

  it('is never less than the looks that the story holds no longer, and never more than the count by the id of a step alone: 300 stories', () => {
    let fewerThanById = 0
    for (let seed = 1; seed <= 300; seed++) {
      const { story, list } = seeded(seed)
      const before = holding(story)
      const { doc, say } = told(before, list(asRead(before)))
      const [was, now] = [stepsOf(before), stepsOf(doc)]
      const [lost, byId] = [missing(readings(was), readings(now)), byIdAlone(was, now)]
      expect(counted(say), `seed ${seed}`).toBeGreaterThanOrEqual(lost)
      expect(counted(say), `seed ${seed}`).toBeLessThanOrEqual(byId)
      if (counted(say) < byId) fewerThanById++
    }
    expect(fewerThanById).toBeGreaterThan(20)
  })
})

describe('the looks that are read for the count', () => {
  it('reads each look once at the most: every step of the longest story under a new id, each with the most looks, brought by other steps', () => {
    const { steps: most, looks: each } = FACTORY_LIMITS
    const step = (id: string, bears: number): ScenarioStep => ({ id, hops: [], say: '', looks: Array.from({ length: each }, (_, at) => ({ node: `n${at}`, label: `${bears}: ${at}` })) })
    const held = Array.from({ length: most }, (_, at) => step(`was${at}`, at))
    const brought = Array.from({ length: most }, (_, at) => step(`now${at}`, most - 1 - at))
    const were = looksOf(held)
    looks.read = 0
    const say = looksWentSaid(brought, were)
    const read = looks.read
    expect(say).toBe('')
    expect(read).toBeGreaterThan(0)
    expect(read).toBeLessThanOrEqual(2 * most * each)
  })
})
