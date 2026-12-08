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
})
