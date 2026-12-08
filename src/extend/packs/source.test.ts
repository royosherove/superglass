import { describe, expect, it } from 'vitest'
import { unitsLookedAt } from '../../art/testing/lookedAt'
import { unitsAsked } from '../../fromFile/testing/asked'
import { SHIPPED_PACKS } from '../../model/defaults'
import { canNameShapes } from '../../packs/id'
import { folderOf, readPackSource, refusalSaid, remoteOf, SOURCE_MOST, SOURCE_SAYS, sourceSaid } from './source'
import type { PackSource, SourceRule } from './source'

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

  it('makes the folder\'s name: lower case, hyphens, 30 at the most; none where it cannot stand in a shape\'s id', () => {
    expect(folderOf(taken('acme/icons'))).toBe('acme-icons')
    expect(folderOf(taken('Acme/My_Icons.v2'))).toBe('acme-my-icons-v2')
    const cut = folderOf(taken('Microsoft/fluentui-system-icons'))
    expect(cut).toBe('microsoft-fluentui-system-icon')
    expect(cut).toHaveLength(30)
    expect(canNameShapes(cut ?? '')).toBe(true)
    expect(folderOf(taken('_acme/icons'))).toBeNull()
    expect(folderOf(taken('-acme/icons'))).toBeNull()
    // It looks nothing up: the name it makes can be one of a pack that comes with the app.
    expect(folderOf(taken('ci/cd'))).toBe('ci-cd')
    expect(SHIPPED_PACKS.map((pack) => pack.id)).toContain('ci-cd')
  })
})
