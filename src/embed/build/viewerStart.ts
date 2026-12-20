import { loadBlocks } from '../loader/blockLoader.ts'
import type { StageLaid } from '../loader/framePage.ts'

/**
 * Where the viewer's file begins in the page of a person: every block of the page gets its frame. The build
 * lays the stage, its hash and the version in front of this text under one name.
 */
declare const __STAGE_LAID__: StageLaid

loadBlocks(document, __STAGE_LAID__)
