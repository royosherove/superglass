import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf } from '../testing/imports'
import { withoutComments } from '../testing/quotedTexts'
import { PACK_STANDS } from './packStands'

const TABLE = 'src/packs/packStands.ts'
/** The two files of the page that say how a pack stands. */
const READERS = ['src/ui/myShapes/copiedShapes.ts', 'src/ui/myShapes/packsListed.ts']

/** The lines of a source that declare a list or a type and hold two or more of the table's words between marks. */
function declaredAgain(file: string): string[] {
  const code = withoutComments(file, readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'))
  const declared = code.match(/^(?:export\s+)?(?:const|let|type)\s[^\n]*/gm) ?? []
  return declared.filter((line) => PACK_STANDS.filter((word) => line.includes(`'${word}'`)).length > 1)
}

describe('how a pack of a workspace stands', () => {
  it('is one of three words, in the order in which a drawing says its sentences', () => {
    expect([...PACK_STANDS]).toEqual(['away', 'read', 'unreadable'])
  })

  it('is listed in this table alone: the two files of the page read it and declare no list or type of the words again', () => {
    for (const file of READERS) {
      expect(importsOf(file).map((line) => fileOf(line.from, file)), file).toContain(TABLE)
      expect(declaredAgain(file), file).toEqual([])
    }
  })

  it('loads nothing, and the file that keeps how the listed packs stand loads nothing that runs', () => {
    expect(importsOf(TABLE)).toEqual([])
    expect(importsOf(READERS[1]).filter((line) => line.runs)).toEqual([])
  })
})
