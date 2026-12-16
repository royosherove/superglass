import { createDocument } from '../../src/model/defaults'
import { Exporter } from '../render'

/** How long the first export of a test file may take: in a busy test run it has been longer than the 30 s of a test. */
export const EXPORT_READY_MS = 120_000

/**
 * One small export, for a `beforeAll`. The first export of a process loads the pictures of the shapes, the code
 * that draws and its fonts; every later one finds them loaded. A test file whose first export stands in a test
 * asks this first, so that the load is over before the clock of a test runs.
 */
export async function exportReady(): Promise<void> {
  await new Exporter({ appUrl: () => null }).export(createDocument('Ready'), 'svg')
}
