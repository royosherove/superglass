import { describe, expect, it } from 'vitest'
import { AWS_RESOURCE_ROWS } from '../model/awsResources'
import { ALSO_CALLED, awsResourceDrawn } from './awsResourceIcons'
import type { AlsoCalled } from './awsResourceIcons'

/**
 * The icon that AWS drew for a part that is written as people call it ("IAM policy" for IAM's Permissions): named
 * only where the other names are handed, and only where no reading finds a part of AWS's own. Every text of a row
 * is a cell of AWS's table or a word made up here.
 */

const HEAD = 'aws-res-'
const IAM = 'identity-access-management-'
const TABLE = `${HEAD}dynamodb-table`
const drawn = (written: string, services: string[][], alsoCalled?: AlsoCalled): string | undefined => awsResourceDrawn(written, services, alsoCalled)?.id.slice(HEAD.length)
const wordsOfCell = (cell: string): string[] => cell.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

describe('a part written by another name, asked with the standing table', () => {
  it.each([
    ['iam policy', ['iam'], 'permissions'],
    ['iam policies', ['iam'], 'permissions'],
    ['identity and access management policy', ['identity', 'and', 'access', 'management'], 'permissions'],
    ['iam token', ['iam'], 'temporary-security-credential'],
    ['iam tokens', ['iam'], 'temporary-security-credential'],
    ['iam sts token', ['iam'], 'temporary-security-credential'],
    ['sts token', [], 'temporary-security-credential'],
    ['token', [], 'temporary-security-credential'],
  ])('"%s" read with the service %j names IAM\'s %s, and no icon without the table', (written, service, part) => {
    expect(drawn(written, [service], ALSO_CALLED)).toBe(`${IAM}${part}`)
    expect(drawn(written, [service])).toBeUndefined()
  })

  it.each([
    ['iam policy document', ['iam']],
    ['iam role policy', ['iam']],
    ['s3 policy', ['s3']],
    ['s3 token', ['s3']],
    ['iam constructor', ['iam']],
    ['iam __proto__', ['iam']],
    ['iam policieses', ['iam']],
  ])('"%s" read with the service %j names no icon: a word is left over, half a name is written, or the part is of another service', (written, service) => {
    expect(drawn(written, [service], ALSO_CALLED)).toBeUndefined()
  })

  it('an own part stands before another name, also where a later reading finds it', () => {
    expect(drawn('policy', [['iam'], []], ALSO_CALLED)).toBe('iot-policy')
    expect(drawn('iam mfa token', [['iam']], ALSO_CALLED)).toBe(`${IAM}mfa-token`)
    expect(drawn('iam permissions', [['iam']], ALSO_CALLED)).toBe(`${IAM}permissions`)
    // Half of the name "sts token" is a part of AWS's own.
    expect(drawn('iam sts', [['iam']], ALSO_CALLED)).toBe(`${IAM}aws-sts`)
  })

  it('every icon that its own part names without the table is named the same with it', () => {
    const askings = AWS_RESOURCE_ROWS.flatMap(([, service, part]): Array<[string, string[][]]> => [
      [part, [[]]],
      [`${service} ${part}`, [wordsOfCell(service)]],
    ])
    const own = askings.map(([written, services]) => drawn(written, services))
    const moved = askings.filter(([written, services], at) => own[at] !== undefined && drawn(written, services, ALSO_CALLED) !== own[at])
    expect(moved).toEqual([])
    expect(own.filter((id) => id !== undefined).length).toBeGreaterThan(AWS_RESOURCE_ROWS.length)
  })
})

describe('a part written by another name, asked with a made-up table', () => {
  const ledger: AlsoCalled = [[TABLE, 'ledger']]
  const ledgerBook: AlsoCalled = [[TABLE, 'ledger book']]

  it('the service with the word names the icon, its plural too, and so does the word alone where no service is read', () => {
    expect(drawn('dynamodb ledger', [['dynamodb']], ledger)).toBe('dynamodb-table')
    expect(drawn('dynamodb ledgers', [['dynamodb']], ledger)).toBe('dynamodb-table')
    expect(drawn('ledger', [[]], ledger)).toBe('dynamodb-table')
  })

  it('a word left over names none, and the word behind another service names none', () => {
    expect(drawn('dynamodb ledger entry', [['dynamodb']], ledger)).toBeUndefined()
    expect(drawn('lambda ledger', [['lambda']], ledger)).toBeUndefined()
  })

  it('a name of two words is asked whole: half of it names none', () => {
    expect(drawn('dynamodb ledger book', [['dynamodb']], ledgerBook)).toBe('dynamodb-table')
    expect(drawn('dynamodb ledger', [['dynamodb']], ledgerBook)).toBeUndefined()
    expect(drawn('dynamodb book', [['dynamodb']], ledgerBook)).toBeUndefined()
  })

  it('an own part stands before an icon that is called by the same word', () => {
    expect(drawn('dynamodb table', [['dynamodb']], [[`${HEAD}dynamodb-stream`, 'table']])).toBe('dynamodb-table')
  })

  it('where one reading finds several, the first of AWS\'s table is named, also where its own words find the later one', () => {
    expect(drawn('dynamodb ledger', [['dynamodb']], [[TABLE, 'ledger'], [`${HEAD}dynamodb-stream`, 'ledger']])).toBe('dynamodb-stream')
    // "tab" begins a word of the table's own, so the search ranks the table before the attribute.
    expect(drawn('dynamodb tab', [['dynamodb']], [[TABLE, 'tab'], [`${HEAD}dynamodb-attribute`, 'tab']])).toBe('dynamodb-attribute')
  })

  it('an id that is no icon\'s is passed over', () => {
    expect(drawn('dynamodb ledger', [['dynamodb']], [['aws-res-made-up-part', 'ledger']])).toBeUndefined()
  })
})

describe('the work of one asking', () => {
  /** A table that counts how often it is read: each reading lays the words of the icons and walks them once. */
  const counted = (): { table: AlsoCalled; read: () => number } => {
    let read = 0
    const rows: Array<readonly [string, ...string[]]> = [[TABLE, 'ledger']]
    return {
      table: {
        *[Symbol.iterator]() {
          read += 1
          yield* rows
        },
      },
      read: () => read,
    }
  }

  it('a table handed is read once by an asking of many readings, and the next asking without it names no icon by it', () => {
    const { table, read } = counted()
    const readings = [...AWS_RESOURCE_ROWS.slice(0, 40).map(([, service]) => wordsOfCell(service)), ['dynamodb']]
    expect(drawn('dynamodb ledger', readings, table)).toBe('dynamodb-table')
    expect(read()).toBe(1)
    expect(drawn('dynamodb ledger', readings)).toBeUndefined()
    expect(read()).toBe(1)
  })

  it('a text longer than a search reads asks nothing', () => {
    const { table, read } = counted()
    expect(drawn(`dynamodb ledger ${'x'.repeat(200)}`, [['dynamodb']], table)).toBeUndefined()
    expect(read()).toBe(0)
  })
})
