import { newId } from '../../model/ids'
import type { ArchDocument } from '../../model/types'
import kept from './recordingsToTables.json'

/**
 * The example "From recordings to tables": the pack Data platforms at work, on one sheet. It is a kept drawing:
 * a diagram file beside this one, written by a running copy of the app from the operations of
 * recordingsToTablesOps.ts and never by hand. So the page that shows the examples loads the drawing and
 * nothing of the operations. Every load is a fresh copy with an id of its own, as every example.
 */
export const recordingsToTables = (): ArchDocument => ({ ...structuredClone(kept as ArchDocument), id: newId('d') })

/** The name of the example, on its card and on its drawing: the one the kept drawing has. */
export const RECORDINGS_TO_TABLES_CARD_NAME: string = kept.name
