import type { ServerResponse } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { readPackAddresses } from '../../src/extend/packs/source'
import type { PackDownload } from '../../src/extend/packs/source'
import { TECH } from '../../src/name.mjs'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { MOST_BYTES } from '../outside'
import type { OutsideAnswer } from '../outside'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { addressOf, lookAtAddress, namedIn, TOP } from './lookAddress'
import type { AddressLook } from './lookAddress'
import { HELLO } from './testing/laid'
import { treeOf } from './testing/trees'

/**
 * A look at the folders of a repository by their addresses: the one request goes through the way out, to a stand-in
 * for the internet (../outsideStandIn.ts). No case here reaches a network.
 */

const outside = vi.hoisted(() => ({ parts: {}, handed: [] as unknown[][], answers: null as unknown }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return {
    ...real,
    getOutside: (...handed: Parameters<typeof real.getOutside>) => {
      outside.handed.push(handed)
      const answer = outside.answers as OutsideAnswer | null
      return answer ? { answer: Promise.resolve(answer), over: Promise.resolve(), free: Promise.resolve() } : real.getOutside(handed[0], handed[1], outside.parts, handed[3])
    },
  }
})

const HOST = 'codeload.github.com'
const OTHER_COMMIT = 'f'.repeat(40)
const never = new AbortController().signal
let standIn: StandIn
let zip: Buffer

beforeAll(async () => {
  standIn = await startStandIn()
  outside.parts = standIn.parts
  zip = Buffer.from(await (await repositoryZip({ uml: treeOf(HELLO), notes: { 'read.txt': 'nothing of a pack' } })).arrayBuffer())
})

afterAll(() => standIn.close())

beforeEach(() => {
  standIn.reset()
  outside.handed.length = 0
  outside.answers = null
  serve(200, { 'content-type': 'application/zip' }, zip)
})

function serve(status: number, headers: Record<string, string>, body: string | Buffer = ''): void {
  standIn.answerWith((_asked, response) => {
    response.writeHead(status, headers)
    response.end(body)
  })
}

/** The addresses of folders of one repository, or of the repository itself, as the reader of addresses answers them. */
function asked(typed: readonly string[]): PackDownload {
  const download = readPackAddresses(typed)
  if ('refused' in download) throw new Error('not the addresses of folders of one repository')
  return download
}

const look = (...typed: string[]) => lookAtAddress(asked(typed.length > 0 ? typed : ['octo/shapes/uml@main']), never)

describe('lookAtAddress', () => {
  it('asks the host of the zip once, through the way out, and hands back the commit and the look of the folder', async () => {
    const answer = await look()
    if ('refused' in answer) throw new Error(answer.said)
    expect(answer.commit).toBe(COMMIT)
    expect(answer.looks.map(({ packs }) => packs.map((pack) => [pack.row.id, pack.card.name, pack.folder]))).toEqual([[['uml', 'Hello pack', null]]])

    expect(standIn.lookedUp).toEqual([HOST])
    expect(standIn.dialled).toHaveLength(1)
    expect(standIn.got).toEqual([{ path: '/octo/shapes/zip/main', headers: { host: HOST, accept: 'application/zip, application/octet-stream, */*', 'accept-encoding': 'identity', 'user-agent': TECH.word, connection: 'close' } }])
    // What the way out is handed: the address that the reader wrote, a signal, no parts, and that a zip is wanted.
    expect(outside.handed).toEqual([[{ address: `https://${HOST}/octo/shapes/zip/main`, host: HOST }, never, undefined, 'zip']])
  })

  it('asks for the branch that GitHub shows first where the address names none', async () => {
    expect('refused' in (await look('octo/shapes/uml'))).toBe(false)
    expect(standIn.got.map((got) => got.path)).toEqual(['/octo/shapes/zip/HEAD'])
  })

  const WHERE_A_SLASH = 'Where the name of a branch has a slash in it, write owner/repo/folder@branch.'
  const NOT_REACHED = 'GitHub was not reached, or did not answer whole within 60 seconds. Check your connection and try again.'
  const SECRET = 'https://elsewhere.example/secret-place'
  const PAGE = '<!doctype html><title>Sign in to see-this-body</title>'

  it.each<[string, () => void, string, string, number]>([
    ['a name that is not found', () => standIn.leadsTo(new Error('ENOTFOUND')), 'not-reached', NOT_REACHED, 0],
    ['a name that leads into the network of this computer', () => standIn.leadsTo(['10.0.0.7']), 'not-public', `On this network the name ${HOST} does not lead to GitHub, so nothing was asked. Try again on another network.`, 0],
    ['no such repository or branch', () => serve(404, { 'content-type': 'text/plain' }, '404: Not Found'), 'not-found', `GitHub has no public repository octo/shapes with a branch, a tag or a commit main. Check the spelling; a private repository cannot be downloaded. ${WHERE_A_SLASH}`, 1],
    ['a host that was asked too often (403)', () => serve(403, {}, PAGE), 'host-said', 'GitHub did not hand the file over (status 403). It does so when it is asked too often: wait a few minutes and try again.', 1],
    ['a host that was asked too often (429)', () => serve(429, { 'retry-after': '77' }, PAGE), 'host-said', 'GitHub did not hand the file over (status 429). It does so when it is asked too often: wait a few minutes and try again.', 1],
    ['another status', () => serve(503, {}, PAGE), 'host-said', 'GitHub answered with status 503 and no zip file. Try again later.', 1],
    ['a redirect', () => serve(302, { location: SECRET }), 'sends-on', 'GitHub sent the request on to another address, and that is never followed. The repository may have moved: open it in a browser and copy its address from there.', 1],
    ['a web page', () => serve(200, { 'content-type': 'text/html; charset=utf-8' }, PAGE), 'wrong-type', 'What GitHub sent is not a zip file, so nothing of it was read.', 1],
    ['the zip served as JSON', () => serve(200, { 'content-type': 'application/json' }, zip), 'wrong-type', 'What GitHub sent is not a zip file, so nothing of it was read.', 1],
    ['a zip that the host packed', () => serve(200, { 'content-type': 'application/zip', 'content-encoding': 'gzip' }, zip), 'packed', 'GitHub sent the file packed a second time, which is not read. Try again.', 1],
    ['a body whose length says more than 10 MB', () => serve(200, { 'content-type': 'application/zip' }, Buffer.alloc(MOST_BYTES + 1)), 'too-large', ARCHIVE_SAYS['too-large'], 1],
    ['a body of 10 MB and one byte with no word of its length', () => standIn.answerWith((_asked, response) => drip(response, MOST_BYTES + 1)), 'too-large', ARCHIVE_SAYS['too-large'], 1],
    ['a body in crumbs', () => { outside.answers = { came: 'too-many-pieces' } }, 'too-many-pieces', 'GitHub sent the file in too many small pieces, so the download was stopped. Try again.', 0],
    ['bytes that are no zip', () => serve(200, { 'content-type': 'application/zip' }, PAGE), 'not-a-zip', ARCHIVE_SAYS['not-a-zip'], 1],
  ])('says of %s why nothing was looked at, in one sentence that holds nothing the host sent, and asks no second time', async (_, answers, refused, said, requests) => {
    answers()
    expect(await look()).toEqual({ refused, said })
    expect(standIn.got).toHaveLength(requests)
    expect(outside.handed).toHaveLength(1)
    for (const sent of ['elsewhere', 'secret', 'see-this-body', '77']) expect(said).not.toContain(sent)
  })

  it('says that a body past 10 MB is too large in the sentence of the zip reader, with the figure that the way out holds', () => {
    expect(ARCHIVE_SAYS['too-large']).toContain(`${MOST_BYTES / (1024 * 1024)} MB`)
  })

  it('says of a repository with no branch named that GitHub has no such repository', async () => {
    serve(404, {}, '404: Not Found')
    expect(await look('octo/shapes/uml')).toEqual({ refused: 'not-found', said: `GitHub has no public repository octo/shapes. Check the spelling; a private repository cannot be downloaded. ${WHERE_A_SLASH}` })
  })

  it('says of a zip that does not say its commit what the zip reader says', async () => {
    serve(200, { 'content-type': 'application/zip' }, Buffer.from(await (await repositoryZip({ uml: treeOf(HELLO) }, 'no commit')).arrayBuffer()))
    expect(await look()).toEqual({ refused: 'no-commit', said: ARCHIVE_SAYS['no-commit'] })
  })

  it('says that the repository has no such folder, with the branch and how a branch with a slash is written', async () => {
    expect(await look('octo/shapes/not-there@main')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folder "not-there" at main. Check the folder's name on GitHub. ${WHERE_A_SLASH}` })
    expect(await look('https://github.com/octo/shapes/tree/feature/packs/uml')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folder "packs/uml" at feature. Check the folder's name on GitHub. ${WHERE_A_SLASH}` })
    expect(await look('octo/shapes/deep/er')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folder "deep/er". Check the folder's name on GitHub. ${WHERE_A_SLASH}` })
  })

  it('takes the zip of the commit that the address names, and refuses the zip of any other before it is looked at', async () => {
    const named = await look(`octo/shapes/uml@${COMMIT.toUpperCase()}`)
    expect('refused' in named ? named.said : named.commit).toBe(COMMIT)
    expect(await look(`octo/shapes/uml@${OTHER_COMMIT}`)).toEqual({ refused: 'other-commit', said: `GitHub sent the commit ${COMMIT}, not the commit ${OTHER_COMMIT} that the address names, so nothing was installed.` })
    // A folder that is not there is not said of a zip that is another commit's.
    expect(await look(`octo/shapes/not-there@${OTHER_COMMIT}`)).toMatchObject({ refused: 'other-commit' })
  })

  it('holds the two commits equal as whole texts: a commit of 64 digits that begins with the 40 named is another', async () => {
    const longer = `${COMMIT}${'0'.repeat(24)}`
    serve(200, { 'content-type': 'application/zip' }, Buffer.from(await (await repositoryZip({ uml: treeOf(HELLO) }, longer)).arrayBuffer()))
    expect(await look(`octo/shapes/uml@${COMMIT}`)).toMatchObject({ refused: 'other-commit' })
    const unnamed = await look('octo/shapes/uml')
    expect('refused' in unnamed ? unnamed.said : unnamed.commit).toBe(longer)
  })

  const serveZip = async (holds: Held): Promise<void> => serve(200, { 'content-type': 'application/zip' }, Buffer.from(await (await repositoryZip(holds)).arrayBuffer()))
  const packsOf = (answer: AddressLook): unknown => ('refused' in answer ? answer : answer.looks.map(({ several, packs }) => [several, packs.map((pack) => pack.row.id)]))

  it('looks at the top of a repository where the addresses name no folder, alone or beside a folder of it: one look of the folders that hold a pack file, with one request', async () => {
    await serveZip({ uml: treeOf(HELLO), packs: { bpmn: treeOf(HELLO) }, docs: { 'a.txt': 'a page' } })
    for (const typed of [['octo/shapes@main'], ['https://github.com/octo/shapes/tree/main'], ['octo/shapes/uml@main', 'octo/shapes@main']]) expect(packsOf(await look(...typed)), typed.join(' ')).toEqual([[true, ['bpmn', 'uml']]])
    expect([standIn.dialled.length, standIn.got.map((got) => got.path), outside.handed.length]).toEqual([3, Array.from({ length: 3 }, () => '/octo/shapes/zip/main'), 3])
  })

  it('takes a repository with a pack file at its top as one pack, under the id that its name gives, and says where the name gives none', async () => {
    await serveZip({ ...treeOf(HELLO), uml: treeOf(HELLO) })
    expect(packsOf(await look('octo/My.Icons_2'))).toEqual([[false, ['my-icons-2']]])
    expect(await look('octo/_x')).toEqual({ refused: 'no-id', said: 'The repository octo/_x is one pack and would be installed under its own name, but the id of a pack begins with a letter or a digit, so nothing was installed.' })
  })

  it('says of a repository that holds no pack where one is looked for, and how a folder is written', async () => {
    await serveZip({ 'README.md': 'a page', src: { 'a.svg': '<svg/>' }, more: { deep: treeOf(HELLO) } })
    expect(await look('octo/shapes@main')).toEqual({ refused: 'no-pack', said: 'The repository octo/shapes holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack\'s folder, octo/shapes/<folder>@main.' })
  })

  it('writes the address of a top with no folder, so that the reader of addresses reads it back as the top at that commit', () => {
    const top = asked(['octo/shapes@main'])
    expect([namedIn(top), addressOf(top, TOP), addressOf(asked(['octo/shapes']), TOP), addressOf(top, 'uml')]).toEqual([[''], 'octo/shapes@main', 'octo/shapes', 'octo/shapes/uml@main'])
    expect(readPackAddresses([addressOf({ ...top, ref: COMMIT }, TOP)])).toMatchObject({ owner: 'octo', repo: 'shapes', folders: [], refIs: 'commit', ref: COMMIT })
    expect(namedIn(asked(['octo/shapes/uml', 'octo/shapes/er']))).toEqual(['uml', 'er'])
  })

  it('looks at every folder that was named with one request for one zip, and answers in the order they were named', async () => {
    serve(200, { 'content-type': 'application/zip' }, Buffer.from(await (await repositoryZip({ uml: treeOf(HELLO), bpmn: treeOf(HELLO), sets: { er: treeOf(HELLO) } })).arrayBuffer()))
    const answer = await look('octo/shapes/sets@main', 'octo/shapes/uml@main', 'octo/shapes/bpmn@main', 'octo/shapes/uml@main')
    if ('refused' in answer) throw new Error(answer.said)
    expect(answer.commit).toBe(COMMIT)
    expect(answer.looks.map(({ several, packs }) => [several, packs.map((pack) => pack.row.id)])).toEqual([[true, ['er']], [false, ['uml']], [false, ['bpmn']]])
    expect([standIn.dialled.length, standIn.got.map((got) => got.path), outside.handed.length]).toEqual([1, ['/octo/shapes/zip/main'], 1])
  })

  it('names every folder that the repository does not have and looks at none of the others', async () => {
    const WHERE_A_SLASH = 'Where the name of a branch has a slash in it, write owner/repo/folder@branch.'
    expect(await look('octo/shapes/uml@main', 'octo/shapes/x@main')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folder "x" at main. Check the folder's name on GitHub. ${WHERE_A_SLASH}` })
    expect(await look('octo/shapes/x', 'octo/shapes/uml', 'octo/shapes/deep/y')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folders "x" and "deep/y". Check the folders' names on GitHub. ${WHERE_A_SLASH}` })
    expect(await look('octo/shapes/x@main', 'octo/shapes/y@main', 'octo/shapes/z@main')).toEqual({ refused: 'missing', said: `The repository octo/shapes has no folders "x", "y" and "z" at main. Check the folders' names on GitHub. ${WHERE_A_SLASH}` })
    expect(outside.handed).toHaveLength(3)
  })
})

/** A body of so many bytes with no word of its length, in pieces of 64 KB. */
function drip(response: ServerResponse, bytes: number): void {
  response.writeHead(200, { 'content-type': 'application/zip' })
  const piece = Buffer.alloc(64 * 1024)
  for (let sent = 0; sent < bytes; sent += piece.length) response.write(piece)
  response.end()
}
