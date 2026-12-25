import { readServiceRows } from '../packs/serviceRows'
import { shippedTable } from '../packs/shipped'
import { AWS_CATEGORY_TABLE } from './awsCategoryTable'

/**
 * AWS's services and the parts of its services as the table of builtin/aws holds them (service-rows.json), read
 * once when the app loads. aws.ts and awsResources.ts say what a row means and answer the two lists under their
 * own names. A table that is not there or holds a fault gives no row and one sentence: the app loads with no
 * shape of AWS, and nothing throws.
 */

/** The folder of builtin/ that holds the table. */
export const AWS_FOLDER = 'aws'

const READ = readServiceRows(shippedTable(AWS_FOLDER), AWS_CATEGORY_TABLE.map(([name]) => name))

/** The services, a row each, in the order of the table. */
export const AWS_SERVICE_ROWS = READ.services

/** The parts of services, a row each, in the order of the table. */
export const AWS_PART_ROWS = READ.parts

/** Why the table gave no row, in one sentence; undefined where it was read. */
export const AWS_TABLE_FAULT: string | undefined = READ.fault
