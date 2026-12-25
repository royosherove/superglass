import { describe, expect, it } from 'vitest'
import { AWS_ROWS } from './aws'
import { AWS_RESOURCE_ROWS } from './awsResources'
import { AWS_PART_ROWS, AWS_SERVICE_ROWS, AWS_TABLE_FAULT } from './awsRowsRead'

describe("the table of AWS's rows, as the app reads it", () => {
  it('is read with no fault: 343 services and 419 parts of services, which are the two lists that the model answers', () => {
    expect(AWS_TABLE_FAULT).toBeUndefined()
    expect([AWS_SERVICE_ROWS.length, AWS_PART_ROWS.length]).toEqual([343, 419])
    expect(AWS_ROWS).toBe(AWS_SERVICE_ROWS)
    expect(AWS_RESOURCE_ROWS).toBe(AWS_PART_ROWS)
  })
})
