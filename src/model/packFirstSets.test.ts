import { describe, expect, it } from 'vitest'
import { cameFirstNamed, FIRST_SETS, leadsOnlyNamed, leadsOnlyTypedOut, pastFirstSets, shapesPastFirstSets, standsBackFor } from './arrivals'
import type { FirstSet } from './arrivals'
import { SHIPPED_PACKS } from './defaults'

/** A made pack: its folder and one shape for each letter, in the order of the letters. */
const packOf = (folder: string, letters: string) => ({ id: folder, shapes: [...letters].map((letter) => ({ id: `${folder}-${letter}` })) })
const heldOf = (packs: ReturnType<typeof packOf>[], sets: readonly FirstSet[]): string[] => [...pastFirstSets(packs, sets)].map(([shape, pack]) => `${shape} of ${pack}`)

describe('the shapes past the first set of a pack, for two made packs', () => {
  const ELM: FirstSet = { pack: 'elm', ends: 'elm-c' }
  const OAK: FirstSet = { pack: 'oak', ends: 'oak-a' }

  it('are the shapes after the one that ends the first set and none at or before it, in the pack of that set alone', () => {
    const packs = [packOf('elm', 'abcde'), packOf('oak', 'abcd')]
    expect(heldOf(packs, [ELM])).toEqual(['elm-d of elm', 'elm-e of elm'])
    expect(heldOf(packs, [])).toEqual([])
    expect(heldOf(packs, [OAK, ELM])).toEqual(['oak-b of oak', 'oak-c of oak', 'oak-d of oak', 'elm-d of elm', 'elm-e of elm'])
  })

  it('take in a shape that the pack gains at its end with no word more, and stay the same where the other pack grows', () => {
    expect(heldOf([packOf('elm', 'abcdef'), packOf('oak', 'abcd')], [ELM])).toEqual(['elm-d of elm', 'elm-e of elm', 'elm-f of elm'])
    expect(heldOf([packOf('elm', 'abcde'), packOf('oak', 'abcdefgh')], [ELM])).toEqual(['elm-d of elm', 'elm-e of elm'])
  })

  it('are every shape of a pack that names no first set, a shape that it gains at its head too', () => {
    expect(heldOf([packOf('elm', 'abc'), packOf('oak', 'ab')], [{ pack: 'oak' }])).toEqual(['oak-a of oak', 'oak-b of oak'])
    expect(heldOf([packOf('oak', 'zab')], [{ pack: 'oak' }])).toEqual(['oak-z of oak', 'oak-a of oak', 'oak-b of oak'])
  })

  it('go by the order of the pack and never by the names of the shapes: a shape laid before the end of the first set is of the first set', () => {
    expect(heldOf([packOf('elm', 'zbcay')], [ELM])).toEqual(['elm-a of elm', 'elm-y of elm'])
  })

  it('hold no shape for a folder that is no pack, for a first set that ends at no shape of its pack and for one that ends at the last shape', () => {
    const packs = [packOf('elm', 'abcde'), packOf('oak', 'abcd')]
    const slips: FirstSet[] = [
      { pack: 'ash', ends: 'elm-c' },
      { pack: 'elm', ends: 'oak-b' },
      { pack: 'elm', ends: '' },
      { pack: '', ends: '' },
      { pack: '__proto__', ends: 'constructor' },
      { pack: 'elm', ends: 'elm-e' },
    ]
    expect(slips.map((slip) => heldOf(packs, [slip]))).toEqual(slips.map(() => []))
  })
})

describe('the first sets of the app', () => {
  const past = [...shapesPastFirstSets().keys()]

  it('each name a pack of the app and, where they end at a shape, a shape of that pack', () => {
    expect(FIRST_SETS.length).toBeGreaterThan(0)
    const slips = FIRST_SETS.filter(({ pack, ends }) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.some((shape) => ends === undefined || shape.id === ends) !== true)
    expect(slips).toEqual([])
  })

  it('hold the shapes of the pack Abstract bindings that stand after its first fourteen, in the order of the pack, and none of the fourteen, and then every shape of the pack Business apps', () => {
    const pack = SHIPPED_PACKS.find((taken) => taken.id === 'abstract')?.shapes.map((shape) => shape.id) ?? []
    expect(pack.indexOf('abstract-gate-production-action')).toBe(13)
    expect(past).toEqual([...pack.slice(14), ...(SHIPPED_PACKS.find((taken) => taken.id === 'business-apps')?.shapes.map((shape) => shape.id) ?? [])])
    expect(past.length).toBeGreaterThan(0)
    expect(pack.slice(0, 14).filter(leadsOnlyNamed)).toEqual([])
    expect(past.filter((shape) => !leadsOnlyNamed(shape) || leadsOnlyTypedOut(shape))).toEqual([])
  })

  it('hold no shape of another pack, no service of AWS, no shape of a copied pack and no id that is none', () => {
    const outside = ['database', 'c4-person', 'aws-ec2', 'x-abstract.abstract-intake-test-finding', `${past[0]}-2`, 'abstract', 'abstract-', '', '__proto__', 'constructor']
    expect(outside.filter((shape) => leadsOnlyNamed(shape) || standsBackFor(shape, []))).toEqual([])
  })

  it('stand back whatever is typed, but for the folder of their pack typed as a word', () => {
    expect([['intake'], ['abstrac'], ['bindings'], []].map((typed) => standsBackFor(past[0], typed))).toEqual([true, true, true, true])
    expect([['abstract'], ['abstract', 'bindings'], ['an', 'abstract', 'intake']].map((typed) => standsBackFor(past[0], typed))).toEqual([false, false, false])
    expect(standsBackFor('abstract-station-intake', ['intake'])).toBe(false)
    expect(standsBackFor('gcp-secret-manager', ['abstract'])).toBe(true)
  })

  it('name as the eldest a shape that leads only typed out before a shape of a pack, and of two shapes of a pack the earlier in its order', () => {
    expect(past.length).toBeGreaterThan(1)
    expect(cameFirstNamed([past[1], past[0]])).toBe(past[0])
    expect(cameFirstNamed([past[1], 'gcp-cloud-kms', past[0]])).toBe('gcp-cloud-kms')
    expect(cameFirstNamed(['database', 'abstract-station-intake'])).toBeUndefined()
  })
})
