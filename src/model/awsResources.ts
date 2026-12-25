import { AWS_PART_ROWS } from './awsRowsRead'

/**
 * AWS's resource icons as concepts: the signs AWS draws for the parts of its services (a bucket of Amazon Simple
 * Storage Service, a function of AWS Lambda), one row a part that has an icon in its package of 31 July 2026, in
 * the order of AWS's categories: the list "parts" of builtin/aws/service-rows.json, where a new part is a row.
 * `AWS_RESOURCE_CONCEPTS` in defaults.ts is made from it; scripts/aws-icons.table.json
 * names the same ids: with AWS's file under `resources` where the app holds the sign, and under `carries` with the
 * service whose icon the part wears where it does not yet (a gateway of AWS Direct Connect, S3 Express One Zone).
 *
 * A row is [id, service, part, category]:
 * - service: the service AWS files the icon under, as its file says it ("Amazon Simple Storage Service"); ''
 *   where AWS names the icon with no service ("Amazon Aurora Instance").
 * - part: AWS's name of the thing, its file's words with spaces for the hyphens ("Bucket", "Lambda Function"):
 *   what stands under a new shape and what people type. The concept's name is "service: part".
 * - category: where AWS shelves it, one of `AWS_CATEGORY_TABLE`.
 *
 * The words are AWS's own; the app says each in its own wording, "AWS" for the vendor's word, as it says a
 * service (`awsWording` of aws.ts, where a concept is made). An id is the file's own words and is never changed.
 */
export type AwsResourceRow = readonly [id: string, service: string, part: string, category: string]

/** AWS's whole name of a resource icon: "service: part", or the part alone where AWS names no service. */
export function awsResourceName([, service, part]: AwsResourceRow): string {
  return service === '' ? part : `${service}: ${part}`
}

/** The parts of services, a row each: the rows of the table of builtin/aws, as the app read it when it loaded (./awsRowsRead.ts). */
export const AWS_RESOURCE_ROWS: readonly AwsResourceRow[] = AWS_PART_ROWS
