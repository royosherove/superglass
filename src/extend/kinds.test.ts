import { afterEach, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from './builtInKinds'
import { iconsKind } from './icons/kind'
import { kindOf, kinds, noSuchKind, onKindsChanged, registerKind, workAtHand, workOf } from './kinds'
import type { KindWork } from './kinds'
import { noteRow, noteWork, registerNoteKind } from './testKind'
import type { NoteContent } from './testKind'

/** The registry of kinds: rows at once, the work late. */

const backs: (() => void)[] = []
afterEach(() => {
  while (backs.length > 0) backs.pop()!()
})

describe('the registry of kinds', () => {
  it('lists a kind from the moment it is registered and forgets it when it is taken back', () => {
    let told = 0
    backs.push(onKindsChanged(() => (told += 1)))
    expect(kindOf('note')).toBeUndefined()
    const back = registerNoteKind()
    expect(kindOf('note')).toBe(noteRow)
    expect(kinds().map((row) => row.id)).toContain('note')
    expect(workAtHand('note')).toBe(noteWork)
    back()
    expect(kindOf('note')).toBeUndefined()
    expect(workAtHand('note')).toBe(null)
    expect(told).toBe(2)
    // Taking back twice, or after another registration under the id, harms nothing.
    backs.push(registerNoteKind())
    back()
    expect(kindOf('note')).toBe(noteRow)
  })

  it('loads the work late, once, with its first use', async () => {
    let loads = 0
    backs.push(registerKind<NoteContent>(noteRow, async () => ((loads += 1), noteWork)))
    expect(loads).toBe(0)
    expect(workAtHand('note')).toBe(null)
    const [a, b] = await Promise.all([workOf('note'), workOf('note')])
    expect(a).toBe(noteWork)
    expect(b).toBe(noteWork)
    expect(loads).toBe(1)
    expect(workAtHand('note')).toBe(noteWork)
    await workOf('note')
    expect(loads).toBe(1)
  })

  it('tries a load that failed again, and refuses a kind that is not there in a sentence', async () => {
    let loads = 0
    const load = async (): Promise<KindWork<NoteContent>> => {
      loads += 1
      if (loads === 1) throw new Error('the chunk did not arrive')
      return noteWork
    }
    backs.push(registerKind(noteRow, load))
    await expect(workOf('note')).rejects.toThrow('the chunk did not arrive')
    expect(workAtHand('note')).toBe(null)
    expect(await workOf('note')).toBe(noteWork)
    await expect(workOf('widget')).rejects.toThrow('There is no kind "widget". Kinds: note.')
  })
})

describe('a kind that is not there', () => {
  it('is refused in one sentence, of this process\'s kinds or of a list that is given, with what was asked on one short line', () => {
    expect(noSuchKind('plugin')).toBe('There is no kind "plugin". Kinds: none.')
    expect(noSuchKind('plugin', ['view', 'icons'])).toBe('There is no kind "plugin". Kinds: view, icons.')
    expect(noSuchKind('p\n'.repeat(60))).toBe(`There is no kind "${'p?'.repeat(20)}". Kinds: none.`)
  })
})

describe('the kinds this build reads', () => {
  it('registers "view", "icons" and "rule" and no other: the app offers no kind it cannot read', () => {
    registerBuiltInKinds()
    registerBuiltInKinds()
    backs.push(() => {
      // Left registered for the files that follow in this worker: nothing to take back.
    })
    expect(kinds().map((row) => row.id)).toEqual(['view', 'icons', 'rule'])
    const view = kindOf('view')!
    expect(view).toMatchObject({ id: 'view', name: 'View', plural: 'Views', contract: 1, ask: 'make me a view that ...', keeps: 10 })
    expect(view.builtIn()).toEqual([
      { id: 'build', name: 'Build' },
      { id: 'story', name: 'Story' },
      { id: 'simulate', name: 'Simulate' },
      { id: 'observe', name: 'Observe' },
      { id: 'bottleneck', name: 'Bottleneck' },
      { id: 'movie', name: 'Movie' },
      { id: 'phases', name: 'Phases' },
    ])
    // No built-in member's id begins with "x-": that prefix is an extension's.
    expect(view.builtIn().some((member) => member.id.startsWith('x-'))).toBe(false)
    expect(iconsKind).toMatchObject({ id: 'icons', name: 'Icon set', plural: 'Icon sets', keeps: 3, ask: 'make me a set of icons like ...' })
  })
})
