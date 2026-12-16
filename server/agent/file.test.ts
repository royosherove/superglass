import { readFileSync } from 'node:fs'
import { link, mkdir, mkdtemp, realpath, rename, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FILES_A_MESSAGE } from '../../src/api/chatFiles'
import { brief } from './activity'
import { filesAsked, filesAtStart, filesTaken, pathUnder, wholeWebRefused } from './file'
import type { MessageFile } from './file'
import type { TurnFolder } from './folder'

/**
 * The files a message is about, function by function: who may name them, the list, each file under the folder
 * of the turn, and the look before the start. Every file here is one that this test made under its own root.
 */

const HOST = '127.0.0.1:4317'
const fromThePage = { host: HOST, origin: `http://${HOST}`, 'sec-fetch-site': 'same-origin' }
const request = (headers: Record<string, string>, remoteAddress = '127.0.0.1'): IncomingMessage => ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage
const here = { thisComputerOnly: true, tutorial: false }

describe('who may name files, and the list', () => {
  it.each([[undefined], [null], [[]]])('no files (%j): nobody is asked, also where a program sends it', (none) => {
    expect(filesAsked(none, request({ host: HOST }), here)).toEqual([])
    expect(filesAsked(none, request({ host: HOST }), { thisComputerOnly: false, tutorial: true })).toEqual([])
  })

  it('takes the list from the page of the app that this server serves', () => {
    expect(filesAsked(['/code/shop/notes.md'], request(fromThePage), here)).toEqual(['/code/shop/notes.md'])
  })

  it('a program, which names no page, is refused before the list is read', () => {
    const refusal = { status: 403, code: 'files-need-the-app', error: 'A message that names files is taken only from the Superglass app that this server serves. Send the message without files.' }
    for (const sent of [['/code/shop/notes.md'], Array.from({ length: 9 }, () => '/a'), 'no list', [7]]) expect(filesAsked(sent, request({ host: HOST }), here)).toEqual(refusal)
  })

  it('a server that other computers can reach takes no files, from its own page either', () => {
    const refusal = { status: 403, code: 'files-need-this-computer', error: 'This server can be reached from other computers, so it takes no files. Start it without --host.' }
    expect(filesAsked(['/code/shop/notes.md'], request(fromThePage), { thisComputerOnly: false, tutorial: false })).toEqual(refusal)
    expect(filesAsked(['/code/shop/notes.md'], request(fromThePage, '10.0.0.7'), here)).toEqual(refusal)
  })

  it.each([['a text', '/code/shop/notes.md'], ['a number', 7], ['an object', { 0: '/a' }], ['a list with a number in it', ['/a', 7]], ['a list with a list in it', [['/a']]]])('%s is no list of paths', (_, sent) => {
    expect(filesAsked(sent, request(fromThePage), here)).toEqual({ status: 400, code: 'bad-files', error: '"files" must be a list of whole paths of files, each as text.' })
  })

  it('takes eight files and refuses nine, in a sentence that says the bound', () => {
    const eight = Array.from({ length: FILES_A_MESSAGE }, (_, at) => `/code/shop/${at}.md`)
    expect(filesAsked(eight, request(fromThePage), here)).toEqual(eight)
    expect(filesAsked([...eight, '/code/shop/ninth.md'], request(fromThePage), here)).toEqual({ status: 400, code: 'too-many-files', error: 'A message takes at most 8 files. Take some off, then send it again.' })
  })

  it('a chat about a tutorial takes no files', () => {
    expect(filesAsked(['/code/shop/notes.md'], request(fromThePage), { thisComputerOnly: true, tutorial: true })).toEqual({ status: 400, code: 'bad-files', error: 'A chat about a tutorial takes no files.' })
  })

  it('a turn with files is refused the whole web, and takes the links of its message or no web', () => {
    expect(wholeWebRefused(['/a'], 'web')).toEqual({ status: 400, code: 'files-no-whole-web', error: 'A message with files can use the web only for links in the message. Choose "Links I paste" or "No web".' })
    expect(wholeWebRefused(['/a'], 'links')).toBeNull()
    expect(wholeWebRefused(['/a'], 'none')).toBeNull()
    expect(wholeWebRefused([], 'web')).toBeNull()
  })

  it('the sentence names the two choices as the app names them', () => {
    const words = readFileSync(fileURLToPath(new URL('../../src/ui/agent/webWords.ts', import.meta.url)), 'utf8')
    expect(words).toContain("name: 'Links I paste'")
    expect(words).toContain("name: 'No web'")
  })
})

describe('a file under the folder of the turn', () => {
  let root: string
  /** The folder of the turn, a folder beside it, and a home that holds neither. */
  let shop: string
  let beside: string
  let ask: { homes: string[] }
  let folder: TurnFolder

  const is = async (at: string) => {
    const { dev, ino } = await stat(at, { bigint: true })
    return { path: at, dev, ino }
  }
  const turnFolder = async (at: string): Promise<TurnFolder> => ({ real: await realpath(at), written: at, is: await is(at) })
  const places = (files: MessageFile[]) => files.map((file) => file.place)

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'files-of-a-message-')))
    shop = path.join(root, 'shop')
    beside = path.join(root, 'beside')
    await mkdir(path.join(shop, 'docs', 'two  blanks'), { recursive: true })
    await mkdir(beside)
    await mkdir(path.join(root, 'home'))
    await writeFile(path.join(shop, 'notes.md'), 'four')
    await writeFile(path.join(shop, 'docs', 'two  blanks', 'page.html'), '<p>twelve</p>')
    await writeFile(path.join(beside, 'secret.txt'), 'outside')
    await symlink(path.join(beside, 'secret.txt'), path.join(shop, 'leads-out.txt'))
    await symlink(path.join(shop, 'notes.md'), path.join(shop, 'docs', 'leads-in.md'))
    await symlink(shop, path.join(root, 'shop-link'))
    ask = { homes: [path.join(root, 'home')] }
    folder = await turnFolder(shop)
  })

  afterAll(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('says the path of a file from the folder that holds it, and nothing of a file outside', async () => {
    expect(await pathUnder(path.join(shop, 'notes.md'), folder.is)).toBe('notes.md')
    expect(await pathUnder(path.join(shop, 'docs', 'two  blanks', 'page.html'), folder.is)).toBe(path.join('docs', 'two  blanks', 'page.html'))
    expect(await pathUnder(path.join(beside, 'secret.txt'), folder.is)).toBeNull()
  })

  it('knows the folder by what it is: a folder beside it whose name begins the same holds nothing of it', async () => {
    const longer = `${shop}-old`
    await mkdir(longer)
    await writeFile(path.join(longer, 'notes.md'), 'old')
    expect(await pathUnder(path.join(longer, 'notes.md'), folder.is)).toBeNull()
    // The folder as a look through a link found it is the same folder.
    expect(await pathUnder(path.join(shop, 'notes.md'), await is(path.join(root, 'shop-link')))).toBe('notes.md')
  })

  it('no files: nothing is asked, with a folder or with none', async () => {
    expect(await filesTaken([], null, ask)).toEqual([])
    expect(await filesTaken([], folder.is, ask)).toEqual([])
  })

  it('files with no folder are refused', async () => {
    expect(await filesTaken([path.join(shop, 'notes.md')], null, ask)).toEqual({ status: 400, code: 'files-need-folder', error: 'A message with files needs a folder. Choose the folder that the files are in.' })
  })

  it('takes each file with its name, its path under the folder, what it is and its size', async () => {
    const written = [path.join(shop, 'notes.md'), path.join(shop, 'docs', 'two  blanks', 'page.html')]
    const taken = (await filesTaken(written, folder.is, ask)) as MessageFile[]
    expect(taken.map((file) => file.name)).toEqual(['notes.md', 'page.html'])
    expect(places(taken)).toEqual([
      { real: written[0], under: 'notes.md', is: await is(written[0]), size: 4, plainText: true },
      { real: written[1], under: path.join('docs', 'two  blanks', 'page.html'), is: await is(written[1]), size: 13, plainText: false },
    ])
  })

  it('a file named through a link to the folder is the file under the folder', async () => {
    const taken = (await filesTaken([path.join(root, 'shop-link', 'notes.md')], folder.is, ask)) as MessageFile[]
    expect(places(taken)).toEqual([{ real: path.join(shop, 'notes.md'), under: 'notes.md', is: await is(path.join(shop, 'notes.md')), size: 4, plainText: true }])
  })

  it('a link in the folder that leads to a file in the folder is that file, named as it was sent', async () => {
    const taken = (await filesTaken([path.join(shop, 'docs', 'leads-in.md')], folder.is, ask)) as MessageFile[]
    expect(taken).toEqual([{ name: 'leads-in.md', place: { real: path.join(shop, 'notes.md'), under: 'notes.md', is: await is(path.join(shop, 'notes.md')), size: 4, plainText: true } }])
  })

  it('a file outside the folder, and a link in the folder that leads out of it, are refused, the path said cut as the path of a folder is', async () => {
    const outside = (written: string) => ({ status: 403, code: 'file-outside-folder', error: `"${brief(written, 80)}" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.` })
    const secret = path.join(beside, 'secret.txt')
    const leadsOut = path.join(shop, 'leads-out.txt')
    const long = path.join(beside, `${'long name '.repeat(12)}.txt`)
    await writeFile(long, 'outside too')
    expect(await filesTaken([secret], folder.is, ask)).toEqual(outside(secret))
    // The link is said as it was sent, never by where it leads.
    expect(await filesTaken([leadsOut], folder.is, ask)).toEqual(outside(leadsOut))
    expect(await filesTaken([long], folder.is, ask)).toEqual(outside(long))
    expect(outside(long).error).toHaveLength(outside('x').error.length + 79)
  })

  it('one refused file among good ones: the refusal of the first such file, in the words of the check', async () => {
    const answer = await filesTaken([path.join(shop, 'notes.md'), path.join(shop, 'nowhere.md'), path.join(beside, 'secret.txt')], folder.is, ask)
    expect(answer).toMatchObject({ status: 422, code: 'file-not-found' })
    expect((answer as { error: string }).error).toMatch(/^There is no file at ".*" on the computer this server runs on\. Check the path, then send the message again\.$/)
  })

  it('the same file named twice is one file, by what it is', async () => {
    const taken = (await filesTaken([path.join(shop, 'notes.md'), path.join(shop, 'docs', 'leads-in.md'), path.join(shop, 'notes.md')], folder.is, ask)) as MessageFile[]
    expect(taken.map((file) => file.name)).toEqual(['notes.md'])
  })

  describe('the look before the start', () => {
    let sent: string
    let taken: MessageFile[]

    const fresh = async (name: string) => {
      sent = path.join(shop, name)
      await writeFile(sent, 'as it was sent')
      taken = (await filesTaken([path.join(shop, 'notes.md'), sent], folder.is, ask)) as MessageFile[]
    }

    /** One file of a folder of its own, as the first look took it. */
    let kept: MessageFile[]
    beforeAll(async () => {
      await mkdir(path.join(root, 'moved'))
      await writeFile(path.join(root, 'moved', 'kept.md'), 'kept')
      kept = (await filesTaken([path.join(root, 'moved', 'kept.md')], (await turnFolder(path.join(root, 'moved'))).is, ask)) as MessageFile[]
    })

    it('files that are as they were: nothing is said', async () => {
      await fresh('still.md')
      expect(await filesAtStart(taken, folder.is)).toBeNull()
      // A file that was written over in place is the same file.
      await writeFile(sent, 'written over, and longer than it was')
      expect(await filesAtStart(taken, folder.is)).toBeNull()
    })

    it('a turn read from a kept chat has names alone, and nothing to ask', async () => {
      expect(await filesAtStart([{ name: 'kept.md', place: null }], folder.is)).toBeNull()
    })

    it('a file that went: the sentence names it by its name alone', async () => {
      await fresh('goes.md')
      await unlink(sent)
      const said = await filesAtStart(taken, folder.is)
      expect(said).toBe('The file "goes.md" is gone. Send the message again without it.')
      expect(said).not.toContain(root)
    })

    it('another file moved to its path', async () => {
      await fresh('swapped.md')
      await writeFile(path.join(beside, 'another.md'), 'another file')
      await rename(path.join(beside, 'another.md'), sent)
      expect(await filesAtStart(taken, folder.is)).toBe('The file "swapped.md" changed after you sent the message. Send the message again.')
    })

    it('a link put at its path, to a file outside the folder and to one in it', async () => {
      await fresh('linked.md')
      await unlink(sent)
      await symlink(path.join(beside, 'secret.txt'), sent)
      expect(await filesAtStart(taken, folder.is)).toBe('The file "linked.md" changed after you sent the message. Send the message again.')
      await unlink(sent)
      await symlink(path.join(shop, 'notes.md'), sent)
      expect(await filesAtStart(taken, folder.is)).toBe('The file "linked.md" changed after you sent the message. Send the message again.')
    })

    it('a folder put at its path', async () => {
      await fresh('folder-now.md')
      await unlink(sent)
      await mkdir(sent)
      expect(await filesAtStart(taken, folder.is)).toBe('The file "folder-now.md" changed after you sent the message. Send the message again.')
    })

    it('a folder between the file and the folder of the turn made a link to a folder outside', async () => {
      await mkdir(path.join(shop, 'inner'))
      await fresh(path.join('inner', 'deep.md'))
      await mkdir(path.join(beside, 'inner'))
      await link(sent, path.join(beside, 'inner', 'deep.md'))
      await rename(path.join(shop, 'inner'), path.join(shop, 'inner-was'))
      await symlink(path.join(beside, 'inner'), path.join(shop, 'inner'))
      // The very file stands at the path that was sent, and no longer under the folder.
      expect(await filesAtStart(taken, folder.is)).toBe('The file "deep.md" changed after you sent the message. Send the message again.')
    })

    it('the folder of the turn taken away, and another put at its path that holds the very file', async () => {
      const moved = await turnFolder(path.join(root, 'moved'))
      expect(await filesAtStart(kept, moved.is)).toBeNull()
      await rename(moved.real, path.join(root, 'moved-away'))
      await mkdir(moved.real)
      await link(path.join(root, 'moved-away', 'kept.md'), path.join(moved.real, 'kept.md'))
      expect(await filesAtStart(kept, moved.is)).toBe('The file "kept.md" changed after you sent the message. Send the message again.')
    })

    it('a name is said on one line, cut, in the sentence', async () => {
      await fresh(`${'long name '.repeat(20)}.md`)
      const said = (await (async () => {
        await unlink(sent)
        return filesAtStart(taken, folder.is)
      })()) as string
      expect(said.length).toBeLessThan(160)
      expect(said).toMatch(/^The file "long name long name .*…" is gone\. Send the message again without it\.$/)
    })
  })
})

describe('what the file takes in', () => {
  const source = readFileSync(fileURLToPath(new URL('./file.ts', import.meta.url)), 'utf8')

  it('asks the disk where a path leads and what stands there, and takes in nothing that opens a file', () => {
    const taken = [...source.matchAll(/^import (?:type )?(.+) from '(node:[^']+)'$/gm)].map(([, names, from]) => `${from}: ${names}`)
    expect(taken).toEqual(['node:fs/promises: { realpath, stat }', 'node:http: { IncomingMessage }', 'node:path: path'])
    expect(source).not.toMatch(/require\(|import\(|process\.binding|child_process/)
  })
})
