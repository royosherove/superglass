// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { shapesPastFirstSets } from '../../model/arrivals'
import { paletteRows } from '../palette/model'
import type { PaletteItem } from '../palette/model'
import { allCommands } from '../registry'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
  resetApp()
})

const isResource = (id: string) => id.startsWith('insert.concept.aws-res-')
const idsOf = (rows: ReturnType<typeof paletteRows>) => rows.filter((row): row is PaletteItem => row.type === 'command').map((row) => row.command.id)
/** A shape that came to a growing pack after the resource icons: it is listed low, over or under them. */
const cameAfterThem = (id: string) => shapesPastFirstSets().has(id.replace('insert.concept.', ''))
/** The rows that only have the letters of what was typed: they stand under an icon that has the word whole. */
const byLetters = (rows: ReturnType<typeof paletteRows>) => rows.filter((row): row is PaletteItem => row.type === 'command' && row.letters === true).map((row) => row.command.id)
/** The ids of the commands the list has for a typing, best first. */
const found = (typed: string) => idsOf(paletteRows(allCommands(), typed))
/** The same list as it was before the resource icons came. */
const foundBefore = (typed: string) => idsOf(paletteRows(allCommands().filter((command) => !isResource(command.id)), typed))

describe("AWS's resource icons in the list after \"/\"", () => {
  it('lead where nothing else is named so, and are found by the short word of their service too', () => {
    expect(found('glue crawler')[0]).toBe('insert.concept.aws-res-glue-crawler')
    expect(found('craw')).toContain('insert.concept.aws-res-glue-crawler')
    expect(found('s3 bucket')).toContain('insert.concept.aws-res-simple-storage-service-bucket')
  })

  it('are still found by what AWS itself calls them, where the app says “AWS” for the vendor’s word', () => {
    for (const typed of ['amazon s3 bucket', 'amazon simple storage service bucket', 'aws simple storage service bucket']) {
      expect(found(typed), typed).toContain('insert.concept.aws-res-simple-storage-service-bucket')
    }
  })

  it('stand under every row the list had before they came, but for those that only have the letters, also where their own word is typed whole', () => {
    for (const typed of ['bucket', 'a bucket', 'template', 'classic', 'instance', 'snapshot', 'postgres', 'redis', 's3', 'lambda', 'queue']) {
      const letters = new Set(byLetters(paletteRows(allCommands(), typed).concat(paletteRows(allCommands().filter((command) => !isResource(command.id)), typed))))
      const before = foundBefore(typed).filter((id) => !cameAfterThem(id) && !letters.has(id))
      const now = found(typed).filter((id) => !cameAfterThem(id) && !letters.has(id))
      expect(now.slice(0, before.length), typed).toEqual(before)
      expect(now.slice(before.length).every(isResource), typed).toBe(true)
    }
    expect(found('bucket').some(isResource)).toBe(true)
    expect(found('queue').some(cameAfterThem)).toBe(true)
    expect(cameAfterThem(found('queue')[0])).toBe(false)
  })

  it('are found by the beginning of a word of theirs and no other way: not by letters inside a word, scattered letters or initials', () => {
    // "comPUTe" of AWS Backup, the letters of "backlog" through "AWS Backup: Compliance Reporting", the initials of Glue's crawler.
    for (const typed of ['put back', 'backlog', 'gc']) expect(found(typed).filter(isResource), typed).toEqual([])
  })
})
