/**
 * Stands in the viewer for the examples of the app (src/samples/index.ts). A still drawing shows the diagram
 * of its block and opens no example: the list is empty and no id finds one.
 */
import type { ArchDocument } from '../../model/types'
import type { SampleInfo } from '../../samples'

export const FIRST_RUN_SAMPLE = ''

export const SAMPLES: SampleInfo[] = []

export const loadSample = (): ArchDocument | null => null
