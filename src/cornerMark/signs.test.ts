import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { OfficialIndex } from '../art/official/loader'
import { isAccountZone } from '../model/accountId'
import { conceptById } from '../model/defaults'
import { signedConcepts, signOf } from './signs'

/** The row that says which zone wears which picture: each concept of it is a shipped zone, each picture a shipped picture. */

/** The index of the official pictures as it is committed, read from the disk: a pack folder is named by no import line. */
const official = JSON.parse(readFileSync(fileURLToPath(new URL('../../builtin/aws/official/index.json', import.meta.url)), 'utf8')) as OfficialIndex

describe('signOf: the picture a zone wears before its title', () => {
  const zone = (concept?: string) => ({ kind: 'zone' as const, concept })

  it('names the picture of an account for the AWS account zone and says the name of the concept', () => {
    expect(signOf(zone('aws-account'))).toEqual({ artwork: 'aws-res-organizations-account', says: 'AWS account' })
  })

  it('names none for the plain account zone, for a concept that is not shipped and for no concept', () => {
    expect(signOf(zone('cloud-account'))).toBeUndefined()
    expect(signOf(zone('constructor'))).toBeUndefined()
    expect(signOf(zone('toString'))).toBeUndefined()
    expect(signOf(zone())).toBeUndefined()
  })

  it('names none for a shape of that concept that is no zone', () => {
    expect(signOf({ kind: 'box', concept: 'aws-account' })).toBeUndefined()
    expect(signOf({ concept: 'aws-account' })).toBeUndefined()
  })

  it.each(signedConcepts())('%s is a shipped zone, and its picture is one of the shipped pictures of parts', (concept) => {
    expect(conceptById(concept)?.kind).toBe('zone')
    const sign = signOf(zone(concept))
    expect(sign?.says).toBe(conceptById(concept)?.name)
    expect(Object.keys(official.resources.pictures)).toContain(sign?.artwork)
  })

  it('signs an account zone of AWS and no other today', () => {
    expect(signedConcepts()).toEqual(['aws-account'])
    expect(signedConcepts().every((concept) => isAccountZone({ concept }))).toBe(true)
  })
})
