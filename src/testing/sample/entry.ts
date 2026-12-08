import { NEXT } from './next'
import type { Kind } from './typesOnly'

/**
 * The files that `imports.test.ts` tries the reader on, and `src/layering.test.ts` a row: this one loads `next.ts`
 * and takes a type of `typesOnly.ts`; `next.ts` loads a stylesheet and passes on a component and the index of a folder.
 */
export const SAMPLE: Kind = NEXT
