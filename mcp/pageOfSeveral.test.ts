import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { BESIDE_THE_PAGE, keptAt } from '../cli/commands/viewerBesidePage'
import type { AppCopy } from '../cli/commands/viewerBesidePage'
import { ArchClient, ServerUnreachable } from '../cli/client'
import { NOTICES_FILE, SCRIPT_LINE_BESIDE } from '../src/embed/block/besideNames'
import { VIEWER_FILE } from '../src/embed/block/blockAddress.mjs'
import { SCRIPT_LINE } from '../src/embed/block/makeBlock'
import { createDocument } from '../src/model/defaults'
import { keepFolder } from '../src/model/factoryFolder'
import { serializeDocument } from '../src/model/validate'
import { mcpSession } from './testing/mcpSession'
import type { McpSession } from './testing/mcpSession'

/**
 * embed_diagram with "ids" or "offline": one page in the exports folder with every diagram live, and its path as
 * the answer. The copy of the app that these rows hand to the tool holds a viewer of a few letters.
 */

const handed = vi.hoisted(() => ({ app: undefined as AppCopy | undefined }))

vi.mock('./embedTool', async (original) => {
  const real = await original<typeof import('./embedTool')>()
  const registerEmbedTool: typeof real.registerEmbedTool = (server, given) => real.registerEmbedTool(server, given, true, () => handed.app!)
  return { ...real, registerEmbedTool }
})

let town: McpSession
let copy: string
const exports = (): string => path.join(town.dir, 'exports')
const inExports = (name: string): Promise<string> => readFile(path.join(exports(), name), 'utf8')

beforeAll(async () => {
  copy = await mkdtemp(path.join(tmpdir(), 'page-of-several-app-'))
  handed.app = { folder: copy, kind: 'source', ownRoot: true }
  for (const { name } of BESIDE_THE_PAGE) {
    await mkdir(path.dirname(keptAt(handed.app, name)), { recursive: true })
    await writeFile(keptAt(handed.app, name), `the text of ${name}`)
  }
})

beforeEach(async () => {
  town = await mcpSession('page-of-several-')
  for (const id of ['bakery', 'pond']) {
    await town.call('create_diagram', { name: id === 'pond' ? '<b>Pond</b>' : 'Bakery', id, ops: [{ op: 'addShape', kind: 'roundedBox', label: `door of the ${id}` }] })
  }
  return () => town.close()
})

afterAll(() => rm(copy, { recursive: true, force: true }))

describe('embed_diagram of several', () => {
  it('writes one page that opens with no internet, with the viewer beside it, and answers its path and never the page', async () => {
    const { isError, content, text } = await town.call('embed_diagram', { ids: 'all', offline: true, title: 'The town' })
    expect(isError).toBeFalsy()
    expect(content).toHaveLength(1)
    const lines = text.split('\n')
    expect(lines[0]).toMatch(/^Wrote .*exports.gallery\.html \([\d.]+ kB\): 2 diagrams, live: bakery, pond\.$/)
    expect(lines[1]).toBe('It opens from the file with no internet: keep viewer.min.js and viewer.notices.txt beside it, one of each for every page of that folder.')
    expect(lines[2]).toBe('It holds the whole of each diagram, also notes, decisions, kept runs, hidden layers and the files of a factory folder it was made from: whoever has the page can read them.')
    expect(lines).toHaveLength(3)
    expect((await readdir(exports())).sort()).toEqual(['gallery.html', VIEWER_FILE, NOTICES_FILE].sort())
    expect(await inExports(VIEWER_FILE)).toBe(`the text of ${VIEWER_FILE}`)
    const page = await inExports('gallery.html')
    expect(page).toContain('<title>The town</title>')
    expect(page).toMatch(/&#x3c;b&#x3e;Pond/)
    expect(page).not.toContain('<b>Pond')
    expect(page.split(SCRIPT_LINE_BESIDE)).toHaveLength(2)
    expect(page.split('data-superglass').length).toBeGreaterThan(1)
  })

  it('without "offline" writes the page alone, and says that it loads the viewer', async () => {
    const { text } = await town.call('embed_diagram', { ids: ['pond'] })
    expect(text).toContain('It needs the internet when it opens: it loads the viewer. With "offline": true the viewer stands beside it.')
    expect(await readdir(exports())).toEqual(['gallery.html'])
    expect(await inExports('gallery.html')).toContain(SCRIPT_LINE)
  })

  it('takes one diagram by its "id" with "offline"', async () => {
    const { text } = await town.call('embed_diagram', { id: 'bakery', offline: true })
    expect(text).toMatch(/^Wrote .*bakery-embed\.html \([\d.]+ kB\): 1 diagram, live: bakery\./)
    expect(await inExports('bakery-embed.html')).toContain(SCRIPT_LINE_BESIDE)
  })

  describe('leaves the page that stands as it is', () => {
    const real = ArchClient.prototype.get
    /** The page of all three, then the same call with `at` done as the diagram of that number is asked for. */
    async function secondTime(number: number, at: () => void | Promise<void>, signal?: AbortSignal): Promise<{ before: string; answer: Awaited<ReturnType<McpSession['call']>> | Error }> {
      await town.call('create_diagram', { name: 'Mill', id: 'mill', ops: [{ op: 'addShape', kind: 'roundedBox', label: 'door of the mill' }] })
      await town.call('embed_diagram', { ids: 'all', offline: true })
      const before = await inExports('gallery.html')
      let asked = 0
      const spy = vi.spyOn(ArchClient.prototype, 'get').mockImplementation(async function (this: ArchClient, ...given) {
        asked++
        if (asked === number) await at()
        return real.apply(this, given)
      })
      const answer = await (signal === undefined
        ? town.call('embed_diagram', { ids: 'all', offline: true })
        : town.client.callTool({ name: 'embed_diagram', arguments: { ids: 'all', offline: true } }, undefined, { signal }).then(() => new Error('it was answered'), (error: Error) => error))
      // A stopped call answers at once: what it would still have written gets its time.
      if (signal !== undefined) await new Promise((next) => setTimeout(next, 400))
      spy.mockRestore()
      return { before, answer: answer as Error }
    }

    it.each([1, 2, 3])('where the caller goes as diagram %i of 3 is read', async (number) => {
      const caller = new AbortController()
      const { before } = await secondTime(number, async () => {
        caller.abort()
        // The word that the caller has gone reaches the tool some turns later.
        for (let turn = 0; turn < 50; turn++) await new Promise((next) => setImmediate(next))
      }, caller.signal)
      expect(await inExports('gallery.html')).toBe(before)
    })

    it.each([
      [2, ' 1 not tried.'],
      [3, ''],
    ])('where the server goes at diagram %i of 3, and says why', async (number, rest) => {
      const { before, answer } = await secondTime(number, () => {
        throw new ServerUnreachable('http://127.0.0.1:9', 'nothing answers')
      })
      expect(await inExports('gallery.html')).toBe(before)
      const said = answer as Awaited<ReturnType<McpSession['call']>>
      expect(said.isError).toBe(true)
      expect(said.text.split('\n')[0]).toBe(`Not every diagram was read, so nothing was written.${rest}`)
      expect(said.text).toContain('not on the page: ')
    })
  })

  it('keeps a diagram that holds the files of a factory folder off the page, and says so', async () => {
    const mill = createDocument('Mill')
    mill.factoryFolder = keepFolder([{ path: 'factory.yaml', bytes: new TextEncoder().encode('name: words of somebody else') }])
    await (await town.backend.connect()).client.create({ id: 'mill', document: JSON.parse(serializeDocument(mill)) })
    const { isError, text } = await town.call('embed_diagram', { ids: ['mill', 'pond'] })
    expect(isError).toBeFalsy()
    expect(text).toContain('1 of 2 diagrams, live: pond.')
    expect(text).toMatch(/\nmill: not on the page: it keeps 1 file of a factory folder/)
    expect(await inExports('gallery.html')).not.toContain('somebody else')
    const alone = await town.call('embed_diagram', { id: 'mill', offline: true })
    expect([alone.isError, alone.text.split('\n')[0]]).toEqual([true, 'None of 1 diagram can be shown, so nothing was written.'])
  })

  it('writes no page where another file stands at the name of the viewer', async () => {
    await mkdir(exports())
    await writeFile(path.join(exports(), VIEWER_FILE), 'of somebody else')
    const { isError, text } = await town.call('embed_diagram', { ids: 'all', offline: true })
    expect(isError).toBe(true)
    expect(text).toMatch(/viewer\.min\.js is there already and is not the viewer of this copy of .*\. "offline" never writes over a file, so nothing was written: move it away\.$/)
    expect(await readdir(exports())).toEqual([VIEWER_FILE])
    expect(await inExports(VIEWER_FILE)).toBe('of somebody else')
  })

  it('writes nothing through a link that stands for the exports folder', async () => {
    const elsewhere = await mkdtemp(path.join(tmpdir(), 'page-of-several-away-'))
    await symlink(elsewhere, exports())
    const { isError } = await town.call('embed_diagram', { ids: 'all', offline: true })
    expect(isError).toBe(true)
    expect(await readdir(elsewhere)).toEqual([])
    await rm(elsewhere, { recursive: true, force: true })
  })

  it('takes "title" with "ids" alone, and one of "id" and "ids"', async () => {
    const titled = await town.call('embed_diagram', { id: 'pond', title: 'The town' })
    expect([titled.isError, titled.text]).toEqual([true, '"title" is of a page of several diagrams: give "ids" with it, or leave it out.'])
    const both = await town.call('embed_diagram', { id: 'pond', ids: ['bakery'] })
    expect([both.isError, both.text]).toEqual([true, 'Give "id" or "ids", not both: "id" is one diagram, "ids" is a list of them or "all".'])
  })
})
