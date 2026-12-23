import { describe, expect, it } from 'vitest'
import { AWS_RESOURCE_ROWS } from '../model/awsResources'
import { AWS_RESOURCE_CONCEPTS } from '../model/defaults'
import { ALSO_CALLED, awsResourceDrawn, awsResourcesNamed } from './awsResourceIcons'
import type { AlsoCalled } from './awsResourceIcons'

/**
 * The other names of a part of a service ("policy" for IAM's Permissions): a search finds an icon by them as by
 * its own words, after every icon that its own words find, so that an answer without them is the beginning of the
 * answer with them. Every text of a row is a cell of AWS's table or a word made up here.
 */

const HEAD = 'aws-res-'
const IAM = 'identity-access-management-'
const found = (search: string, alsoCalled?: AlsoCalled): string[] => awsResourcesNamed(search, alsoCalled).map((icon) => icon.id.slice(HEAD.length))
const NO_OTHER_NAMES: AlsoCalled = []

/** What every icon is asked by in the rows that hold an answer still: its id, its name, and each word of its part alone. */
const ASKED_OF_EVERY_ICON = [...new Set(AWS_RESOURCE_ROWS.flatMap(([id, , part]) => [id, AWS_RESOURCE_CONCEPTS.find((icon) => icon.id === id)?.name ?? id, ...part.split(' ')]))]

/** The searches, of those asked of every icon, whose answer without other names is not the beginning of their answer with `alsoCalled`. */
function movedBy(alsoCalled?: AlsoCalled): string[] {
  return ASKED_OF_EVERY_ICON.filter((search) => {
    const before = found(search, NO_OTHER_NAMES)
    return JSON.stringify(found(search, alsoCalled).slice(0, before.length)) !== JSON.stringify(before)
  })
}

describe('a search finds a resource icon by what people also call its part', () => {
  it.each(['iam policy', 'iam policies', 'an iam policy', 'aws iam policy'])('"%s" finds IAM\'s Permissions first', (search) => {
    expect(found(search, NO_OTHER_NAMES)).toEqual([])
    expect(found(search)).toEqual([`${IAM}permissions`])
  })

  it.each(['sts token', 'sts tokens', 'aws sts token'])('"%s" finds the Temporary Security Credential first', (search) => {
    expect(found(search, NO_OTHER_NAMES)).toEqual([])
    expect(found(search)).toEqual([`${IAM}temporary-security-credential`])
  })

  it('puts an icon that only another name finds after every icon that its own words find', () => {
    expect(found('policy')).toEqual(['iot-policy', `${IAM}permissions`])
    expect(found('token')).toEqual([`${IAM}mfa-token`, `${IAM}temporary-security-credential`])
    expect(found('sts')).toEqual([`${IAM}aws-sts`, `${IAM}aws-sts-alternate`, `${IAM}temporary-security-credential`])
    // Every word of a search must name the icon: another service's word beside the other name finds no icon of IAM.
    expect(found('iot policy')).toEqual(['iot-policy'])
    expect(found('s3 token')).toEqual([])
  })

  it('the words that the two icons gained: "policy"; "token" and "sts"', () => {
    expect(ALSO_CALLED).toEqual([
      [`${HEAD}${IAM}permissions`, 'policy'],
      [`${HEAD}${IAM}temporary-security-credential`, 'token', 'sts token'],
    ])
    const gained = (word: string): string[] => found(word).filter((id) => !found(word, NO_OTHER_NAMES).includes(id))
    expect(gained('policy')).toEqual([`${IAM}permissions`])
    expect(gained('token')).toEqual([`${IAM}temporary-security-credential`])
    expect(gained('sts')).toEqual([`${IAM}temporary-security-credential`])
  })
})

describe('an answer without the other names is the beginning of the answer with them', () => {
  it('for each of the 419 icons, asked by its id, by its name and by each word of its part alone', () => {
    expect(AWS_RESOURCE_ROWS).toHaveLength(419)
    expect(ASKED_OF_EVERY_ICON.length).toBeGreaterThan(2 * 419)
    expect(movedBy()).toEqual([])
  })

  it('whichever icon a table names: one at the head of AWS\'s table, called by a word of later icons or by one that begins as theirs, stands after them all', () => {
    const [[first]] = AWS_RESOURCE_ROWS
    const last = first.slice(HEAD.length)
    const madeUp: AlsoCalled = [[first, 'bucketful', 'queue']]
    expect(found('bucketful', madeUp)).toEqual([last])
    for (const search of ['buck', 'queue']) {
      expect(found(search, NO_OTHER_NAMES).length, search).toBeGreaterThan(1)
      expect(found(search, madeUp), search).toEqual([...found(search, NO_OTHER_NAMES), last])
    }
    expect(movedBy(madeUp)).toEqual([])
  })

  it('a table handed to one search is read once by that search, and the next search is answered by the standing table again', () => {
    let read = 0
    const rows: Array<readonly [string, ...string[]]> = [[`${HEAD}dynamodb-table`, 'ledger']]
    const counted: AlsoCalled = {
      *[Symbol.iterator]() {
        read += 1
        yield* rows
      },
    }
    expect(found('ledger', counted)).toEqual(['dynamodb-table'])
    expect(read).toBe(1)
    expect(found('ledger')).toEqual([])
  })
})

describe('the table of other names', () => {
  const ownWords = (id: string): string[] => {
    const [, service, part] = AWS_RESOURCE_ROWS.find((row) => row[0] === id) ?? []
    return `${id} ${service} ${part}`.toLowerCase().split(/[^a-z0-9]+/)
  }
  /** What is wrong with a table: an id that is no row of AWS's, a name that is not lower-case words, a name that the icon's own words say already. */
  const faults = (table: AlsoCalled): string[] =>
    [...table].flatMap(([id, ...names]) => [
      ...(AWS_RESOURCE_ROWS.some((row) => row[0] === id) ? [] : [`${id} is no resource icon`]),
      ...names.filter((name) => !/^[a-z0-9]+( [a-z0-9]+)*$/.test(name)).map((name) => `"${name}" is not lower-case words`),
      ...names.filter((name) => name.split(' ').every((word) => ownWords(id).includes(word))).map((name) => `"${name}" is said by ${id} already`),
    ])

  it('names icons of AWS\'s table, each by lower-case words that its own words do not say', () => {
    expect(faults(ALSO_CALLED)).toEqual([])
    expect(ALSO_CALLED.length).toBe(2)
  })

  it('a made-up id, a capital letter and a name that the icon says already are each a fault', () => {
    expect(faults([['aws-res-made-up-part', 'ledger']])).toEqual(['aws-res-made-up-part is no resource icon'])
    expect(faults([[`${HEAD}dynamodb-table`, 'Ledger', 'big-table']])).toEqual(['"Ledger" is not lower-case words', '"big-table" is not lower-case words'])
    expect(faults([[`${HEAD}dynamodb-table`, 'table', 'dynamodb table', 'ledger table']])).toEqual([`"table" is said by ${HEAD}dynamodb-table already`, `"dynamodb table" is said by ${HEAD}dynamodb-table already`])
  })

  it('an id that is no icon\'s is passed over by the search', () => {
    expect(found('ledger', [['aws-res-made-up-part', 'ledger']])).toEqual([])
  })
})

describe('what a refusal names is asked of an icon\'s own words alone where no other names are handed', () => {
  it.each([
    ['iam policy', ['iam']],
    ['iam token', ['iam']],
    ['sts token', ['sts']],
    ['sts token', []],
  ])('"%s" read with the service %j names no icon', (written, service) => {
    expect(awsResourceDrawn(written, [service])).toBeUndefined()
  })

  it('an icon that the other names find still answers for its own part, and a part that AWS names so for the icon that AWS drew of it', () => {
    expect(awsResourceDrawn('iam permissions', [['iam']])?.id).toBe(`${HEAD}${IAM}permissions`)
    expect(awsResourceDrawn('policy', [[]])?.id).toBe(`${HEAD}iot-policy`)
  })
})
