import { describe, expect, it } from 'vitest'
import { unitsLookedAt } from '../../art/testing/lookedAt'
import { unitsAsked } from '../../fromFile/testing/asked'
import { SHIPPED_PACKS } from '../../model/defaults'
import { canNameShapes } from '../../packs/id'
import { show } from '../../api/fields'
import { LOOK_LIMITS } from '../../../server/packInstall/look'
import { ADDRESS_MOST, ADDRESS_SAYS, ADDRESSES_MOST, folderOf, readPackAddresses, readPackSource, refusalSaid, remoteOf, SOURCE_MOST, SOURCE_SAYS, sourceSaid } from './source'
import type { AddressRule, PackDownload, PackSource, SourceRule } from './source'

const ACME: PackSource = { host: 'github.com', owner: 'acme', repo: 'icons', ref: null, refIs: 'none' }
const COMMIT = '1a2b3c4d'.repeat(5)

/** The source an address names; a refusal fails the case with its rule. */
function taken(typed: string): PackSource {
  const read = readPackSource(typed)
  if ('refused' in read) throw new Error(`${typed} was refused: ${read.refused}`)
  return read
}

/** The rule that refuses an address; null where it is taken. */
function refusedBy(typed: string): SourceRule | null {
  const read = readPackSource(typed)
  return 'refused' in read ? read.refused : null
}

function expectRefused(table: readonly (readonly [string, SourceRule])[]): void {
  for (const [typed, rule] of table) expect(refusedBy(typed), typed).toBe(rule)
}

describe('the address of a pack\'s repository, read by its text', () => {
  it('takes owner/repo, and the address a browser shows, as the same source', () => {
    for (const typed of ['acme/icons', 'https://github.com/acme/icons', 'github.com/acme/icons', 'HTTPS://GitHub.com/acme/icons']) {
      expect(readPackSource(typed), typed).toEqual(ACME)
    }
    expect(taken('https://github.com/Acme/My.Icons_2')).toEqual({ ...ACME, owner: 'Acme', repo: 'My.Icons_2' })
  })

  it('takes a tag, a branch or a commit\'s 40 digits after @, and says which it is', () => {
    expect(taken('acme/icons@v1.0')).toEqual({ ...ACME, ref: 'v1.0', refIs: 'name' })
    expect(taken('https://github.com/acme/icons@release/2026-12')).toEqual({ ...ACME, ref: 'release/2026-12', refIs: 'name' })
    expect(taken('acme/icons@@scope/pack@1.2.3+build')).toEqual({ ...ACME, ref: '@scope/pack@1.2.3+build', refIs: 'name' })
    expect(taken(`acme/icons@${COMMIT}`)).toEqual({ ...ACME, ref: COMMIT, refIs: 'commit' })
    expect(taken(`github.com/acme/icons@${COMMIT.toUpperCase()}`)).toEqual({ ...ACME, ref: COMMIT, refIs: 'commit' })
    expect(taken(`acme/icons@${COMMIT.slice(1)}`).refIs).toBe('name')
    expect(taken(`acme/icons@${COMMIT.slice(1)}g`).refIs).toBe('name')
  })

  it('takes .git and one slash off the end, and nothing else', () => {
    for (const typed of ['acme/icons.git', 'acme/icons/', 'acme/icons.git/', 'https://github.com/acme/icons.git', 'https://github.com/acme/icons/']) {
      expect(readPackSource(typed), typed).toEqual(ACME)
    }
    expect(taken('https://github.com/acme/icons.git/@v1.0')).toEqual({ ...ACME, ref: 'v1.0', refIs: 'name' })
    expect(taken('acme/icons.git.git').repo).toBe('icons.git')
    expect(taken('acme/icons.GIT').repo).toBe('icons.GIT')
    expect(taken('acme/.git').repo).toBe('.git')
    expectRefused([
      ['acme/icons//', 'form'],
      ['acme//icons', 'form'],
      ['acme/icons/.git', 'folder'],
    ])
  })

  it('refuses another host, http, a port, a name or a password, a query and a fragment, each in its sentence', () => {
    expectRefused([
      ['https://gitlab.com/acme/icons', 'other-host'],
      ['https://github.com.example.org/acme/icons', 'other-host'],
      ['https://www.github.com/acme/icons', 'other-host'],
      ['example.org/acme/icons', 'other-host'],
      ['http://github.com/acme/icons', 'not-https'],
      ['git://github.com/acme/icons', 'not-https'],
      ['https://github.com:443/acme/icons', 'port'],
      ['https://me@github.com/acme/icons', 'credentials'],
      ['https://me:secret@github.com/acme/icons', 'credentials'],
      ['https://github.com/acme/icons?tab=readme', 'query'],
      ['acme/icons?tab=readme', 'query'],
      ['https://github.com/acme/icons#readme', 'fragment'],
      ['acme/icons@fix#12', 'fragment'],
    ])
    const sentences = Object.values(SOURCE_SAYS)
    expect(new Set(sentences).size).toBe(sentences.length)
    for (const sentence of sentences) expect(sentence).toMatch(/^[A-Z].*\.$/)
  })

  it('refuses a page inside a repository, and says to write @branch', () => {
    expectRefused([
      ['https://github.com/acme/icons/tree/main', 'page'],
      ['https://github.com/acme/icons/blob/main/icons/crate.svg', 'page'],
      ['github.com/acme/icons/releases/tag/v1.0', 'page'],
    ])
    expect(SOURCE_SAYS.page).toContain('owner/repo@branch')
  })

  it('refuses a folder inside a repository, a path of this computer and an ssh address, each with what to do', () => {
    expectRefused([
      ['acme/icons/packs/hello', 'folder'],
      ['/home/me/packs/hello', 'local-path'],
      ['./hello', 'local-path'],
      ['../packs/hello', 'local-path'],
      ['~/packs/hello', 'local-path'],
      ['C:\\packs\\hello', 'local-path'],
      ['c:/packs/hello', 'local-path'],
      ['\\\\server\\packs\\hello', 'local-path'],
      ['file:///home/me/packs/hello', 'local-path'],
      ['git@github.com:acme/icons.git', 'ssh'],
      ['ssh://git@github.com/acme/icons.git', 'ssh'],
    ])
    expect(SOURCE_SAYS.folder).toContain('write owner/repo')
    expect(SOURCE_SAYS['local-path']).toContain('Copy such a folder into the folder "packs" of your workspace')
    expect(SOURCE_SAYS.ssh).toContain('Write owner/repo')
  })

  it('refuses a name GitHub cannot have: of an owner, of a repository', () => {
    expectRefused([
      [`${'a'.repeat(40)}/icons`, 'owner'],
      ['ac~me/icons', 'owner'],
      ['ac+me/icons', 'owner'],
      ['ac:me/icons', 'owner'],
      ['ac%20me/icons', 'owner'],
      [`acme/${'a'.repeat(101)}`, 'repo'],
      ['acme/.', 'repo'],
      ['acme/..', 'repo'],
      ['acme/ic~ons', 'repo'],
      ['acme/ic+ons', 'repo'],
      ['acme/ic:ons', 'repo'],
      ['acme/ic%2fons', 'repo'],
      ['acme', 'form'],
      ['', 'form'],
      ['https://github.com/', 'form'],
      ['https://github.com/acme', 'form'],
    ])
    expect(taken(`${'a'.repeat(39)}/${'b'.repeat(100)}`)).toMatchObject({ owner: 'a'.repeat(39), repo: 'b'.repeat(100) })
    expect(taken('a-b--c_d-/.github')).toMatchObject({ owner: 'a-b--c_d-', repo: '.github' })
  })

  it('refuses a ref that begins with a hyphen, holds two dots or \'@{\', or a blank', () => {
    expectRefused([
      ['acme/icons@--upload-pack=touch', 'ref'],
      ['acme/icons@-b', 'ref'],
      ['acme/icons@+refs/heads/main', 'ref'],
      ['acme/icons@a..b', 'ref'],
      ['acme/icons@main@{1}', 'ref'],
      ['acme/icons@v1 x', 'unseen'],
      ['acme/icons@ v1', 'unseen'],
      ['acme/icons@', 'ref'],
      ['acme/icons@@', 'ref'],
      ['acme/icons@/v1', 'ref'],
      ['acme/icons@v1/', 'ref'],
      ['acme/icons@a//b', 'ref'],
      ['acme/icons@.v1', 'ref'],
      ['acme/icons@a/.b', 'ref'],
      ['acme/icons@v1.', 'ref'],
      ['acme/icons@v1.lock', 'ref'],
      ['acme/icons@a~1', 'ref'],
      ['acme/icons@a^', 'ref'],
      ['acme/icons@a:b', 'ref'],
      ['acme/icons@a*', 'ref'],
      ['acme/icons@a[1]', 'ref'],
      ['acme/icons@a\\b', 'ref'],
      ['acme/icons@$HOME', 'ref'],
      ['acme/icons@`id`', 'ref'],
      ['acme/icons@a;b', 'ref'],
      ['acme/icons@a|b', 'ref'],
      ['acme/icons@a&b', 'ref'],
      ['acme/icons@a\'b', 'ref'],
      ['acme/icons@a"b', 'ref'],
    ])
  })

  it('refuses a mark no person sees, a line break and a terminal\'s escape, and says 60 units of it in marks it cannot close', () => {
    expectRefused([
      ['acme/ico\u200bns', 'unseen'],
      ['\ufeffacme/icons', 'unseen'],
      ['acme/icons\u202e', 'unseen'],
      ['acme/icons\n', 'unseen'],
      ['acme/\u001b[31micons', 'unseen'],
      ['acme/icons\u007f', 'unseen'],
      ['acm\u00e9/icons', 'unseen'],
      ['\u0430cme/icons', 'unseen'],
      ['acme/ icons', 'unseen'],
    ])
    const said = refusalSaid(`acme/\u001b[31m"icons"\u200b\n${'x'.repeat(100)}`, 'unseen')
    expect(said).toBe(`"acme/\\u001b[31m\\"icons\\"\\u200b\\n${'x'.repeat(41)}…" is not taken as the address of a pack. ${SOURCE_SAYS.unseen}`)
  })

  it('refuses a megabyte as fast as a short text', () => {
    const megabyte = 'acme/icons@'.padEnd(1_000_000, 'v')
    // What is counted: the units looked at by their place or by a search, and the units a pattern is asked to read.
    let rule: SourceRule | null = null
    const looked = unitsLookedAt(() => {
      rule = refusedBy(megabyte)
    })
    expect(looked).toBe(0)
    expect(rule).toBe('too-long')
    expect(unitsAsked(() => readPackSource(megabyte))).toBe(0)
    // And nothing else is asked of it: a text that answers its length alone is refused all the same.
    const asked: (string | symbol)[] = []
    const lengthAlone = new Proxy(
      {},
      {
        get(_, key) {
          asked.push(key)
          if (key === 'length') return 1_000_000
          throw new Error(`${String(key)} was asked of a text that is too long`)
        },
      },
    ) as unknown as string
    expect(readPackSource(lengthAlone)).toEqual({ refused: 'too-long' })
    expect(asked).toEqual(['length'])
    // What is said of it looks at the sixty units it says, and asks its patterns of those written out.
    expect(unitsAsked(() => refusalSaid(megabyte, 'too-long'))).toBeLessThanOrEqual(2 * 64)
  })

  it.each([
    ['one long word', 'a'.repeat(SOURCE_MOST)],
    ['an owner, a repository and a long ref', `acme/icons@${'a/'.repeat(94)}a`],
    ['an address a browser shows with a long ref', `https://github.com/${'a'.repeat(39)}/${'b'.repeat(100)}@${'c'.repeat(40)}`],
    ['slashes alone', `a${'/'.repeat(SOURCE_MOST - 1)}`],
    ['dots alone after a name', `acme/${'.'.repeat(SOURCE_MOST - 5)}`],
    ['@ alone after a repository', `acme/icons${'@'.repeat(SOURCE_MOST - 10)}`],
  ])('looks at each unit of the longest text it reads 7 times at the most: %s', (_, typed) => {
    expect(typed).toHaveLength(SOURCE_MOST)
    expect(unitsLookedAt(() => readPackSource(typed))).toBeLessThanOrEqual(7 * SOURCE_MOST)
    expect(unitsAsked(() => readPackSource(typed))).toBe(0)
  })

  it('writes the remote\'s address itself: https, github.com, the two names, .git', () => {
    expect(remoteOf(taken('acme/icons'))).toBe('https://github.com/acme/icons.git')
    expect(remoteOf(taken('HTTPS://GitHub.com/Acme/Icons.git/@v1.0'))).toBe('https://github.com/Acme/Icons.git')
  })

  it('says a source in one line that reads back as the same source', () => {
    expect(sourceSaid(taken('https://github.com/acme/icons.git'))).toBe('github.com/acme/icons')
    expect(sourceSaid(taken('acme/icons@v1.0'))).toBe('github.com/acme/icons@v1.0')
    for (const typed of ['acme/icons', 'Acme/My.Icons_2@release/2026-12', `acme/icons@${COMMIT}`]) {
      expect(readPackSource(sourceSaid(taken(typed))), typed).toEqual(taken(typed))
    }
  })

  it('makes the id of a pack that is a whole repository: its name in lower case, hyphens, 30 at the most; none where it cannot stand in a shape\'s id', () => {
    expect(folderOf(taken('acme/icons'))).toBe('icons')
    expect(folderOf(taken('Acme/My.Icons_2'))).toBe('my-icons-2')
    const cut = folderOf(taken('Microsoft/fluentui-system-icons-for-every-app'))
    expect(cut).toBe('fluentui-system-icons-for-ever')
    expect(cut).toHaveLength(30)
    expect(canNameShapes(cut ?? '')).toBe(true)
    expect(folderOf(taken('acme/_x'))).toBeNull()
    expect(folderOf({ repo: '-x' })).toBeNull()
    // It looks nothing up: the name it makes can be one of a pack that comes with the app.
    expect(folderOf(taken('acme/Cloud'))).toBe('cloud')
    expect(SHIPPED_PACKS.map((pack) => pack.id)).toContain('cloud')
  })
})

const ZIP = 'https://codeload.github.com/acme/icons/zip'
const WHOLE: PackDownload = { ...ACME, folders: [], zipAddress: `${ZIP}/HEAD` }
const AT_MAIN: PackDownload = { ...ACME, ref: 'main', refIs: 'name', folders: [], zipAddress: `${ZIP}/main` }

/** What several addresses ask for; a refusal fails the case with its sentence. */
function download(...typed: string[]): PackDownload {
  const read = readPackAddresses(typed)
  if ('refused' in read) throw new Error(read.said)
  return read
}

/** The rule that refuses several addresses; null where they are taken. */
function addressRefusedBy(...typed: string[]): AddressRule | null {
  const read = readPackAddresses(typed)
  return 'refused' in read ? read.refused : null
}

function expectAddressRefused(table: readonly (readonly [string, AddressRule])[]): void {
  for (const [typed, rule] of table) expect(addressRefusedBy(typed), typed).toBe(rule)
}

/** A list that answers its length alone: whatever else is asked of it fails the case. */
function lengthAlone<Kind>(length: number, asked: (string | symbol)[]): Kind {
  return new Proxy(
    {},
    {
      get(_, key) {
        asked.push(key)
        if (key === 'length') return length
        throw new Error(`${String(key)} was asked of what is too long`)
      },
    },
  ) as unknown as Kind
}

describe('GitHub addresses with folders, read into one download', () => {
  it('takes the address of a repository in every form, and asks for its zip at HEAD', () => {
    for (const typed of [
      'https://github.com/acme/icons',
      'https://github.com/acme/icons/',
      'https://github.com/acme/icons.git',
      'github.com/acme/icons',
      'HTTPS://GitHub.com/acme/icons',
      'acme/icons',
      'acme/icons/',
      'acme/icons.git',
    ]) {
      expect(readPackAddresses([typed]), typed).toEqual(WHOLE)
    }
  })

  it('takes the address a browser shows for a branch and for a folder of it, four folders deep', () => {
    for (const typed of ['https://github.com/acme/icons/tree/main', 'https://github.com/acme/icons/tree/main/', 'github.com/acme/icons/tree/main', 'https://github.com/acme/icons.git/tree/main']) {
      expect(readPackAddresses([typed]), typed).toEqual(AT_MAIN)
    }
    expect(download('https://github.com/acme/icons/tree/main/uml')).toEqual({ ...AT_MAIN, folders: ['uml'] })
    expect(download('github.com/acme/icons/tree/main/uml/')).toEqual({ ...AT_MAIN, folders: ['uml'] })
    expect(download('https://github.com/acme/icons/tree/main/packs/uml')).toEqual({ ...AT_MAIN, folders: ['packs/uml'] })
    expect(download('https://github.com/acme/icons/tree/main/a/b/c/d/')).toEqual({ ...AT_MAIN, folders: ['a/b/c/d'] })
    expect(download('https://github.com/acme/icons/tree/v1.0/uml')).toEqual({ ...ACME, ref: 'v1.0', refIs: 'name', folders: ['uml'], zipAddress: `${ZIP}/v1.0` })
    expect(download(`https://github.com/acme/icons/tree/${COMMIT.toUpperCase()}/uml`)).toEqual({ ...ACME, ref: COMMIT, refIs: 'commit', folders: ['uml'], zipAddress: `${ZIP}/${COMMIT}` })
  })

  it('takes folders after owner/repo, and a branch, a tag or a commit\'s 40 digits after @', () => {
    expect(download('acme/icons/uml')).toEqual({ ...WHOLE, folders: ['uml'] })
    expect(download('acme/icons/packs/uml/')).toEqual({ ...WHOLE, folders: ['packs/uml'] })
    expect(download('acme/icons.git/a/b/c/d')).toEqual({ ...WHOLE, folders: ['a/b/c/d'] })
    expect(download('acme/icons@main')).toEqual(AT_MAIN)
    expect(download('https://github.com/acme/icons@main')).toEqual(AT_MAIN)
    expect(download('acme/icons/uml@main')).toEqual({ ...AT_MAIN, folders: ['uml'] })
    expect(download('acme/icons/uml/@main')).toEqual({ ...AT_MAIN, folders: ['uml'] })
    expect(download('acme/icons/uml@feature/x')).toEqual({ ...ACME, ref: 'feature/x', refIs: 'name', folders: ['uml'], zipAddress: `${ZIP}/feature/x` })
    expect(download(`acme/icons/uml@${COMMIT}`)).toEqual({ ...ACME, ref: COMMIT, refIs: 'commit', folders: ['uml'], zipAddress: `${ZIP}/${COMMIT}` })
  })

  it('reads "tree" as GitHub\'s word only after the host: after owner/repo every part is a folder', () => {
    expect(download('acme/icons/tree/main')).toEqual({ ...WHOLE, folders: ['tree/main'] })
    expect(download('github.com/acme/icons/tree/main')).toEqual(AT_MAIN)
    expect(download('https://github.com/acme/icons/tree/tree/tree')).toEqual({ ...ACME, ref: 'tree', refIs: 'name', folders: ['tree'], zipAddress: `${ZIP}/tree` })
  })

  it('reads the branch after /tree/ as one part, and says how to write a branch with a slash', () => {
    expect(download('https://github.com/acme/icons/tree/feature/x/uml')).toEqual({ ...ACME, ref: 'feature', refIs: 'name', folders: ['x/uml'], zipAddress: `${ZIP}/feature` })
    expectAddressRefused([
      ['https://github.com/acme/icons/tree/main/uml@feature/x', 'tree-at'],
      ['https://github.com/acme/icons/tree/main@v1.0', 'tree-at'],
      ['github.com/acme/icons/tree/main/@main', 'tree-at'],
    ])
    expect(ADDRESS_SAYS['tree-at']).toContain('owner/repo/folder@branch')
    expectAddressRefused([
      ['https://github.com/acme/icons/tree/-b/uml', 'tree-branch'],
      ['https://github.com/acme/icons/tree/a..b/uml', 'tree-branch'],
      ['https://github.com/acme/icons/tree/.hidden/uml', 'tree-branch'],
      ['https://github.com/acme/icons/tree/a~1/uml', 'tree-branch'],
      ['https://github.com/acme/icons/tree/main.lock', 'tree-branch'],
    ])
    expect(ADDRESS_SAYS['tree-branch']).toContain('After /tree/')
  })

  it('refuses a page after the host that is no folder, and says what to copy or type', () => {
    expectAddressRefused([
      ['https://github.com/acme/icons/blob/main/uml/README.md', 'not-a-folder'],
      ['https://github.com/acme/icons/pull/12', 'not-a-folder'],
      ['https://github.com/acme/icons/issues', 'not-a-folder'],
      ['github.com/acme/icons/releases/tag/v1.0', 'not-a-folder'],
      ['https://github.com/acme/icons/uml', 'not-a-folder'],
      ['https://github.com/acme/icons/Tree/main/uml', 'not-a-folder'],
      ['https://github.com/acme/icons/uml@main', 'not-a-folder'],
      ['https://github.com/acme/icons/tree', 'form'],
      ['https://github.com/acme/icons/tree/', 'form'],
      ['https://github.com/acme/icons/tree//uml', 'form'],
    ])
    expect(ADDRESS_SAYS['not-a-folder']).toContain('/tree/')
    expect(ADDRESS_SAYS['not-a-folder']).toContain('owner/repo/folder')
    expect(ADDRESS_SAYS.form).toContain('owner/repo/folder')
  })

  it('holds each part of a folder to 80 letters, digits, dots, hyphens and underscores, with no dot first', () => {
    const longest = `Uml_2.v-${'x'.repeat(72)}`
    expect(longest).toHaveLength(80)
    expect(download(`acme/icons/${longest}`).folders).toEqual([longest])
    expect(download(`https://github.com/acme/icons/tree/main/${longest}/a`).folders).toEqual([`${longest}/a`])
    expectAddressRefused([
      [`acme/icons/${longest}x`, 'folder-name'],
      ['acme/icons/..', 'folder-name'],
      ['acme/icons/.', 'folder-name'],
      ['acme/icons/uml/../../other', 'folder-name'],
      ['https://github.com/acme/icons/tree/main/../../other', 'folder-name'],
      ['https://github.com/acme/icons/tree/main/uml/.', 'folder-name'],
      ['acme/icons/.git', 'folder-name'],
      ['acme/icons/.github', 'folder-name'],
      ['acme/icons/my%20pack', 'folder-name'],
      ['acme/icons/%2e%2e', 'folder-name'],
      ['acme/icons/a\u005cb', 'folder-name'],
      ['acme/icons/a+b', 'folder-name'],
      ['acme/icons/a~b', 'folder-name'],
      ['acme/icons/a:b', 'folder-name'],
      ['acme/icons/a*', 'folder-name'],
      ['acme/icons/$HOME', 'folder-name'],
      ['acme/icons//uml', 'form'],
      ['acme/icons/uml//', 'form'],
      ['acme/icons/uml//er', 'form'],
    ])
    expect(ADDRESS_SAYS['folder-name']).toContain('1 to 80 letters')
  })

  it('takes a folder four folders deep, and none deeper', () => {
    expect(download('acme/icons/a/b/c/d').folders).toEqual(['a/b/c/d'])
    expectAddressRefused([
      ['acme/icons/a/b/c/d/e', 'too-deep'],
      ['https://github.com/acme/icons/tree/main/a/b/c/d/e', 'too-deep'],
      ['acme/icons/a/b/c/d/..', 'too-deep'],
    ])
    expect(ADDRESS_SAYS['too-deep']).toContain('4 folders deep')
  })

  it('refuses another host, http, ssh, a port, a name or a password and a path of this computer by the sentences of a repository\'s address', () => {
    const table: readonly (readonly [string, AddressRule & SourceRule])[] = [
      ['https://gitlab.com/acme/icons/tree/main/uml', 'other-host'],
      ['https://github.com.example.org/acme/icons/tree/main/uml', 'other-host'],
      ['https://www.github.com/acme/icons', 'other-host'],
      ['https://raw.githubusercontent.com/acme/icons/main/uml', 'other-host'],
      ['https://codeload.github.com/acme/icons/zip/main', 'other-host'],
      ['https://githuh.com/acme/icons/tree/main/uml', 'other-host'],
      ['http://github.com/acme/icons/tree/main/uml', 'not-https'],
      ['git://github.com/acme/icons', 'not-https'],
      ['git@github.com:acme/icons.git', 'ssh'],
      ['ssh://git@github.com/acme/icons.git', 'ssh'],
      ['https://github.com:443/acme/icons/tree/main/uml', 'port'],
      ['https://me@github.com/acme/icons/tree/main/uml', 'credentials'],
      ['https://github.com@example.org/acme/icons', 'credentials'],
      // A backslash before the @, joined here so that no line of this file reads as a mail address.
      [['https://github.com', '@example.org/acme/icons'].join('\u005c'), 'credentials'],
      ['/home/me/packs/uml', 'local-path'],
      ['./uml', 'local-path'],
      ['../packs/uml', 'local-path'],
      ['~/packs/uml', 'local-path'],
      ['C:\u005cpacks\u005cuml', 'local-path'],
      ['file:///home/me/packs/uml', 'local-path'],
      ['ac%20me/icons/uml', 'owner'],
      ['.acme/icons/uml', 'local-path'],
      ['acme/ic%2fons/uml', 'repo'],
      ['acme/../uml', 'repo'],
      ['acme/icons/uml@a..b', 'ref'],
      ['acme/icons/uml@-b', 'ref'],
      ['acme/icons/uml@', 'ref'],
      ['acme/icons/uml@@', 'ref'],
      ['acme/icons/uml@a%2f..%2fb', 'ref'],
      ['acme/icons/uml@a\u005cb', 'ref'],
    ]
    for (const [typed, rule] of table) {
      expect(readPackAddresses([typed]), typed).toEqual({ refused: rule, said: refusalSaid(typed, rule) })
      expect(ADDRESS_SAYS[rule], rule).toBe(SOURCE_SAYS[rule])
    }
  })

  it('refuses a blank, a line break, a terminal\'s escape and a letter that only looks like another, and what follows a ? or a #', () => {
    expectAddressRefused([
      ['acme/icons/uml acme/icons/er', 'unseen'],
      ['acme/icons/uml,acme/icons/er', 'folder-name'],
      ['acme/icons/uml\n', 'unseen'],
      ['acme/icons/\u001b[31muml', 'unseen'],
      ['acme/icons/uml\u200b', 'unseen'],
      ['acme/icons/um\u217c', 'unseen'],
      ['https://github.com/\u0430cme/icons/tree/main/uml', 'unseen'],
      ['https://github.com/acme/icons/tree/main/uml?plain=1', 'query'],
      ['acme/icons/uml?tab=readme', 'query'],
      ['https://github.com/acme/icons/tree/main/uml#readme', 'fragment'],
      ['acme/icons/uml@fix#12', 'fragment'],
    ])
    expect(ADDRESS_SAYS.unseen).toBe(SOURCE_SAYS.unseen)
  })

  it('never says that a folder cannot be named, and says each rule in a sentence of its own', () => {
    const sentences = Object.values(ADDRESS_SAYS)
    expect(new Set(sentences).size).toBe(sentences.length)
    for (const sentence of sentences) {
      expect(sentence).toMatch(/^[A-Z].*\.$/)
      expect(sentence).not.toContain('taken whole')
      expect(sentence).not.toContain('repository alone')
      expect(sentence).not.toContain('address of the repository, and @')
    }
    expect(Object.keys(ADDRESS_SAYS)).not.toContain('page')
    expect(Object.keys(ADDRESS_SAYS)).not.toContain('folder')
  })

  it('asks the length of an address before one character of it: 300 at the most', () => {
    expect(ADDRESS_MOST).toBe(300)
    const longest = `acme/icons/uml@${'v'.repeat(ADDRESS_MOST - 15)}`
    expect(longest).toHaveLength(ADDRESS_MOST)
    expect(download(longest).ref).toHaveLength(ADDRESS_MOST - 15)
    expect(readPackAddresses([`${longest}v`])).toEqual({ refused: 'too-long', said: `${show(`${longest}v`)} is not taken as the address of a pack. ${ADDRESS_SAYS['too-long']}` })
    expect(ADDRESS_SAYS['too-long']).toContain(`${ADDRESS_MOST} characters`)
    expect(taken(`acme/icons@${'v'.repeat(SOURCE_MOST - 11)}`).ref).toHaveLength(SOURCE_MOST - 11)
    expect(refusedBy(`acme/icons@${'v'.repeat(SOURCE_MOST - 10)}`)).toBe('too-long')

    const megabyte = 'acme/icons/uml@'.padEnd(1_000_000, 'v')
    let rule: AddressRule | null = null
    expect(
      unitsLookedAt(() => {
        rule = addressRefusedBy(megabyte)
      }),
    ).toBeLessThanOrEqual(2 * 64)
    expect(rule).toBe('too-long')
    // And nothing else is asked of it before it is refused: a text that answers its length alone is refused all the same.
    const asked: (string | symbol)[] = []
    expect(readPackAddresses([lengthAlone<string>(1_000_000, asked), 'acme/icons'])).toMatchObject({ refused: 'too-long' })
    expect(asked).toEqual(['length'])
  })

  it.each([
    ['one long word', 'a'.repeat(ADDRESS_MOST)],
    ['a folder and a long ref', `acme/icons/uml@${'a/'.repeat(142)}a`],
    ['the address a browser shows with folders of the longest names', `https://github.com/acme/icons/tree/main/${`${'f'.repeat(64)}/`.repeat(4)}`],
    ['slashes alone', `a${'/'.repeat(ADDRESS_MOST - 1)}`],
    ['dots alone after a repository', `acme/icons/${'.'.repeat(ADDRESS_MOST - 11)}`],
    ['@ alone after a folder', `acme/icons/uml${'@'.repeat(ADDRESS_MOST - 14)}`],
  ])('looks at each unit of the longest address it reads 7 times at the most: %s', (_, typed) => {
    expect(typed).toHaveLength(ADDRESS_MOST)
    expect(unitsLookedAt(() => readPackAddresses([typed]))).toBeLessThanOrEqual(7 * ADDRESS_MOST + 2 * 64)
    expect(unitsAsked(() => readPackAddresses([typed]))).toBeLessThanOrEqual(2 * 64)
  })

  it('takes several addresses of one repository at one branch, the folders in the order they were first named', () => {
    expect(download('acme/icons/uml@main', 'https://github.com/Acme/Icons/tree/main/er', 'ACME/icons.git/packs/bpmn/@main')).toEqual({ ...AT_MAIN, folders: ['uml', 'er', 'packs/bpmn'] })
    expect(download('https://github.com/Acme/Icons/tree/main/er', 'acme/icons/uml@main')).toEqual({ ...AT_MAIN, owner: 'Acme', repo: 'Icons', folders: ['er', 'uml'], zipAddress: 'https://codeload.github.com/Acme/Icons/zip/main' })
    expect(download('acme/icons/uml', 'acme/icons/er')).toEqual({ ...WHOLE, folders: ['uml', 'er'] })
    expect(download(`acme/icons/uml@${COMMIT}`, `https://github.com/acme/icons/tree/${COMMIT.toUpperCase()}/er`).folders).toEqual(['uml', 'er'])
  })

  it('refuses addresses of more than one repository or branch in one sentence', () => {
    const mixed = { refused: 'mixed', said: 'These addresses name more than one repository or branch. One install takes folders of one repository at one branch.' }
    for (const typed of [
      ['acme/icons/uml', 'acme/shapes/er'],
      ['acme/icons/uml', 'other/icons/er'],
      ['acme/icons/uml@main', 'acme/icons/er@next'],
      ['acme/icons/uml@main', 'acme/icons/er@Main'],
      ['acme/icons/uml', 'acme/icons/er@main'],
      ['acme/icons/uml', 'https://github.com/acme/icons/tree/main/er'],
      ['acme/icons/uml@main', 'acme/icons/er@main', 'acme/icons/bpmn'],
    ]) {
      expect(readPackAddresses(typed), typed.join(' ')).toEqual(mixed)
    }
  })

  it('takes a folder once: named twice, or inside another that is named; the top with a folder is the top alone', () => {
    expect(download('acme/icons/uml', 'acme/icons/er', 'acme/icons/uml/').folders).toEqual(['uml', 'er'])
    expect(download('acme/icons/packs/uml', 'acme/icons/er', 'acme/icons/packs').folders).toEqual(['er', 'packs'])
    expect(download('acme/icons/packs', 'acme/icons/packs/uml/shapes').folders).toEqual(['packs'])
    expect(download('acme/icons/uml', 'acme/icons/uml2', 'acme/icons/Uml').folders).toEqual(['uml', 'uml2', 'Uml'])
    expect(download('acme/icons/uml', 'acme/icons', 'acme/icons/er').folders).toEqual([])
    expect(download('https://github.com/acme/icons/tree/main', 'https://github.com/acme/icons/tree/main/uml').folders).toEqual([])
  })

  it('asks the count of the addresses before one of them is read: as many as one install takes packs', () => {
    expect(ADDRESSES_MOST).toBe(LOOK_LIMITS.packs)
    const twelve = Array.from({ length: ADDRESSES_MOST }, (_, at) => `acme/icons/pack-${at}`)
    expect(download(...twelve).folders).toHaveLength(ADDRESSES_MOST)
    const asked: (string | symbol)[] = []
    expect(readPackAddresses(lengthAlone<string[]>(ADDRESSES_MOST + 1, asked))).toEqual({ refused: 'too-many', said: ADDRESS_SAYS['too-many'] })
    expect(asked).toEqual(['length'])
    expect(readPackAddresses([...twelve, 'acme/icons/uml'])).toEqual({ refused: 'too-many', said: ADDRESS_SAYS['too-many'] })
    expect(ADDRESS_SAYS['too-many']).toContain(`${ADDRESSES_MOST} addresses`)
    expect(readPackAddresses([])).toEqual({ refused: 'form', said: ADDRESS_SAYS.form })
  })

  it('says the address that is refused as a message says any text: 60 units of it, on one line', () => {
    const typed = `acme/\u001b[31m"icons"\u200b\n${'x'.repeat(100)}`
    expect(readPackAddresses(['acme/icons/uml', typed, 'https://gitlab.com/acme/icons'])).toEqual({
      refused: 'unseen',
      said: `"acme/\\u001b[31m\\"icons\\"\\u200b\\n${'x'.repeat(41)}…" is not taken as the address of a pack. ${ADDRESS_SAYS.unseen}`,
    })
  })

  it('writes the address to ask from the parts that passed: https, codeload.github.com, the two names, zip, the branch', () => {
    for (const typed of [
      'acme/icons',
      'HTTPS://GitHub.com/Acme/My.Icons_2.git/tree/v1.0/uml',
      'a-b--c_d-/.github/uml',
      'acme/.../uml',
      'acme/icons/uml@release/2026-12',
      'acme/icons/uml@@scope/pack@1.2.3+build',
      'acme/icons/uml@a@b',
      'acme/icons/tree/main/uml@HEAD',
      `acme/icons@${COMMIT.toUpperCase()}`,
    ]) {
      const { owner, repo, ref, zipAddress } = download(typed)
      const address = new URL(zipAddress)
      expect([address.protocol, address.host, address.username, address.password, address.search, address.hash], typed).toEqual(['https:', 'codeload.github.com', '', '', '', ''])
      expect(address.pathname, typed).toBe(`/${owner}/${repo}/zip/${ref ?? 'HEAD'}`)
      expect(address.href, typed).toBe(zipAddress)
    }
  })
})
