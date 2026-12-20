import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../../testing/imports'

/*
 * Whether a key belongs to an input method is asked of `isImeKey` (chord.ts) alone: a browser may mark such a
 * key in more than one way, and the function knows them all. Held by the sources: a file that reads
 * `isComposing` off the event itself answers the question a second time, with one of the ways only.
 */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))

/** The files that read `isComposing` themselves, each with why it may. */
const READS_THE_EVENT_ITSELF: Readonly<Record<string, string>> = {
  'src/ui/kit/chord.ts': 'the rule',
  'src/ui/noteDoc/asLooks/NoteLooksSurface.tsx': 'an event of typed text, which carries no key code',
  'src/export/ExportDialog.tsx': 'two handlers of the dialog, which turn to the function with its next change',
}

const readsIt = (file: string): boolean => readFileSync(resolve(ROOT, file), 'utf8').includes('isComposing')

describe('whether a key belongs to an input method', () => {
  it('is asked of the function of the kit: no other source file reads isComposing off the event', () => {
    expect(sourcesOf('src').filter((file) => !(file in READS_THE_EVENT_ITSELF) && readsIt(file))).toEqual([])
  })

  it('each file that may read it itself still does', () => {
    expect(Object.keys(READS_THE_EVENT_ITSELF).filter((file) => !readsIt(file))).toEqual([])
  })
})
