import { readdir, readFile, rename } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { TECH } from '../src/name.mjs'
import { exportNotOverADiagram } from './server'
import { byMcp, closeThreeDoors, DIAGRAM, freshWorkspace } from './threeDoors'
import type { Answered } from './threeDoors'

/**
 * A workspace opens no diagram that has two files. So the tool that exports refuses a path at which its file
 * would be a diagram's second one in the workspace's folder, and a path that is the file of a diagram; it
 * writes at every other path as it is asked.
 */

afterAll(closeThreeDoors)

/** The ending that a new file gets, and the one that only a file that is there can have. */
const WRITTEN = TECH.drawing.written
const OTHER = TECH.drawing.read.find((end) => end !== WRITTEN) ?? WRITTEN

/** What is said of a path at which a new file would be the second one of an id whose file `there` lies in the folder. */
const second = (id: string, there: string): string =>
  `"${id}" already has a file in the workspace, ${there}, and the workspace opens no diagram that has two files: export to another name or folder.`

/** The names of the files under a folder, each as a path from it. */
const namesIn = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name))).sort()

/** The names that a folder holds, and the text of one of its files. */
const held = async (dir: string, file: string): Promise<[string[], string]> => [await namesIn(dir), await readFile(path.join(dir, file), 'utf8')]

/** The diagram exported as JSON to a path, as an agent asks for it. */
const exported = (dir: string, to: string): Promise<Answered> => byMcp(dir, { tool: 'export_diagram', args: { format: 'json', path: to } })

describe('export_diagram and a path in the workspace\'s folder', () => {
  it('refuses a path that would give the diagram a second file, by a path of the other ending and by a path with no ending beside a file of the ending that is not written: the answer is the one sentence, and the folder holds what it held', async () => {
    const [written, other] = [WRITTEN, OTHER].map((end) => `${DIAGRAM}${end}`)

    const besideWritten = await freshWorkspace()
    const before = await held(besideWritten, written)
    expect(await exported(besideWritten, other)).toEqual({ ok: false, text: second(DIAGRAM, written) })
    expect(await held(besideWritten, written)).toEqual(before)

    // The file as a person renamed it: a path with no ending gets the ending that is written, beside it.
    const besideOther = await freshWorkspace()
    await rename(path.join(besideOther, written), path.join(besideOther, other))
    const renamed = await held(besideOther, other)
    expect(await exported(besideOther, DIAGRAM)).toEqual({ ok: false, text: second(DIAGRAM, other) })
    expect(await held(besideOther, other)).toEqual(renamed)
  })

  it('refuses the path of the diagram\'s own file, which holds what it held; lays a file of a name that has none, and writes the diagram\'s name under the other ending into a folder under the workspace\'s', async () => {
    const dir = await freshWorkspace()
    const own = `${DIAGRAM}${WRITTEN}`
    const before = await held(dir, own)
    expect(await exported(dir, own)).toEqual({ ok: false, text: exportNotOverADiagram(DIAGRAM) })
    expect(await held(dir, own)).toEqual(before)
    const paths = [`a-copy${OTHER}`, path.join('kept', `${DIAGRAM}${OTHER}`)]
    for (const to of paths) expect((await exported(dir, to)).ok).toBe(true)
    expect(await namesIn(dir)).toEqual([...before[0], ...paths].sort())
    // Both hold the export.
    const texts = await Promise.all(paths.map((file) => readFile(path.join(dir, file), 'utf8')))
    expect(new Set(texts).size).toBe(1)
  })
})
