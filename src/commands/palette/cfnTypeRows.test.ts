// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { CFN_TYPES_GROUP } from '../../model/cfnFind'
import { registerEveryCommand } from '../defs/everyCommand'
import { layCfnTypeCommands } from '../defs/insertCfn'
import { TYPES_SHOWN, withCfnTypes } from './cfnTypeRows'
import { FIRST_ROWS } from './firstRows'
import { paletteRows } from './model'
import type { PaletteItem, PaletteRow } from './model'
import { enter, offered } from './tableStates'

/*
 * AWS CloudFormation's resource types in the list of commands, on the real registry: every command of the app
 * and of the views, as the table of first rows (./firstRows.ts) reads it.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
  enter('SET')
}, 240_000)

const ids = (rows: PaletteRow[]) => rows.filter((row): row is PaletteItem => row.type === 'command').map((row) => row.command.id)
/** The list as it is made without a type, and with the types that what was typed finds. */
const own = (typed: string) => paletteRows(offered(), typed)
const withTypes = (typed: string) => withCfnTypes(own(typed), typed)
const type = (name: string) => `insert.concept.${name}`
const typesOf = (rows: PaletteRow[]) => ids(rows).filter((id) => id.includes('::'))

describe("CloudFormation's resource types in the list of commands", () => {
  // First of the file: the types are not laid yet.
  it('are in no list before their commands are laid', () => {
    for (const typed of ['lambda function', 'AWS::Lambda::Function']) {
      const rows = own(typed)
      expect(withCfnTypes(rows, typed), typed).toBe(rows)
    }
  })

  describe('once their commands are laid', () => {
    beforeAll(() => layCfnTypeCommands())

    it("leave the list as it is with nothing typed, with one or two letters and with the vendor's word alone", () => {
      for (const typed of ['', ' ', 'l', 'la', 's3', 'aws', 'amazon', 'aws s3']) {
        const rows = own(typed)
        expect(withCfnTypes(rows, typed), typed).toBe(rows)
        expect(typesOf(rows), typed).toEqual([])
      }
    })

    it('are found by the words of their label typed with hyphens', () => {
      expect(typesOf(withTypes('lambda-function'))).toEqual(typesOf(withTypes('lambda function')))
    })

    it('stand behind every row the list has, found by the words of their label', () => {
      const [before, after] = [ids(own('lambda function')), ids(withTypes('lambda function'))]
      expect(before.length).toBeGreaterThan(0)
      expect(after.slice(0, before.length)).toEqual(before)
      expect(after[before.length]).toBe(type('AWS::Lambda::Function'))
      const row = withTypes('lambda function').find((one): one is PaletteItem => one.type === 'command' && one.command.id === type('AWS::Lambda::Function'))
      expect(row).toMatchObject({ groupName: CFN_TYPES_GROUP, showGroup: true, hint: 'AWS::Lambda::Function', enabled: true })
      expect(row?.command.title).toBe('Lambda Function')
      // A word that leads with a row of the list leads with it still.
      for (const typed of ['queue', 'bucket', 'function', 'lambda']) expect(ids(withTypes(typed))[0], typed).toBe(ids(own(typed))[0])
      expect(ids(withTypes('sqs queue'))).toContain(type('AWS::SQS::Queue'))
      expect(ids(withTypes('aws lambda function'))).toContain(type('AWS::Lambda::Function'))
      expect(ids(withTypes('lam fun'))).toContain(type('AWS::Lambda::Function'))
    })

    it("lead where AWS's own name of a type is typed or pasted, whole or begun, in any case of letters", () => {
      for (const typed of ['AWS::Lambda::Function', 'aws::lambda::function', ' AWS::Lambda::Function ']) expect(ids(withTypes(typed))[0], typed).toBe(type('AWS::Lambda::Function'))
      expect(ids(withTypes('Alexa::ASK::Skill'))[0]).toBe(type('Alexa::ASK::Skill'))
      expect(ids(withTypes('AWS::SQS::'))).toEqual([type('AWS::SQS::Queue'), type('AWS::SQS::QueueInlinePolicy'), type('AWS::SQS::QueuePolicy'), ...ids(own('AWS::SQS::'))])
      expect(ids(withTypes('AWS::S3::Bucket')).slice(0, 2)).toEqual([type('AWS::S3::Bucket'), type('AWS::S3::BucketPolicy')])
      // A name the list of types does not hold finds none.
      expect(typesOf(withTypes('AWS::S3::Bukcet'))).toEqual([])
    })

    it('are laid around the whole list: a row of what the drawing holds keeps its place among the commands', () => {
      const list = [...own('guardrail'), { type: 'heading' as const, key: 'heading:here', title: 'On this drawing' }]
      const after = withCfnTypes(list, 'guardrail')
      expect(after.slice(0, list.length)).toEqual(list)
      expect(typesOf(after.slice(list.length) as PaletteRow[])).toContain(type('AWS::Bedrock::Guardrail'))
    })

    it('are eight at the most', () => {
      expect(TYPES_SHOWN).toBe(8)
      expect(typesOf(withTypes('AWS::EC2::'))).toHaveLength(8)
      expect(typesOf(withTypes('policy'))).toHaveLength(8)
    })

    it('leave every typing of the table of first rows with the rows it has, in their order', () => {
      expect(FIRST_ROWS.filter((row) => row.typed.includes('::'))).toEqual([])
      // Only a typing that finds a type could be turned by one: every other typing is handed back the list as it is.
      const finding = FIRST_ROWS.filter((row) => withCfnTypes([], row.typed).length > 0)
      expect(finding.length).toBeGreaterThan(20)
      const turned = finding.filter((row) => {
        enter(row.state)
        const rows = paletteRows(offered(), row.typed, row.usedLast)
        const [before, after] = [ids(rows), ids(withCfnTypes(rows, row.typed))]
        return typesOf(rows).length > 0 || after.slice(0, before.length).join() !== before.join() || before.slice(0, row.first.length).join() !== row.first.join()
      })
      expect(turned.map((row) => `${row.typed} | ${row.state}`)).toEqual([])
    }, 240_000)
  })
})
