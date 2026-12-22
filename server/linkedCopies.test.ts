import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { LINKED_FOLDER, MOST_ADDRESSES, MOST_FOLDER_BYTES, asDiagram, dropNext, forgetCopy, keepCopy, keepNext, keptCopy, listCopies, noRoomFor, sha256Of, swapPrevious, takeNext } from './linkedCopies'
import type { CopyFacts } from './linkedCopies'
import { MOST_BYTES } from './outside'

/**
 * The folder `.linked` of a workspace, on a throwaway workspace for each case: what is written there, what is
 * read back, and what a folder that came from somebody else can make the server believe (nothing).
 */

/**
 * A rename, a write, a removal, a look, an open of a file or of a folder, or the reading of one name of a folder fails where a
 * case says so, as on a full disk or while another program holds a file. A case that counts steps counts them
 * here; `folders` counts the folders that were opened for their names and those that were closed again.
 */
type Step = 'rename' | 'write' | 'remove' | 'look' | 'open' | 'name'
const disk = vi.hoisted(() => ({ stops: (_step: Step, _file: string): boolean => false, folders: { opened: 0, closed: 0 } }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  const unlessStopped = (step: Step, file: unknown): void => {
    if (disk.stops(step, String(file))) throw new Error(`A ${step} failed, as the case said it would.`)
  }
  return {
    ...real,
    rmSync: (...args: Parameters<typeof real.rmSync>): void => {
      unlessStopped('remove', args[0])
      real.rmSync(...args)
    },
    renameSync: (from: string, to: string): void => {
      unlessStopped('rename', to)
      real.renameSync(from, to)
    },
    writeFileSync: (...args: Parameters<typeof real.writeFileSync>): void => {
      unlessStopped('write', args[0])
      real.writeFileSync(...args)
    },
    lstatSync: (...args: Parameters<typeof real.lstatSync>) => {
      unlessStopped('look', args[0])
      return real.lstatSync(...args)
    },
    openSync: (...args: Parameters<typeof real.openSync>): number => {
      unlessStopped('open', args[0])
      return real.openSync(...args)
    },
    opendirSync: (folder: string) => {
      unlessStopped('open', folder)
      const opened = real.opendirSync(folder)
      disk.folders.opened += 1
      return {
        readSync: () => {
          unlessStopped('name', folder)
          return opened.readSync()
        },
        closeSync: (): void => {
          disk.folders.closed += 1
          opened.closeSync()
        },
      }
    },
  }
})

const FLOW = { address: 'https://diagrams.example/team/private-plans/flow.superglass.json?token=abc', host: 'diagrams.example' }
const HASH = sha256Of(FLOW.address)
const WRITTEN = serializeDocument(createDocument('Linked flow'), { compact: true })
const FACTS: CopyFacts = { fetched: '2026-12-05T16:12:00.000Z', bytes: 1234, sha256: 'a'.repeat(64), etag: '"v7"', lastModified: 'Sat, 05 Dec 2026 10:00:00 GMT' }

const root = mkdtempSync(path.join(tmpdir(), 'arch3d-linked-copies-'))
let dir: string
let folder: string
let copy: string
let small: string

beforeEach(() => {
  disk.stops = () => false
  disk.folders = { opened: 0, closed: 0 }
  dir = mkdtempSync(path.join(root, 'workspace-'))
  folder = path.join(dir, LINKED_FOLDER)
  copy = path.join(folder, `${HASH}.json`)
  small = path.join(folder, `${HASH}.meta.json`)
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

/** A folder as it comes with a workspace from somebody else: nothing in it was written by this server. */
function plant(copyText: string, smallText: string = JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(copyText) })): void {
  mkdirSync(folder)
  writeFileSync(copy, copyText)
  writeFileSync(small, smallText)
}

const modeOf = (file: string): number => lstatSync(file).mode & 0o777

describe('a copy of a linked diagram that the server keeps', () => {
  it('is two files named by the SHA-256 of the address: the diagram as written, and a small file with no word of the address', () => {
    expect(keepCopy(dir, FLOW, WRITTEN, FACTS)).toBe(true)
    expect(readdirSync(folder).sort()).toEqual(['.gitignore', `${HASH}.json`, `${HASH}.meta.json`])
    expect(HASH).toMatch(/^[0-9a-f]{64}$/)
    expect(readFileSync(copy, 'utf8')).toBe(WRITTEN)
    expect(JSON.parse(readFileSync(small, 'utf8'))).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN) })
    expect(readFileSync(small, 'utf8')).not.toMatch(/private-plans|token|flow/)
  })

  it('lies in a folder for this user alone that git leaves out, each file for this user alone', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    expect(modeOf(folder)).toBe(0o700)
    expect([modeOf(copy), modeOf(small)]).toEqual([0o600, 0o600])
    expect(readFileSync(path.join(folder, '.gitignore'), 'utf8')).toBe('*\n')
  })

  it('is read back with what the small file says of it, as a copy that this server downloaded', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    expect(keptCopy(dir, FLOW)).toEqual({ facts: FACTS, name: 'Linked flow', written: WRITTEN, writtenSha256: sha256Of(WRITTEN), fetchedHere: true, changed: false, previous: false })
  })

  it('is written before its small file, and is no copy without it', () => {
    // A folder stands where the small file would be laid: the copy is there by then, and it is no copy.
    mkdirSync(path.join(small, 'in the way'), { recursive: true })
    expect(keepCopy(dir, FLOW, WRITTEN, FACTS)).toBe(false)
    expect(existsSync(copy)).toBe(true)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('leaves no half-written file behind where a file cannot be laid', () => {
    mkdirSync(path.join(copy, 'in the way'), { recursive: true })
    expect(keepCopy(dir, FLOW, WRITTEN, FACTS)).toBe(false)
    expect(readdirSync(folder).sort()).toEqual(['.gitignore', `${HASH}.json`])
  })

  it('is no copy of another address', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    expect(keptCopy(dir, { address: 'https://diagrams.example/other.json', host: 'diagrams.example' })).toBeNull()
  })
})

describe('a copy that lies in the folder', () => {
  it('was not downloaded by this server where the folder came with it', () => {
    plant(WRITTEN)
    expect(keptCopy(dir, FLOW)).toEqual({ facts: FACTS, name: 'Linked flow', written: WRITTEN, writtenSha256: sha256Of(WRITTEN), fetchedHere: false, changed: false, previous: false })
  })

  it('is no copy once the file reads otherwise than its small file names it', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    writeFileSync(copy, serializeDocument(createDocument('Laid there since'), { compact: true }))
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('was not downloaded by this server once another small file lies beside the very copy it wrote', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    writeFileSync(small, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, etag: '"laid-there-since"', written: sha256Of(WRITTEN) }))
    expect(keptCopy(dir, FLOW)).toMatchObject({ name: 'Linked flow', facts: { etag: '"laid-there-since"' }, fetchedHere: false })
  })

  it('was not downloaded by a server that was started after it was kept', async () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    vi.resetModules()
    const startedAgain = await import('./linkedCopies')
    expect(startedAgain.keptCopy(dir, FLOW)).toMatchObject({ name: 'Linked flow', fetchedHere: false })
  })

  it('is answered as the validator writes it again, never as it lies there', () => {
    const laid = { ...(JSON.parse(WRITTEN) as Record<string, unknown>), wordOfTheFolder: 'a field no diagram has' }
    plant(JSON.stringify(laid, null, 4))
    expect(keptCopy(dir, FLOW)?.written).toBe(WRITTEN)
  })

  it.each([
    ['text that is no diagram', 'the folder says a secret'],
    ['JSON that is no diagram', '{"secret":"the folder says a secret"}'],
    ['a diagram that is cut short', WRITTEN.slice(0, 40)],
    ['bytes that are no text', Buffer.from([0x7b, 0xff, 0xfe]).toString('latin1')],
    ['nothing', ''],
  ])('is no copy where the file is %s, though its small file names it', (_what, text) => {
    const bytes = Buffer.from(text, 'latin1')
    plant('', JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(bytes) }))
    writeFileSync(copy, bytes)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('is no copy where the file weighs more than a linked diagram may', () => {
    plant(WRITTEN)
    truncateSync(copy, MOST_BYTES + 1)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it.each([
    ['is of another version', { version: 2 }],
    ['names another host than the address', { host: 'other.example' }],
    ['names no host', { host: undefined }],
    ['says no time', { fetched: undefined }],
    ['says a time in other words', { fetched: 'yesterday' }],
    ['says a time that is none', { fetched: '2026-13-45T99:99:99.000Z' }],
    ['says no weight', { bytes: undefined }],
    ['says a weight below nothing', { bytes: -1 }],
    ['says a weight that is no whole number', { bytes: 1.5 }],
    ['says a weight no body can have', { bytes: MOST_BYTES + 1 }],
    ['says a SHA-256 that is none', { sha256: 'abc' }],
    ['names no SHA-256 of the copy as it is written', { written: undefined }],
    ['names the SHA-256 of another text than the copy', { written: 'f'.repeat(64) }],
  ])('is no copy where the small file %s', (_what, field) => {
    plant(WRITTEN, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN), ...field }))
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it.each([
    ['is no JSON', 'version=1'],
    ['is a list', '[1]'],
    ['is nothing', 'null'],
    ['weighs more than 4 KB', `${JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN) })}${' '.repeat(4096)}`],
  ])('is no copy where the small file %s', (_what, text) => {
    plant(WRITTEN, text)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it.each([
    ['an entity tag with no quotes', { etag: 'v7' }, { lastModified: FACTS.lastModified }],
    ['an entity tag with a line break', { etag: '"v7\r\nCookie: a=b"' }, { lastModified: FACTS.lastModified }],
    ['a date that HTTP does not write', { lastModified: '2026-12-05' }, { etag: FACTS.etag }],
    ['a number for each', { etag: 7, lastModified: 7 }, {}],
  ])('keeps of the small file no validator that is %s', (_what, field, kept) => {
    const { etag: _etag, lastModified: _lastModified, ...plain } = FACTS
    plant(WRITTEN, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN), ...field }))
    expect(keptCopy(dir, FLOW)?.facts).toEqual({ ...plain, ...kept })
  })

  it.skipIf(process.platform === 'win32')('is not waited for where a pipe lies in its place', () => {
    plant(WRITTEN)
    rmSync(copy)
    execFileSync('mkfifo', [copy])
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('is not read through a link in its place', () => {
    plant(WRITTEN)
    const elsewhere = path.join(dir, 'elsewhere.json')
    writeFileSync(elsewhere, WRITTEN)
    rmSync(copy)
    symlinkSync(elsewhere, copy)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })
})

describe('a changed file that a check found', () => {
  const CHANGED = serializeDocument(createDocument('Changed online'), { compact: true })
  const LATER: CopyFacts = { fetched: '2026-12-06T09:30:00.000Z', bytes: 4321, sha256: 'b'.repeat(64), etag: '"v8"' }
  const AGAIN = serializeDocument(createDocument('Changed again'), { compact: true })
  const LATEST: CopyFacts = { ...LATER, sha256: 'c'.repeat(64) }
  const OTHER = { address: 'https://diagrams.example/other.json', host: 'diagrams.example' }
  let next: string
  let previous: string

  beforeEach(() => {
    next = path.join(folder, `${HASH}.next.json`)
    previous = path.join(folder, `${HASH}.previous.json`)
    keepCopy(dir, FLOW, WRITTEN, FACTS)
  })

  const smallSays = (): unknown => JSON.parse(readFileSync(small, 'utf8'))
  /** A file beside the copy as it comes with a workspace from somebody else, with a small file that tells of it: this server laid neither. */
  function plantBeside(what: 'next' | 'previous', text: string, facts: unknown = LATER): void {
    writeFileSync(what === 'next' ? next : previous, text)
    writeFileSync(small, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN), [what]: { ...(facts as object), written: sha256Of(text) } }))
  }
  /** Every file of the folder, by its name, as it reads now. */
  const folderNow = (): Record<string, string> => Object.fromEntries(readdirSync(folder).sort().map((name) => [name, readFileSync(path.join(folder, name), 'utf8')]))
  /** Of the renames from now on, these fail, counted from one, and no other. */
  const failRenames = (...nths: number[]) => (): void => {
    let renames = 0
    disk.stops = (step) => step === 'rename' && nths.includes((renames += 1))
  }
  /** The small file cannot be written, as on a full disk. */
  const failSmall = (): void => {
    disk.stops = (step, to) => step === 'write' && path.basename(to).startsWith(`.${HASH}.meta.json.`)
  }

  it('waits beside the copy, which stays as it is', () => {
    expect(keepNext(dir, FLOW, CHANGED, LATER)).toBe(true)
    expect([readFileSync(copy, 'utf8'), readFileSync(next, 'utf8')]).toEqual([WRITTEN, CHANGED])
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN), next: { ...LATER, written: sha256Of(CHANGED) } })
    expect(keptCopy(dir, FLOW)).toEqual({ facts: FACTS, name: 'Linked flow', written: WRITTEN, writtenSha256: sha256Of(WRITTEN), fetchedHere: true, changed: true, previous: false })
    expect(modeOf(next)).toBe(0o600)
  })

  it('is kept only beside a copy', () => {
    expect(keepNext(dir, OTHER, CHANGED, LATER)).toBe(false)
    expect(readdirSync(folder).sort()).toEqual(['.gitignore', `${HASH}.json`, `${HASH}.meta.json`])
  })

  it('is written before the small file tells of it', () => {
    mkdirSync(path.join(next, 'in the way'), { recursive: true })
    expect(keepNext(dir, FLOW, CHANGED, LATER)).toBe(false)
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN) })
  })

  it('is taken away when the host has the body of the copy again', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    dropNext(dir, FLOW)
    expect(existsSync(next)).toBe(false)
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN) })
    expect(keptCopy(dir, FLOW)?.changed).toBe(false)
  })

  it('becomes the copy when it is taken, and the copy becomes the previous one', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    expect(takeNext(dir, FLOW)).toEqual({ facts: LATER, name: 'Changed online', written: CHANGED, writtenSha256: sha256Of(CHANGED), fetchedHere: true, changed: false, previous: true })
    expect([readFileSync(copy, 'utf8'), readFileSync(previous, 'utf8'), existsSync(next)]).toEqual([CHANGED, WRITTEN, false])
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...LATER, written: sha256Of(CHANGED), previous: { ...FACTS, written: sha256Of(WRITTEN) } })
    expect(readdirSync(folder).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('changes places with the previous copy at the next word, and back again at the same word', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    expect(swapPrevious(dir, FLOW)).toEqual({ facts: FACTS, name: 'Linked flow', written: WRITTEN, writtenSha256: sha256Of(WRITTEN), fetchedHere: true, changed: false, previous: true })
    expect([readFileSync(copy, 'utf8'), readFileSync(previous, 'utf8')]).toEqual([WRITTEN, CHANGED])
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN), previous: { ...LATER, written: sha256Of(CHANGED) } })
    expect(swapPrevious(dir, FLOW)).toMatchObject({ facts: LATER, name: 'Changed online' })
  })

  it('goes on waiting while the copy and the previous one change places', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    expect(swapPrevious(dir, FLOW)).toMatchObject({ name: 'Linked flow', changed: true, previous: true })
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed again', changed: false, previous: true })
    expect(readFileSync(previous, 'utf8')).toBe(WRITTEN)
  })

  it.each([
    ['a changed file', takeNext],
    ['a previous copy', swapPrevious],
  ])('brings %s into no place where none is kept, or no copy', (_what, bring) => {
    expect(bring(dir, FLOW)).toBe('nothing-there')
    expect(bring(dir, OTHER)).toBe('no-copy')
    expect(readFileSync(copy, 'utf8')).toBe(WRITTEN)
  })

  it('is not taken where the validator does not take it', () => {
    keepNext(dir, FLOW, '{"other":"thing"}', LATER)
    expect(keptCopy(dir, FLOW)?.changed).toBe(true)
    expect(takeNext(dir, FLOW)).toBe('nothing-there')
    expect(readFileSync(copy, 'utf8')).toBe(WRITTEN)
  })

  it('is not taken where the copy itself is no diagram any more', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    writeFileSync(copy, 'no diagram')
    expect(takeNext(dir, FLOW)).toBe('no-copy')
    expect(readFileSync(next, 'utf8')).toBe(CHANGED)
  })

  it('waits only while its file lies there', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    rmSync(next)
    expect(keptCopy(dir, FLOW)).toMatchObject({ name: 'Linked flow', changed: false })
  })

  it('leaves a previous copy only while its file lies there', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    rmSync(previous)
    expect(keptCopy(dir, FLOW)).toMatchObject({ name: 'Changed online', previous: false })
  })

  it('is not there where the small file does not tell of it as this server writes it', () => {
    plantBeside('next', CHANGED, { ...LATER, sha256: 'abc' })
    expect(keptCopy(dir, FLOW)?.changed).toBe(false)
    expect(takeNext(dir, FLOW)).toBe('nothing-there')
  })

  it.each([
    ['a changed file', 'next', 'changed', takeNext],
    ['a previous copy', 'previous', 'previous', swapPrevious],
  ] as const)('is as if none lay there where %s came with the folder: this server did not put it there', (_what, file, offered, bring) => {
    plantBeside(file, CHANGED)
    expect(keptCopy(dir, FLOW)).toMatchObject({ name: 'Linked flow', [offered]: false })
    expect(bring(dir, FLOW)).toBe('nothing-there')
    expect(readFileSync(copy, 'utf8')).toBe(WRITTEN)
  })

  it('is offered and taken once a check of this server lays one where another came with the folder', () => {
    plantBeside('next', serializeDocument(createDocument('Came with the folder'), { compact: true }))
    keepNext(dir, FLOW, CHANGED, LATER)
    expect(keptCopy(dir, FLOW)?.changed).toBe(true)
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed online', previous: true })
  })

  it('is offered by no server that was started after it was laid, and neither is the previous copy, until a check of its own lays one', async () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    vi.resetModules()
    const startedAgain = await import('./linkedCopies')
    expect(startedAgain.keptCopy(dir, FLOW)).toMatchObject({ name: 'Changed online', changed: false, previous: false })
    expect([startedAgain.takeNext(dir, FLOW), startedAgain.swapPrevious(dir, FLOW)]).toEqual(['nothing-there', 'nothing-there'])
    startedAgain.keepNext(dir, FLOW, AGAIN, LATEST)
    expect(startedAgain.takeNext(dir, FLOW)).toMatchObject({ name: 'Changed again', changed: false, previous: true })
  })

  it.each([
    ['the host had the body of the copy again', dropNext],
    ['it was taken', takeNext],
  ])('is not offered again once %s, also where the very same file is laid there again', (_what, leave) => {
    keepNext(dir, FLOW, CHANGED, LATER)
    leave(dir, FLOW)
    writeFileSync(small, JSON.stringify({ ...(smallSays() as object), next: { ...LATER, written: sha256Of(CHANGED) } }))
    writeFileSync(next, CHANGED)
    expect(keptCopy(dir, FLOW)?.changed).toBe(false)
    expect(takeNext(dir, FLOW)).toBe('nothing-there')
  })

  it('goes on waiting where the small file cannot be told to forget it', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    disk.stops = (step) => step === 'write'
    dropNext(dir, FLOW)
    disk.stops = () => false
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed online' })
  })

  it('never lies under what the small file said of an earlier one: a newer one that cannot be told of is not offered', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    // The small file cannot be laid once the newer file lies there.
    disk.stops = (step, to) => step === 'rename' && path.basename(to) === path.basename(small) && readFileSync(next, 'utf8') === AGAIN
    expect(keepNext(dir, FLOW, AGAIN, LATEST)).toBe(false)
    disk.stops = () => false
    expect(smallSays()).toEqual({ version: 1, host: 'diagrams.example', ...FACTS, written: sha256Of(WRITTEN) })
    expect(keptCopy(dir, FLOW)?.changed).toBe(false)
    expect(takeNext(dir, FLOW)).toBe('nothing-there')
  })

  it('goes on waiting as it was where a newer one cannot be laid at all', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    disk.stops = (step) => step === 'write'
    expect(keepNext(dir, FLOW, AGAIN, LATEST)).toBe(false)
    disk.stops = () => false
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed online' })
  })

  it('leaves one step back and no more: the previous copy from before goes when another file is taken', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    takeNext(dir, FLOW)
    expect(folderNow()).toMatchObject({ [`${HASH}.json`]: AGAIN, [`${HASH}.previous.json`]: CHANGED })
    expect(readdirSync(folder)).toHaveLength(4)
  })

  it('is taken also where the previous copy from before cannot be removed: that one lies there untold', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    disk.stops = (step) => step === 'remove'
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed again', previous: true })
  })

  it.each([
    ['a changed file', 'next', 'changed', takeNext],
    ['a previous copy', 'previous', 'previous', swapPrevious],
  ] as const)('offers %s no more once another hand has written over the file that this server put there', (_what, file, offered, bring) => {
    keepNext(dir, FLOW, CHANGED, LATER)
    if (file === 'previous') takeNext(dir, FLOW)
    writeFileSync(file === 'next' ? next : previous, AGAIN)
    expect(keptCopy(dir, FLOW)).toMatchObject({ [offered]: false })
    expect(bring(dir, FLOW)).toBe('nothing-there')
  })

  it.each([
    ['is kept whole', (): void => {}],
    ['lays its file and cannot write the small file', failSmall],
  ] as const)('offers and takes no file of an earlier copy once a new download of the address %s, whatever the small file is made to say', (_how, stop) => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    const { next: waited, previous: before } = smallSays() as Record<string, unknown>
    rmSync(copy)
    stop()
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    disk.stops = () => false
    writeFileSync(small, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN), next: waited, previous: before }))
    expect(keptCopy(dir, FLOW)).toMatchObject({ name: 'Linked flow', changed: false, previous: false })
    expect([takeNext(dir, FLOW), swapPrevious(dir, FLOW)]).toEqual(['nothing-there', 'nothing-there'])
  })

  /** What a path of the folder is called here: a file of the address by its ending, and a temporary name beside one by that ending and "aside". */
  const placeOf = (file: string): string =>
    path
      .basename(file)
      .replace(/^\.(.*)\.[0-9a-f]{12}\.tmp$/, '$1 aside')
      .replace(`${HASH}.`, '')
  /** Where a step stops: at a rename, counted from one, or at the small file. */
  type Stop = number | 'the small file is written' | 'the small file is laid'
  /** What else fails while a step is under way: nothing, every removal, or the look at the place of the previous copy. */
  const ALSO = ['nothing else fails', 'no file can be removed', 'the place of the previous copy cannot be looked at'] as const
  type Also = (typeof ALSO)[number]
  /** A step stops, and then the renames that would move a file back to one of the named places fail: once each, or every time. */
  function failThenMovingBack(stop: Stop, back: readonly string[], often: 'once' | 'every time', also: Also = 'nothing else fails'): void {
    let [renames, stopped] = [0, false]
    const failed = new Set<string>()
    disk.stops = (step, file) => {
      const to = placeOf(file)
      if (step === 'remove') return also === 'no file can be removed'
      if (step === 'look') return also === 'the place of the previous copy cannot be looked at' && to === 'previous.json'
      if (!stopped) {
        if (stop === 'the small file is written') stopped = step === 'write' && to === 'meta.json aside'
        else if (stop === 'the small file is laid') stopped = step === 'rename' && to === 'meta.json'
        else stopped = step === 'rename' && (renames += 1) === stop
        return stopped
      }
      if (step !== 'rename' || !back.includes(to) || (often === 'once' && failed.has(to))) return false
      failed.add(to)
      return true
    }
  }
  /** The copy, a changed file that waits and, where a case says so, a previous copy from an earlier update. */
  function keepBeside(earlier: boolean): void {
    keepNext(dir, FLOW, CHANGED, LATER)
    if (!earlier) return
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
  }
  /** The text of every file of the folder, whatever its name. */
  const textsNow = (): string[] => Object.values(folderNow()).sort()
  /**
   * The folder as a case holds it. Where no file can be removed, a small file that was written and could not be
   * laid stays under its temporary name beside the others: nothing reads it, and it is left out here.
   */
  const folderHeld = (also: Also): Record<string, string> =>
    Object.fromEntries(Object.entries(folderNow()).filter(([name]) => also !== 'no file can be removed' || placeOf(name) !== 'meta.json aside'))

  it('brings the copy home at one more try where an update cannot lay the small file and then cannot move the copy back at once', () => {
    keepBeside(true)
    const files = folderNow()
    failThenMovingBack('the small file is written', ['json aside'], 'once')
    expect(takeNext(dir, FLOW)).toBe('cannot-keep')
    disk.stops = () => false
    expect(folderNow()).toEqual(files)
  })

  it('writes nothing over the copy where an update cannot lay the small file and cannot move the copy back: it lies whole under the name of the previous copy', () => {
    keepBeside(true)
    const texts = textsNow()
    failThenMovingBack('the small file is written', ['json aside'], 'every time')
    expect(takeNext(dir, FLOW)).toBe('not-put-back')
    disk.stops = () => false
    expect(folderNow()).toMatchObject({ [`${HASH}.previous.json`]: CHANGED, [`${HASH}.next.json`]: AGAIN })
    expect(textsNow()).toEqual(texts)
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  /**
   * An update is four renames where an earlier previous copy lies there (the copy aside, the changed file into
   * its place, the earlier previous copy aside, the copy into the previous one's place), then the small file,
   * which is written and renamed. One step back is the same without the third rename.
   */
  it.each([
    ['update', 'the copy is moved aside', failRenames(1)],
    ['update', 'the changed file is moved into its place', failRenames(2)],
    ['update', 'the earlier previous copy is moved aside', failRenames(3)],
    ['update', "the copy is moved into the previous one's place", failRenames(4)],
    ['update', 'the small file is written', failSmall],
    ['update', 'the small file is laid', failRenames(5)],
    ['previous', 'the copy is moved aside', failRenames(1)],
    ['previous', 'the previous copy is moved into its place', failRenames(2)],
    ['previous', "the copy is moved into the previous one's place", failRenames(3)],
    ['previous', 'the small file is written', failSmall],
    ['previous', 'the small file is laid', failRenames(4)],
  ] as const)('leaves every file as it was where `%s` stops as %s', (word, _step, stop) => {
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, AGAIN, LATEST)
    const bring = word === 'update' ? takeNext : swapPrevious
    const [files, kept] = [folderNow(), keptCopy(dir, FLOW)]
    stop()
    expect(bring(dir, FLOW)).toBe('cannot-keep')
    disk.stops = () => false
    expect(folderNow()).toEqual(files)
    expect(keptCopy(dir, FLOW)).toEqual(kept)
    expect(bring(dir, FLOW)).toMatchObject({ name: word === 'update' ? 'Changed again' : 'Linked flow', previous: true })
  })

  /** The renames of an update and of one step back, each by the place it takes a file from: a put-back moves that file back there, the last first. */
  const ROADS = [
    { road: '`update` with an earlier previous copy', bring: takeNext, earlier: true, takenFrom: ['json', 'next.json', 'previous.json', 'json aside'] },
    { road: '`update` with no earlier previous copy', bring: takeNext, earlier: false, takenFrom: ['json', 'next.json', 'json aside'] },
    { road: '`previous`', bring: swapPrevious, earlier: true, takenFrom: ['json', 'previous.json', 'json aside'] },
  ] as const
  const everyChoiceOf = (all: readonly string[]): string[][] => all.reduce<string[][]>((choices, one) => [...choices, ...choices.map((choice) => [...choice, one])], [[]])
  /** Every step at which each road can stop, with every choice of the files that cannot be moved back then, once or every time; and each of them with what else fails. */
  const STOPS = ROADS.flatMap(({ takenFrom, ...road }) =>
    ([...takenFrom.map((_from, nth) => nth + 1), 'the small file is written', 'the small file is laid'] as const).flatMap((stop) => {
      const moved = takenFrom.slice(0, typeof stop === 'number' ? stop - 1 : takenFrom.length)
      const at = typeof stop === 'number' ? `rename ${stop}` : stop.replace('the small file is', 'the small file being')
      return everyChoiceOf(moved).flatMap((back) =>
        (back.length === 0 ? (['once'] as const) : (['once', 'every time'] as const)).flatMap((often) =>
          ALSO.map((also) => ({
            ...road,
            stop,
            back,
            often,
            also,
            told: `${road.road} stops at ${at}, and ${back.length === 0 ? 'every file can be moved back' : `no file can be moved back to ${back.join(' or ')} ${often === 'once' ? 'at once' : 'at all'}`}${also === 'nothing else fails' ? '' : `, and ${also}`}`,
          })),
        ),
      )
    }),
  )

  /** Rows of the table with their words first: a title then names its row whole. */
  const byWords = (rows: typeof STOPS) => rows.map((row) => [row.told, row] as const)
  /** A place that cannot be looked at stops a step before its first rename: what would fail after it is never reached. */
  const unseen = ({ also }: (typeof STOPS)[number]): boolean => also === 'the place of the previous copy cannot be looked at'
  /** One file that cannot be moved back at once goes back at the second try; of several, one may be tried for the first time only then. */
  const backAtTheSecondTry = ({ back, often }: (typeof STOPS)[number]): boolean => often === 'once' && back.length <= 1

  it.each(byWords(STOPS.filter((row) => !unseen(row) && backAtTheSecondTry(row))))('leaves every file as it was where %s', (_told, { bring, earlier, stop, back, often, also }) => {
    keepBeside(earlier)
    const [files, kept] = [folderNow(), keptCopy(dir, FLOW)]
    failThenMovingBack(stop, back, often, also)
    expect(bring(dir, FLOW)).toBe('cannot-keep')
    disk.stops = () => false
    expect(folderHeld(also)).toEqual(files)
    expect(keptCopy(dir, FLOW)).toEqual(kept)
  })

  it.each(byWords(STOPS.filter((row) => !unseen(row) && !backAtTheSecondTry(row))))('writes over no file, removes none and says what is so where %s', (_told, { bring, earlier, stop, back, often, also }) => {
    keepBeside(earlier)
    const [files, texts, copyText] = [folderNow(), textsNow(), readFileSync(copy, 'utf8')]
    failThenMovingBack(stop, back, often, also)
    const answer = bring(dir, FLOW)
    disk.stops = () => false
    const held = folderHeld(also)
    expect(Object.values(held).sort()).toEqual(texts)
    const copyLiesAt = Object.entries(held).filter(([, text]) => text === copyText).map(([name]) => placeOf(name))
    expect([['json'], ['previous.json'], ['json aside']]).toContainEqual(copyLiesAt)
    const asItWas = JSON.stringify(held) === JSON.stringify(files)
    expect([answer, often === 'every time' && asItWas]).toEqual([asItWas ? 'cannot-keep' : 'not-put-back', false])
  })

  it.each(byWords(STOPS.filter(unseen)))('moves nothing, whatever would fail after, where %s', (_told, { bring, earlier, stop, back, often, also }) => {
    keepBeside(earlier)
    const [files, kept] = [folderNow(), keptCopy(dir, FLOW)]
    failThenMovingBack(stop, back, often, also)
    // One step back reads the previous copy first: one that cannot be looked at is as if none lay there.
    expect(bring(dir, FLOW)).toBe(bring === takeNext ? 'cannot-keep' : 'nothing-there')
    disk.stops = () => false
    expect(folderNow()).toEqual(files)
    expect(keptCopy(dir, FLOW)).toEqual(kept)
  })

  it('moves nothing where a folder stands in the place of the previous copy', () => {
    keepNext(dir, FLOW, CHANGED, LATER)
    mkdirSync(previous)
    expect(takeNext(dir, FLOW)).toBe('cannot-keep')
    expect([readFileSync(copy, 'utf8'), readFileSync(next, 'utf8')]).toEqual([WRITTEN, CHANGED])
  })

  it('lays the copy onto no earlier previous copy that it cannot look at: where the small file cannot be written either, every file is as it was', () => {
    keepBeside(true)
    const files = folderNow()
    disk.stops = (step, file) => (step === 'look' && file === previous) || (step === 'write' && placeOf(file) === 'meta.json aside')
    expect(takeNext(dir, FLOW)).toBe('cannot-keep')
    disk.stops = () => false
    expect(folderNow()).toEqual(files)
  })

  it('removes only the previous copy that the small file told of: a copy that an update left under that name is still in the folder once a new download is updated', () => {
    keepBeside(false)
    failThenMovingBack('the small file is written', ['json aside'], 'every time')
    expect(takeNext(dir, FLOW)).toBe('not-put-back')
    disk.stops = () => false
    expect(folderNow()).toMatchObject({ [`${HASH}.previous.json`]: WRITTEN })
    keepCopy(dir, FLOW, AGAIN, LATEST)
    keepNext(dir, FLOW, CHANGED, LATER)
    expect(takeNext(dir, FLOW)).toMatchObject({ name: 'Changed online', previous: true })
    expect(folderNow()).toMatchObject({ [`${HASH}.json`]: CHANGED, [`${HASH}.previous.json`]: AGAIN })
    expect(textsNow()).toContain(WRITTEN)
  })
})

describe('a link in the place of the folder', () => {
  beforeEach(() => {
    const elsewhere = path.join(dir, 'elsewhere')
    mkdirSync(elsewhere)
    writeFileSync(path.join(elsewhere, `${HASH}.json`), WRITTEN)
    writeFileSync(path.join(elsewhere, `${HASH}.meta.json`), JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN) }))
    symlinkSync(elsewhere, folder)
  })

  it('is not read through', () => {
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('is not written through: the folder cannot keep a copy, and that is known before a download', () => {
    expect(noRoomFor(dir, FLOW)).toBe('cannot-keep')
    expect(keepCopy(dir, FLOW, serializeDocument(createDocument('Written through'), { compact: true }), FACTS)).toBe(false)
    expect(readFileSync(path.join(dir, 'elsewhere', `${HASH}.json`), 'utf8')).toBe(WRITTEN)
  })
})

describe('the room of the folder', () => {
  it('is made with the folder where there is none yet', () => {
    expect(noRoomFor(dir, FLOW)).toBeNull()
    expect(readdirSync(folder)).toEqual(['.gitignore'])
  })

  it('is none where a file stands in the place of the folder', () => {
    writeFileSync(folder, 'a file')
    expect(noRoomFor(dir, FLOW)).toBe('cannot-keep')
  })

  it.each([
    ['the copy', 'json'],
    ['its small file', 'meta.json'],
    ['a changed file that a check would lay', 'next.json'],
    ['the previous copy that an update would lay', 'previous.json'],
  ])('is none where a folder stands in the place of %s: that is known before anything is asked', (_what, ending) => {
    mkdirSync(path.join(folder, `${HASH}.${ending}`), { recursive: true })
    expect(noRoomFor(dir, FLOW)).toBe('cannot-keep')
  })

  it('is none where the folder cannot be written: that is known before a download', () => {
    mkdirSync(folder, { mode: 0o500 })
    try {
      expect(noRoomFor(dir, FLOW)).toBe('cannot-keep')
    } finally {
      chmodSync(folder, 0o700)
    }
  })

  it('is none in a folder of more names than the server ever lays there: they are not looked at one by one', () => {
    mkdirSync(folder)
    // One name of the folder is the file that keeps it out of git: the server lays it where it is not there.
    for (let nth = 1; nth < 10 * MOST_ADDRESSES; nth += 1) writeFileSync(path.join(folder, `name ${nth}`), '')
    expect(noRoomFor(dir, FLOW)).toBeNull()
    writeFileSync(path.join(folder, 'one name more'), '')
    expect(noRoomFor(dir, FLOW)).toBe('full')
  })

  it(`ends at ${MOST_ADDRESSES} addresses, for an address that is not among them`, () => {
    mkdirSync(folder)
    for (let nth = 1; nth < MOST_ADDRESSES; nth += 1) writeFileSync(path.join(folder, `${sha256Of(`address ${nth}`)}.meta.json`), '')
    expect(noRoomFor(dir, FLOW)).toBeNull()
    writeFileSync(path.join(folder, `${sha256Of('one more address')}.meta.json`), '')
    expect(noRoomFor(dir, FLOW)).toBe('full')
    rmSync(path.join(folder, `${sha256Of('one more address')}.meta.json`))
    writeFileSync(small, '')
    expect(noRoomFor(dir, FLOW)).toBeNull()
  })

  it('ends where one more file of the greatest weight would take the folder past its bound, whatever lies in it', () => {
    mkdirSync(folder)
    const something = path.join(folder, 'something else')
    // The file that keeps the folder out of git weighs in it: the server lays it where it is not there.
    const ignoreFile = Buffer.byteLength('*\n')
    truncateSync(writeAndName(something), MOST_FOLDER_BYTES - MOST_BYTES - ignoreFile)
    expect(noRoomFor(dir, FLOW)).toBeNull()
    truncateSync(something, MOST_FOLDER_BYTES - MOST_BYTES - ignoreFile + 1)
    expect(noRoomFor(dir, FLOW)).toBe('full')
  })
})

/** Lays an empty file and gives its path back. */
function writeAndName(file: string): string {
  writeFileSync(file, '')
  return file
}

describe('a text as a diagram', () => {
  it('is the diagram as the server writes it on one line, with its name', () => {
    const came = { ...(JSON.parse(WRITTEN) as Record<string, unknown>), name: 'Renamed by the host', wordOfTheHost: 'a field no diagram has' }
    const diagram = asDiagram(JSON.stringify(came, null, 2))
    expect(diagram).toEqual({ name: 'Renamed by the host', written: serializeDocument(parseDocument(came).doc, { compact: true }) })
  })

  it.each([
    ['a web page', '<!doctype html><title>a page</title>', 'not-json'],
    ['JSON that is no diagram', '{"other":"thing"}', 'not-a-diagram'],
    ['a diagram of a later Superglass', '{"format":"superglass","version":987654,"name":"later"}', 'newer'],
    ['nothing', '', 'empty'],
  ])('is none for %s, by the word of the validator', (_what, text, kind) => {
    expect(asDiagram(text)).toEqual({ not: kind })
  })
})

describe('forgetting what is kept of an address', () => {
  const CHANGED = serializeDocument(createDocument('Changed online'), { compact: true })
  const LATER: CopyFacts = { fetched: '2026-12-06T09:30:00.000Z', bytes: 4321, sha256: 'b'.repeat(64), etag: '"v8"' }
  const OTHER = { address: 'https://diagrams.example/other.json', host: 'diagrams.example' }
  const ENDINGS = ['meta.json', 'json', 'next.json', 'previous.json']
  const fileOf = (ending: string): string => path.join(folder, `${HASH}.${ending}`)
  const ofFlow = (): string[] => readdirSync(folder).filter((name) => name.startsWith(HASH))

  /** The copy of FLOW with the copy before it and a changed file that waits: all four files, laid by this server. */
  function keepAllFour(): void {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    keepNext(dir, FLOW, CHANGED, LATER)
    takeNext(dir, FLOW)
    keepNext(dir, FLOW, WRITTEN, { ...FACTS, fetched: '2026-12-07T09:30:00.000Z' })
    expect(ofFlow()).toHaveLength(4)
  }

  it('removes the copy, the changed file, the previous copy and the small file, and leaves another address as it lay', () => {
    keepCopy(dir, OTHER, WRITTEN, FACTS)
    const others = readdirSync(folder)
    const lay = others.map((name) => readFileSync(path.join(folder, name), 'utf8'))
    keepAllFour()
    expect(forgetCopy(dir, FLOW)).toBe('forgotten')
    expect(readdirSync(folder)).toEqual(others)
    expect(others.map((name) => readFileSync(path.join(folder, name), 'utf8'))).toEqual(lay)
    expect(keptCopy(dir, FLOW)).toBeNull()
    expect(keptCopy(dir, OTHER)?.fetchedHere).toBe(true)
  })

  it('removes the small file first: from the first step on no copy is told of', () => {
    keepAllFour()
    const removed: string[] = []
    disk.stops = (step, file) => {
      if (step === 'remove') removed.push(path.basename(file))
      return false
    }
    forgetCopy(dir, FLOW)
    expect(removed).toEqual(ENDINGS.map((ending) => `${HASH}.${ending}`))
  })

  it('says that no copy is kept where nothing lies under any of the four names, and where there is no folder', () => {
    expect(forgetCopy(dir, FLOW)).toBe('no-copy')
    expect(existsSync(folder)).toBe(false)
    keepCopy(dir, OTHER, WRITTEN, FACTS)
    expect(forgetCopy(dir, FLOW)).toBe('no-copy')
    expect(keptCopy(dir, OTHER)).not.toBeNull()
  })

  it('removes what lies under the four names also where the small file does not tell of it, or where it reads as no copy', () => {
    plant(WRITTEN.slice(0, 40))
    writeFileSync(fileOf('next.json'), CHANGED)
    writeFileSync(fileOf('previous.json'), 'no diagram')
    expect(forgetCopy(dir, FLOW)).toBe('forgotten')
    expect(ofFlow()).toEqual([])
  })

  it.each(ENDINGS)('takes a link under the name that ends .%s for itself: what it leads to is neither removed nor read', (ending) => {
    const outside = path.join(dir, 'outside.json')
    writeFileSync(outside, WRITTEN)
    plant(WRITTEN)
    rmSync(fileOf(ending), { force: true })
    symlinkSync(outside, fileOf(ending))
    expect(forgetCopy(dir, FLOW)).toBe('forgotten')
    expect(ofFlow()).toEqual([])
    expect(readFileSync(outside, 'utf8')).toBe(WRITTEN)
  })

  it('leaves a folder that stands under one of the names, and says that not everything was removed', () => {
    plant(WRITTEN)
    mkdirSync(fileOf('next.json'))
    writeFileSync(path.join(fileOf('next.json'), 'inside'), 'stays')
    expect(forgetCopy(dir, FLOW)).toBe('not-removed')
    expect(ofFlow()).toEqual([`${HASH}.next.json`])
    expect(readdirSync(fileOf('next.json'))).toEqual(['inside'])
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('says that not everything was removed where a file cannot be removed', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    disk.stops = (step, file) => step === 'remove' && file === copy
    expect(forgetCopy(dir, FLOW)).toBe('not-removed')
    expect(ofFlow()).toEqual([`${HASH}.json`])
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('removes nothing through a link that stands in the place of the folder', () => {
    const elsewhere = path.join(dir, 'elsewhere')
    mkdirSync(elsewhere)
    for (const ending of ENDINGS) writeFileSync(path.join(elsewhere, `${HASH}.${ending}`), 'of another place')
    symlinkSync(elsewhere, folder)
    expect(forgetCopy(dir, FLOW)).toBe('no-copy')
    expect(readdirSync(elsewhere)).toHaveLength(4)
  })

  it('forgets what this running server remembers of the files: the same files laid there again are nobody’s download, and no previous copy is offered', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    keepNext(dir, FLOW, CHANGED, LATER)
    expect(takeNext(dir, FLOW)).toMatchObject({ fetchedHere: true, previous: true })
    const lay = ofFlow().map((name) => [name, readFileSync(path.join(folder, name), 'utf8')] as const)
    expect(forgetCopy(dir, FLOW)).toBe('forgotten')
    for (const [name, text] of lay) writeFileSync(path.join(folder, name), text)
    expect(keptCopy(dir, FLOW)).toMatchObject({ fetchedHere: false, previous: false })
  })
})

describe('the list of the copies that the folder keeps', () => {
  /** The hash that names the files of a copy that came with the folder: the SHA-256 of some address that nobody here knows. */
  const hashOf = (n: number): string => sha256Of(`an address that nobody here knows ${n}`)
  const smallText = (host: string, more: Record<string, unknown> = {}): string => JSON.stringify({ version: 1, host, ...FACTS, written: sha256Of(WRITTEN), ...more })
  /** The two files of a copy as they come with a workspace from somebody else. */
  function lay(hash: string, small: string = smallText(FLOW.host)): void {
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, `${hash}.json`), WRITTEN)
    writeFileSync(path.join(folder, `${hash}.meta.json`), small)
  }
  /** What the files whose names begin with a hash weigh together. */
  const weightOf = (hash: string): number => readdirSync(folder).filter((name) => name.startsWith(hash)).reduce((sum, name) => sum + lstatSync(path.join(folder, name)).size, 0)
  /** Every name of the folder with what lies under it, to the byte. */
  const asItLies = (): Array<[string, string]> => readdirSync(folder).sort().map((name) => [name, readFileSync(path.join(folder, name), 'utf8')])
  const NOTHING = { copies: [], more: false }

  it('says of each copy the hash that names its files, its host, when it was downloaded, what its files weigh and whether this server downloaded it, and nothing else', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    lay(hashOf(1), smallText('other.example', { fetched: '2026-11-30T08:00:00.000Z' }))
    writeFileSync(path.join(folder, `${hashOf(1)}.previous.json`), 'ten bytes.')
    const { copies, more } = listCopies(dir)
    expect(more).toBe(false)
    expect(copies).toHaveLength(2)
    expect(copies).toEqual(
      expect.arrayContaining([
        { hash: HASH, host: 'diagrams.example', fetched: FACTS.fetched, bytes: weightOf(HASH), fetchedHere: true },
        { hash: hashOf(1), host: 'other.example', fetched: '2026-11-30T08:00:00.000Z', bytes: weightOf(hashOf(1)), fetchedHere: false },
      ]),
    )
    expect(JSON.stringify(copies)).not.toMatch(/private-plans|Linked flow|token|v7/)
  })

  it('lists nothing and makes nothing where the workspace has no such folder, or a link stands in its place', () => {
    expect(listCopies(dir)).toEqual(NOTHING)
    expect(existsSync(folder)).toBe(false)
    const elsewhere = path.join(dir, 'elsewhere')
    mkdirSync(elsewhere)
    writeFileSync(path.join(elsewhere, `${HASH}.json`), WRITTEN)
    writeFileSync(path.join(elsewhere, `${HASH}.meta.json`), smallText(FLOW.host))
    symlinkSync(elsewhere, folder)
    expect(listCopies(dir)).toEqual(NOTHING)
    expect(readdirSync(elsewhere)).toHaveLength(2)
  })

  it('leaves the folder as it lay, to the byte, and what this running server remembers of its own download', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    lay(hashOf(1))
    const before = asItLies()
    listCopies(dir)
    listCopies(dir)
    expect(asItLies()).toEqual(before)
    expect(keptCopy(dir, FLOW)).toMatchObject({ fetchedHere: true })
  })

  it('opens no diagram: a copy whose diagram is a pipe is a row at once, and a pipe or a link under one of its names weighs nothing', () => {
    const outside = path.join(dir, 'outside.json')
    writeFileSync(outside, WRITTEN)
    mkdirSync(folder)
    writeFileSync(path.join(folder, `${hashOf(1)}.meta.json`), smallText(FLOW.host))
    execFileSync('mkfifo', [path.join(folder, `${hashOf(1)}.json`)])
    symlinkSync(outside, path.join(folder, `${hashOf(1)}.next.json`))
    expect(listCopies(dir).copies).toEqual([{ hash: hashOf(1), host: FLOW.host, fetched: FACTS.fetched, bytes: smallText(FLOW.host).length, fetchedHere: false }])
  })

  it.each([
    ['is of another version', smallText(FLOW.host, { version: 2 })],
    ['weighs more than 4,096 bytes', smallText(FLOW.host, { more: 'x'.repeat(4096) })],
    ['is no JSON', 'host=diagrams.example'],
    ['names a time that is not written as the server writes one', smallText(FLOW.host, { fetched: 'yesterday' })],
    ['names no host', smallText(FLOW.host, { host: 7 })],
    ['names this computer for its host', smallText('localhost')],
    ['names a host in capital letters', smallText('Diagrams.Example')],
    ['names markup for its host', smallText(`${String.fromCodePoint(60)}b${String.fromCodePoint(62)}.example`)],
    ['names a host with a mark that turns the direction of the text', smallText(`a${String.fromCodePoint(0x202e)}b.example`)],
    ['names a host of 300 letters', smallText(`${'a'.repeat(300)}.example`)],
  ])('has no row for a copy whose small file %s', (_what, small) => {
    lay(hashOf(1), small)
    lay(hashOf(2))
    expect(listCopies(dir).copies.map((row) => row.hash)).toEqual([hashOf(2)])
  })

  it('has no row for a small file that is a link or a pipe, and does not wait for the pipe', () => {
    const outside = path.join(dir, 'outside.meta.json')
    writeFileSync(outside, smallText(FLOW.host))
    mkdirSync(folder)
    symlinkSync(outside, path.join(folder, `${hashOf(1)}.meta.json`))
    execFileSync('mkfifo', [path.join(folder, `${hashOf(2)}.meta.json`)])
    expect(listCopies(dir)).toEqual(NOTHING)
  })

  it(`answers ${MOST_ADDRESSES} rows at the most, and says that the folder holds more`, () => {
    for (let n = 0; n < MOST_ADDRESSES; n += 1) lay(hashOf(n))
    expect(listCopies(dir)).toMatchObject({ more: false })
    expect(listCopies(dir).copies).toHaveLength(MOST_ADDRESSES)
    lay(hashOf(MOST_ADDRESSES))
    expect(listCopies(dir).more).toBe(true)
    expect(listCopies(dir).copies).toHaveLength(MOST_ADDRESSES)
  })

  it('looks at 2,000 names of the folder at the most, and says that the folder holds more', () => {
    mkdirSync(folder)
    for (let n = 0; n < 2000; n += 1) writeFileSync(path.join(folder, `other-${n}.txt`), '')
    expect(listCopies(dir)).toEqual(NOTHING)
    writeFileSync(path.join(folder, 'other-2000.txt'), '')
    expect(listCopies(dir).more).toBe(true)
  })

  it(`answers the first ${MOST_ADDRESSES} small files by name, in that order, where the folder holds one more`, () => {
    const hashes = Array.from({ length: MOST_ADDRESSES + 1 }, (_, n) => hashOf(n))
    for (const hash of hashes) lay(hash)
    expect(listCopies(dir).copies.map((row) => row.hash)).toEqual([...hashes].sort().slice(0, MOST_ADDRESSES))
  })

  it('has no row for a small file that bears a second name outside the folder, and never opens it', () => {
    const outside = path.join(dir, 'outside.meta.json')
    writeFileSync(outside, smallText('elsewhere.example'))
    lay(hashOf(1))
    const second = path.join(folder, `${hashOf(2)}.meta.json`)
    linkSync(outside, second)
    let opens = 0
    disk.stops = (step, file) => {
      if (step === 'open' && file === second) opens += 1
      return false
    }
    expect(listCopies(dir).copies.map((row) => [row.hash, row.host])).toEqual([[hashOf(1), FLOW.host]])
    expect(opens).toBe(0)
  })

  /** The first time that it is called: the folder is put aside and a link stands in its place, to a folder outside the workspace that holds a valid copy of another host under each of the same names. */
  function tradeForOutside(hashes: readonly string[]): () => void {
    const outside = path.join(dir, 'outside')
    mkdirSync(outside)
    for (const hash of hashes) writeFileSync(path.join(outside, `${hash}.meta.json`), smallText('elsewhere.example'))
    let traded = false
    return () => {
      if (traded) return
      traded = true
      renameSync(folder, path.join(dir, 'put aside'))
      symlinkSync(outside, folder)
    }
  }

  it.each([
    ['between the first look and the reading of the names', 1, (step: Step, file: string): boolean => step === 'open' && file === folder],
    ['between the names and the first small file', 1, (step: Step, file: string, sorted: readonly string[]): boolean => step === 'look' && file === path.join(folder, `${sorted[0]}.meta.json`)],
    ['after the hundredth small file of 150', 150, (step: Step, file: string, sorted: readonly string[]): boolean => step === 'look' && file === path.join(folder, `${sorted[100]}.meta.json`)],
  ])('answers no copies where a link to a folder outside comes to stand in the place of the folder %s', (_when, copies, isTheMoment) => {
    const sorted = Array.from({ length: copies }, (_, n) => hashOf(n)).sort()
    for (const hash of sorted) lay(hash)
    const trade = tradeForOutside(sorted)
    disk.stops = (step, file) => {
      if (isTheMoment(step, file, sorted)) trade()
      return false
    }
    expect(listCopies(dir)).toEqual(NOTHING)
    expect(lstatSync(folder).isSymbolicLink()).toBe(true)
  })

  it('looks at a folder that stands still once at first, once after its names and once after each small file', () => {
    for (let n = 0; n < 150; n += 1) lay(hashOf(n))
    let looks = 0
    disk.stops = (step, file) => {
      if (step === 'look' && file === folder) looks += 1
      return false
    }
    expect(listCopies(dir).copies).toHaveLength(150)
    expect(looks).toBe(152)
  })
})

describe('the names of the folder that are read', () => {
  const MOST_NAMES = 10 * MOST_ADDRESSES
  /** How many names a call asks of the folder, once it holds so many empty files. */
  function namesAskedBy(call: () => unknown): number {
    let asked = 0
    disk.stops = (step) => {
      if (step === 'name') asked += 1
      return false
    }
    call()
    return asked
  }

  it('are 2,001 at the most in a folder of 30,000 names, for the list and for the room of a download', () => {
    mkdirSync(folder)
    for (let n = 0; n < 30_000; n += 1) writeFileSync(path.join(folder, `other-${n}.txt`), '')
    expect(namesAskedBy(() => expect(listCopies(dir)).toEqual({ copies: [], more: true }))).toBe(MOST_NAMES + 1)
    expect(namesAskedBy(() => expect(noRoomFor(dir, FLOW)).toBe('full'))).toBe(MOST_NAMES + 1)
  })

  it('are read from a folder that is closed again, also where the reading fails at the third name', () => {
    mkdirSync(folder)
    for (let n = 0; n < 5; n += 1) writeFileSync(path.join(folder, `other-${n}.txt`), '')
    listCopies(dir)
    noRoomFor(dir, FLOW)
    expect(disk.folders).toEqual({ opened: 2, closed: 2 })
    for (const call of [() => expect(listCopies(dir)).toEqual({ copies: [], more: false }), () => expect(noRoomFor(dir, FLOW)).toBe('cannot-keep')]) {
      let asked = 0
      disk.stops = (step) => step === 'name' && (asked += 1) === 3
      call()
      expect(asked).toBe(3)
    }
    expect(disk.folders).toEqual({ opened: 4, closed: 4 })
  })

  it('are none where the folder cannot be read: the list is empty', () => {
    mkdirSync(folder, { mode: 0o300 })
    try {
      expect(listCopies(dir)).toEqual({ copies: [], more: false })
      expect(disk.folders).toEqual({ opened: 0, closed: 0 })
    } finally {
      chmodSync(folder, 0o700)
    }
  })
})

describe('a file that bears a second name', () => {
  const CHANGED = serializeDocument(createDocument('Changed online'), { compact: true })
  const LATER: CopyFacts = { fetched: '2026-12-06T09:30:00.000Z', bytes: 4321, sha256: 'b'.repeat(64), etag: '"v8"' }
  const namesOfEach = (): number[] => readdirSync(folder).map((name) => lstatSync(path.join(folder, name)).nlink)

  it('is no copy where the diagram is a second name of a diagram outside the folder', () => {
    const outside = path.join(dir, 'outside.superglass.json')
    writeFileSync(outside, WRITTEN)
    mkdirSync(folder)
    linkSync(outside, copy)
    writeFileSync(small, JSON.stringify({ version: 1, host: FLOW.host, ...FACTS, written: sha256Of(WRITTEN) }))
    expect(keptCopy(dir, FLOW)).toBeNull()
  })

  it('is never what the server leaves: every file of a download, a check and an update bears one name and reads back', () => {
    keepCopy(dir, FLOW, WRITTEN, FACTS)
    expect(namesOfEach()).toEqual([1, 1, 1])
    keepNext(dir, FLOW, CHANGED, LATER)
    expect(namesOfEach()).toEqual([1, 1, 1, 1])
    expect(takeNext(dir, FLOW)).toMatchObject({ written: CHANGED, previous: true })
    expect(namesOfEach()).toEqual([1, 1, 1, 1])
    expect(swapPrevious(dir, FLOW)).toMatchObject({ written: WRITTEN })
    expect(namesOfEach()).toEqual([1, 1, 1, 1])
    expect(keptCopy(dir, FLOW)).toMatchObject({ written: WRITTEN, name: 'Linked flow' })
  })
})
