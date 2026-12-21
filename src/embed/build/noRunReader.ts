/**
 * Stands in the viewer for the reader of a run (src/factory/engine/reader.ts). The app reads the record of a
 * run with it: what each piece of work met, where it waited, what a station did. A still drawing has no run:
 * none is worked out, kept or handed in while the stage holds still. The one door says so where it is called.
 */
import type * as App from '../../factory/engine/reader'
import { stillCannot } from './stillCannot.ts'

export const readRun: typeof App.readRun = stillCannot('read a run')
