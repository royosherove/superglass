import { newId } from '../../model/ids'
import type { ArchDocument } from '../../model/types'
import kept from './appsToWarehouse.json'

/**
 * The example "From business apps to a warehouse": the pack Business apps at work, on one sheet. It is a kept drawing, made from the operations
 * of appsToWarehouseOps.ts and never by hand. Every load is a fresh copy with an id of its own, as every example.
 */
export const appsToWarehouse = (): ArchDocument => ({ ...structuredClone(kept as ArchDocument), id: newId('d') })

/** The name of the example, on its card and on its drawing: the one the kept drawing has. */
export const APPS_TO_WAREHOUSE_CARD_NAME: string = kept.name
