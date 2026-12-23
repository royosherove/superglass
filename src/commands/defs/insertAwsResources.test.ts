import { afterEach, describe, expect, it } from 'vitest'
import { AWS_RESOURCE_CONCEPTS } from '../../model/defaults'
import { useUI } from '../../store/uiStore'
import { whatRowIs } from '../palette/order'
import { insertCommands } from './insert'

describe("AWS's resource icons in the list of commands", () => {
  afterEach(() => useUI.getState().setTool('select'))

  it('each is a row named as the catalogue names it, found by its part alone, and arms its shape', () => {
    const commands = new Map(insertCommands().map((command) => [command.id, command]))
    for (const concept of AWS_RESOURCE_CONCEPTS) expect(commands.get(`insert.concept.${concept.id}`)?.title, concept.id).toBe(concept.name)

    const bucket = commands.get('insert.concept.aws-res-simple-storage-service-bucket')!
    expect(bucket).toMatchObject({ title: 'AWS Simple Storage Service: Bucket', group: 'Insert' })
    expect(bucket.meta?.names).toContain('Bucket')
    expect(bucket.meta?.hint).toBe('Part of AWS S3')
    expect(bucket.keywords).toContain('AWS S3')
    // What AWS itself calls it is a word of the search and, typed whole, as good as the title typed whole.
    expect(bucket.keywords).toContain('Amazon Simple Storage Service: Bucket')
    expect(bucket.meta?.names).toContain('Amazon Simple Storage Service: Bucket')
    bucket.run()
    expect(useUI.getState().placing).toMatchObject({ concept: 'aws-res-simple-storage-service-bucket' })
    expect(bucket.checked?.()).toBe(true)
  })

  it('each is told from a service by its id, so that the list puts it behind every row it had before', () => {
    for (const concept of AWS_RESOURCE_CONCEPTS) expect(whatRowIs(`insert.concept.${concept.id}`), concept.id).toEqual({ kind: 'aws', concept: concept.id, resource: true })
    expect(whatRowIs('insert.concept.aws-lambda')).toEqual({ kind: 'aws', concept: 'aws-lambda' })
  })

  it('a part that wears the icon of its service is a row like every part: named by service and part, and arms its own shape', () => {
    const commands = new Map(insertCommands().map((command) => [command.id, command]))
    for (const [id, title, part, hint] of [
      ['aws-res-direct-connect-gateway', 'AWS Direct Connect: Gateway', 'Gateway', 'Part of AWS Direct Connect'],
      ['aws-res-simple-storage-service-s3-express-one-zone', 'AWS Simple Storage Service: S3 Express One Zone', 'S3 Express One Zone', 'Part of AWS S3'],
    ]) {
      const row = commands.get(`insert.concept.${id}`)!
      expect(row, id).toMatchObject({ title, group: 'Insert' })
      expect(row.meta?.names, id).toContain(part)
      expect(row.meta?.hint, id).toBe(hint)
      expect(whatRowIs(row.id), id).toEqual({ kind: 'aws', concept: id, resource: true })
      row.run()
      expect(useUI.getState().placing, id).toMatchObject({ concept: id })
    }
  })
})
