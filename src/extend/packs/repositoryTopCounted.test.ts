import { describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { AS_FOLDER, AS_LINK, COMMIT, repositoryZip, TOP, zipOfEntries } from '../../solid/model/testing/repositoryZip'
import type { Held } from '../../solid/model/testing/repositoryZip'
import { textBytes, watched } from '../../solid/model/testing/zipFile'
import type { Packed } from '../../solid/model/testing/zipFile'
import { directoryOf } from '../../solid/model/zip'
import { readArchiveTop } from './archive'
import { PACK_FILE } from './manifest'

/** The reading of the top of a repository counts the files of extensions that lie there, by the names of the zip alone. */

const [END, EARLIER_END] = fileEndsRead('extension')
/** What a stranger's file of an extension might hold: the reading asks for no byte of it. */
const VIEW = '{ "format": "made-up", "content": "never read" }'
const MB = 1024 * 1024

async function countOf(zip: Blob): Promise<number> {
  const top = await readArchiveTop(zip)
  if (!top.ok) throw new Error(top.why)
  return top.extensionFiles
}

const counted = async (holds: Held): Promise<number> => countOf(await repositoryZip(holds))

/** A plain file at the top of a zip, as a system that is not Unix lists one. */
const plain = (name: string): Packed => ({ name: `${TOP}/${name}`, bytes: textBytes(VIEW) })

describe('the files of extensions at the top of a repository', () => {
  it('are counted beside a page, under the ending of today and under the earlier one', async () => {
    const top = await readArchiveTop(await repositoryZip({ 'README.md': 'a page', [`tolls${END}`]: VIEW, [`queues${EARLIER_END}`]: VIEW }))
    expect(top).toEqual({ ok: true, commit: COMMIT, own: false, folders: [], extensionFiles: 2 })
    expect(await counted({ [`tolls${EARLIER_END}`]: VIEW })).toBe(await counted({ [`tolls${END}`]: VIEW }))
  })

  it('are counted where the top is a pack or holds packs in its folders', async () => {
    const pack = { [PACK_FILE]: '{}' }
    expect(await readArchiveTop(await repositoryZip({ ...pack, [`tolls${END}`]: VIEW }))).toMatchObject({ own: true, extensionFiles: 1 })
    expect(await readArchiveTop(await repositoryZip({ ferries: pack, [`tolls${END}`]: VIEW }))).toMatchObject({ folders: ['ferries'], extensionFiles: 1 })
  })

  it.each<[string, Held]>([
    ['a link that bears the ending', { [`tolls${END}`]: { link: 'README.md' } }],
    ['a folder that bears the ending', { [`tolls${END}`]: { 'a.txt': 'a note' } }],
    ['a name with a dot in front', { [`.tolls${END}`]: VIEW, [END]: VIEW }],
    ['the ending in other capitals', { [`tolls${END.toUpperCase()}`]: VIEW }],
    ['something after the ending', { [`tolls${END}.bak`]: VIEW, [`tolls${END} `]: VIEW }],
    ['such a file in a folder of the top', { views: { [`tolls${END}`]: VIEW } }],
    ['such a file two folders down', { more: { views: { [`tolls${END}`]: VIEW } } }],
  ])('do not count %s', async (_, beside) => {
    const one = { 'README.md': 'a page', [`queues${END}`]: VIEW }
    expect([await counted(one), await counted({ ...one, ...beside })]).toEqual([1, 1])
  })

  it('count a plain file whatever system listed it, and no entry of another kind', async () => {
    const other = { ...plain(`tolls${END}`), ...AS_FOLDER }
    const link = { ...plain(`gates${END}`), ...AS_LINK }
    expect(await countOf(zipOfEntries([plain(`queues${END}`), other, link]))).toBe(1)
  })

  it('ask for no byte of a file: one that says 6 MB is counted by its name', async () => {
    const zip = await repositoryZip({ [`heavy${END}`]: 6 * MB, [`tolls${END}`]: VIEW })
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    expect(await countOf(file)).toBe(2)
    expect(asked.filter(([at]) => at < directory.at && at > 0)).toEqual([])
  })
})
