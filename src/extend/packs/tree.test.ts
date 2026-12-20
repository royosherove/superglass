import { describe, expect, it } from 'vitest'
import { unitsLookedAt } from '../../art/testing/lookedAt'
import { unitsAsked } from '../../fromFile/testing/asked'
import { PACK_FILES_READ, PACK_LIMITS } from './manifest'
import { judgeEntries, leftSaid, readTree, smallFileOf, TREE_LIMITS } from './tree'
import type { EntryKind, PackEntry, TreeCounts, TreeFile } from './tree'

const OBJECT = 'ab'.repeat(20)
const SMALL = 'superglass-pack.json'

/** One entry as `git ls-tree -r -z` prints it; with its bytes, as `-l` adds them. */
function entry(path: string, mode = '100644', kind = 'blob', bytes?: number): string {
  return `${mode} ${kind} ${OBJECT}${bytes === undefined ? '' : ` ${String(bytes).padStart(7)}`}\t${path}\0`
}

const listing = (...paths: string[]): string => paths.map((path) => entry(path)).join('')

/** What a listing's judge answers; a refusal fails the case with its sentence. */
function read(text: string): { files: TreeFile[]; left: TreeCounts } {
  const tree = readTree(text)
  if (!tree.ok) throw new Error(tree.fault)
  return tree
}

const written = (text: string): string[] => read(text).files.map((file) => file.as)
const faultOf = (text: string): string | null => {
  const tree = readTree(text)
  return tree.ok ? null : tree.fault
}

describe('what of a repository\'s listing is a pack', () => {
  it('takes the small file, the pictures in "icons", the shapes in "shapes" and a shape\'s own picture, each under the name it is written', () => {
    const tree = read(listing('README.md', SMALL, 'icons/crate.svg', 'icons/Lighthouse.SVG', 'shapes/router.json', 'shapes/router.svg'))
    expect(tree.files).toEqual([
      { kind: 'manifest', name: '', as: SMALL, object: OBJECT, bytes: null },
      { kind: 'icon', name: 'crate', as: 'icons/crate.svg', object: OBJECT, bytes: null },
      { kind: 'icon', name: 'Lighthouse', as: 'icons/Lighthouse.svg', object: OBJECT, bytes: null },
      { kind: 'shape', name: 'router', as: 'shapes/router.json', object: OBJECT, bytes: null },
      { kind: 'shapePicture', name: 'router', as: 'shapes/router.svg', object: OBJECT, bytes: null },
    ])
    // The page about the pack at its top is passed without a count.
    expect(tree.left).toEqual({})
  })

  it('a link (120000) and a submodule (160000) are counted and left', () => {
    const tree = read(`${listing(SMALL)}${entry('icons/crate.svg', '120000')}${entry('icons/more', '160000', 'commit')}${entry('icons/vendor.svg', '160000', 'commit')}`)
    expect(tree.files.map((file) => file.as)).toEqual([SMALL])
    expect(tree.left).toEqual({ links: 1, submodules: 2 })
  })

  it('a name that is a path, a device name of Windows, a twin by capitals, 81 characters, a mark no person sees', () => {
    const tree = read(
      listing(SMALL, 'icons/..\\..\\agent.svg', 'icons/a\\b.svg', 'icons/C:crate.svg', 'icons/NUL.svg', 'icons/Crate.svg', 'icons/crate.svg', `icons/${'a'.repeat(81)}.svg`, 'icons/cr\u200bate.svg', 'icons/cr\nate.svg', 'shapes/Router.json'),
    )
    expect(tree.files.map((file) => file.as)).toEqual([SMALL, 'icons/Crate.svg'])
    expect(tree.left).toEqual({ elsewhere: 1, signs: 2, device: 1, twins: 1, long: 1, unseen: 2, 'shape-id': 1 })
  })

  it('a file three folders deep', () => {
    const tree = read(listing(SMALL, 'icons/a/b/crate.svg', 'shapes/more/router.json', 'docs/a/b/c/crate.svg'))
    expect(tree.files.map((file) => file.as)).toEqual([SMALL])
    expect(tree.left).toEqual({ deeper: 2, elsewhere: 1 })
  })

  it('10,001 entries', () => {
    const names = Array.from({ length: TREE_LIMITS.entries + 1 }, (_, at) => `docs/${at}.md`)
    expect(read(listing(...names.slice(0, TREE_LIMITS.entries))).left).toEqual({ elsewhere: 10_000 })
    // The one past the bound is not looked at: it is no entry at all here, and the listing is read all the same.
    expect(read(`${listing(...names.slice(0, TREE_LIMITS.entries))}not an entry`).left).toEqual({ elsewhere: 10_000, past: 1 })
    expect(read(listing(...names)).left).toEqual({ elsewhere: 10_000, past: 1 })
  })

  it('2,001 pictures', () => {
    const tree = read(listing(SMALL, ...Array.from({ length: PACK_LIMITS.icons + 1 }, (_, at) => `icons/i${at}.svg`)))
    expect(tree.files).toHaveLength(1 + 2_000)
    expect(tree.left).toEqual({ 'many-pictures': 1 })
  })

  it('201 shapes', () => {
    const shapes = Array.from({ length: PACK_LIMITS.shapes + 1 }, (_, at) => `shapes/s${at}.json`)
    const tree = read(listing(SMALL, ...shapes, 'shapes/s200.svg', 'shapes/s199.svg'))
    expect(tree.files).toHaveLength(1 + 200 + 1)
    expect(tree.files.at(-1)?.as).toBe('shapes/s199.svg')
    expect(tree.left).toEqual({ 'many-shapes': 1, stray: 1 })
  })

  it('a program (100755) is a plain file', () => {
    expect(written(`${listing(SMALL)}${entry('icons/crate.svg', '100755')}${entry('shapes/router.json', '100664')}`)).toEqual([SMALL, 'icons/crate.svg', 'shapes/router.json'])
    expect(read(`${listing(SMALL)}${entry('icons', '040000', 'tree')}${entry('icons/crate.svg', '100600')}`).left).toEqual({ unknown: 2 })
  })

  it('says of files in the folders of a kind, where no small file is, that this is a folder of pictures', () => {
    expect(leftSaid({ folders: 2 })).toEqual(['2 files in "icons", "shapes" or "iconSet" were passed over: with no superglass-pack.json this is a folder of pictures, and only the .svg files at its top are taken.'])
  })

  it('no small file: a folder of icons, as today', () => {
    const tree = read(listing('LICENSE', 'crate.svg', 'Lighthouse.svg', 'icons/router.svg', 'shapes/router.json', 'shapes/router.svg'))
    expect(tree.files.map(({ kind, name, as }) => ({ kind, name, as }))).toEqual([
      { kind: 'loosePicture', name: 'crate', as: 'crate.svg' },
      { kind: 'loosePicture', name: 'Lighthouse', as: 'Lighthouse.svg' },
    ])
    expect(tree.left).toEqual({ elsewhere: 1, folders: 3 })
    // Beside the small file such a picture is passed over, wherever the small file stands in the listing.
    expect(read(listing('Zebra.svg', SMALL, 'crate.svg')).left).toEqual({ loose: 2 })
    expect(read(listing(...Array.from({ length: PACK_LIMITS.icons + 1 }, (_, at) => `i${at}.svg`))).left).toEqual({ 'many-pictures': 1 })
  })

  it('writes nothing under a name that leaves the pack\'s folder: each hostile name is left', () => {
    const hostile = ['../agent.json', '../crate.svg', 'icons/../../agent.json', 'icons/../crate.svg', 'shapes/../agent.json', '/etc/crate.svg', 'a\\b.svg', 'C:x.svg', 'NUL.svg', 'icons/NUL.svg', 'icons/..svg', '.git/config', 'agent.json']
    const tree = read(listing(SMALL, 'icons/crate.svg', ...hostile))
    expect(tree.files.map((file) => file.as)).toEqual([SMALL, 'icons/crate.svg'])
    // `agent.json` at the top is no .svg: beside the small file it is passed without a count.
    expect(tree.left).toEqual({ elsewhere: 4, deeper: 4, signs: 2, device: 2 })
  })

  it('judges a file by its bytes where the listing says them', () => {
    const tree = read(
      [
        entry(SMALL, '100644', 'blob', 277),
        entry('icons/crate.svg', '100644', 'blob', PACK_LIMITS.svgBytes),
        entry('icons/heavy.svg', '100644', 'blob', PACK_LIMITS.svgBytes + 1),
        entry('shapes/heavy.json', '100644', 'blob', PACK_LIMITS.shapeBytes + 1),
        entry('shapes/router.json', '100644', 'blob', PACK_LIMITS.shapeBytes),
        entry('vendor', '160000', 'commit').replace(`${OBJECT}\t`, `${OBJECT}       -\t`),
      ].join(''),
    )
    expect(tree.files.map(({ as, bytes }) => [as, bytes])).toEqual([
      [SMALL, 277],
      ['icons/crate.svg', 200_000],
      ['shapes/router.json', 8_000],
    ])
    expect(tree.left).toEqual({ heavy: 2, submodules: 1 })
    expect(faultOf(entry(SMALL, '100644', 'blob', PACK_LIMITS.manifestBytes + 1))).toBe('superglass-pack.json is 20,001 bytes; 20,000 is the most the small file may be.')
    const full = Array.from({ length: 85 }, (_, at) => entry(`icons/i${at}.svg`, '100644', 'blob', PACK_LIMITS.svgBytes))
    expect(read(`${listing(SMALL)}${full.join('')}`).left).toEqual({ full: 2 })
  })

  it('takes the first small file by name of a listing that holds one under each name, leaves the other, and holds that one alone to its bound', () => {
    const [first, second] = PACK_FILES_READ
    const tree = read(listing(second, first, 'icons/crate.svg'))
    expect(tree.files.map((file) => file.as)).toEqual([first, 'icons/crate.svg'])
    expect(tree.left).toEqual({ elsewhere: 1 })
    const weighing = (large: string): string => PACK_FILES_READ.map((name) => entry(name, '100644', 'blob', name === large ? PACK_LIMITS.manifestBytes + 1 : 277)).join('')
    expect(faultOf(weighing(first))).toBe(`${first} is 20,001 bytes; 20,000 is the most the small file may be.`)
    expect(faultOf(weighing(second))).toBeNull()
  })

  it('refuses whole a listing whose small file is a link or a submodule, as the reader of a folder does', () => {
    expect(faultOf(`${entry(SMALL, '120000')}${listing('crate.svg')}`)).toBe('superglass-pack.json is a link: a pack\'s small file is a plain file of its own.')
    expect(faultOf(`${entry(SMALL, '160000', 'commit')}${listing('icons/crate.svg')}`)).toBe('superglass-pack.json is no file: a pack\'s small file is a plain file of its own.')
  })

  it('refuses whole a listing that is not as git writes one', () => {
    const not = 'This is not a list of files as git writes one, so nothing of it was read.'
    for (const text of [
      'icons/crate.svg\0',
      `100644 blob ${OBJECT}\ticons/crate.svg`,
      `100644 blob ${OBJECT}\t\0`,
      `100644 blob ${OBJECT.slice(1)}\ticons/crate.svg\0`,
      `100644 blob ${OBJECT.slice(1)}g\ticons/crate.svg\0`,
      `10064 blob ${OBJECT}\ticons/crate.svg\0`,
      `100644 blob ${OBJECT} 12 12\ticons/crate.svg\0`,
      `100644 blob ${OBJECT} 1e3\ticons/crate.svg\0`,
      `100644 ${OBJECT}\ticons/crate.svg\0`,
      `${listing(SMALL)}\0`,
    ]) {
      expect(faultOf(text), JSON.stringify(text)).toBe(not)
    }
    expect(read('')).toEqual({ ok: true, files: [], left: {} })
    expect(read(`100644 blob ${'ab'.repeat(32)}\ticons/crate.svg\0`).files).toHaveLength(0)
  })

  it('refuses whole a listing with an entry of more than 4,096 bytes, counted before it is cut out', () => {
    const head = `100644 blob ${OBJECT}\t`
    const longest = `${head}${'a'.repeat(TREE_LIMITS.entryBytes - head.length)}\0`
    expect(read(longest).left).toEqual({ elsewhere: 1 })
    const fault = 'The list of the repository\'s files holds an entry of more than 4,096 bytes, so nothing of it was read.'
    expect(faultOf(`${head}${'a'.repeat(TREE_LIMITS.entryBytes - head.length + 1)}\0`)).toBe(fault)
    // Bytes, not units: a letter past ASCII is counted as the three bytes it has at the most.
    expect(faultOf(`${head}${'\u00e9'.repeat(TREE_LIMITS.entryBytes / 2)}\0`)).toBe(fault)
  })

  it('reads a listing of 8 MB by a count of its work: an entry that never ends, entries without number, and the fullest listing it reads', () => {
    const MB8 = 8 * 1024 * 1024
    // One entry that never ends: the walk stops where an entry may be no longer.
    expect(unitsLookedAt(() => readTree(`100644 blob ${OBJECT}\t${'a'.repeat(MB8)}`))).toBeLessThanOrEqual(TREE_LIMITS.entryBytes + 1)
    // More entries than are read: what is past the bound is not looked at.
    const short = entry('docs/a.md')
    const many = short.repeat(Math.ceil(MB8 / short.length))
    expect(many.length).toBeGreaterThanOrEqual(MB8)
    expect(unitsLookedAt(() => readTree(many))).toBeLessThanOrEqual(3 * TREE_LIMITS.entries * short.length)
    // The fullest that is read whole: as many entries as are read, each a path of a pack with a name as long as an entry holds.
    const head = `100644 blob ${OBJECT}\ticons/`
    const fullest = Array.from({ length: TREE_LIMITS.entries }, (_, at) => `${head}${String(at).padEnd(MB8 / TREE_LIMITS.entries - head.length - 1, 'a')}\0`).join('')
    expect(fullest.length).toBeGreaterThanOrEqual(MB8 - TREE_LIMITS.entries)
    expect(unitsLookedAt(() => readTree(fullest))).toBeLessThanOrEqual(3 * fullest.length)
    expect(unitsAsked(() => readTree(fullest))).toBe(0)
  })

  it('says what was left in a sentence a reason, with no name of a file', () => {
    const tree = read(`${listing(SMALL, 'docs/README.md', 'icons/a/crate.svg', 'icons/NUL.svg', 'shapes/stray.svg')}${entry('icons/link.svg', '120000')}${entry('vendor', '160000', 'commit')}`)
    expect(leftSaid(tree.left)).toEqual([
      '1 link was passed over: a pack brings its own files, and a link points at another place.',
      '1 submodule was passed over: a pack brings its own files, and a submodule is another repository.',
      '1 file that is no part of a pack was passed over: a pack is superglass-pack.json, the pictures in "icons", the shapes in "shapes" and an icon set in "iconSet".',
      '1 file in a folder inside "icons", "shapes" or "iconSet" was passed over: a pack\'s files are taken from those folders themselves.',
      '1 file was left: Windows keeps the name for a device.',
      '1 picture in "shapes" was passed over: it goes with no shape that was taken.',
    ])
    expect(leftSaid({ links: 2, 'many-pictures': 1_200, past: 1 })).toEqual([
      '2 links were passed over: a pack brings its own files, and a link points at another place.',
      '1,200 pictures more were left: 2,000 is the most a pack brings.',
      'The repository holds more than 10,000 files: what is past them was not looked at.',
    ])
  })
})

describe('what of the entries of a pack is taken, however they were listed', () => {
  const of = (path: string, kind: EntryKind = 'file', bytes: number | null = 10): PackEntry => ({ path, kind, bytes })
  const judged = (entries: PackEntry[], ...brings: ('icons' | 'shapes')[]): { taken: string[]; left: TreeCounts } => {
    const answer = brings.length > 0 ? judgeEntries(entries, brings) : judgeEntries(entries)
    if (!answer.ok) throw new Error(answer.fault)
    return { taken: answer.files.map((file) => file.as), left: answer.left }
  }

  it('hands the names of the folder of an icon set back as they came where the pack brings one, and counts none of them', () => {
    const inSet = [of('iconSet/agent.svg'), of('iconSet/notes.txt'), of('iconSet/deeper', 'other', null), of('iconSet/linked.svg', 'link', null)]
    const entries = [of(SMALL), of('icons/a.svg'), ...inSet]

    expect(judgeEntries(entries, ['icons', 'iconSet'])).toMatchObject({ ok: true, set: inSet, left: {}, files: [{ as: SMALL }, { as: 'icons/a.svg' }] })
    expect(judgeEntries(entries, ['icons'])).toMatchObject({ ok: true, set: [], left: { 'not-brought': 1, elsewhere: 1, unknown: 1, links: 1 }, files: [{ as: SMALL }, { as: 'icons/a.svg' }] })
    // With no small file the folder is a folder of icons, whatever it holds.
    expect(judgeEntries([of('a.svg'), of('iconSet/agent.svg')])).toMatchObject({ ok: true, set: [], left: { folders: 1 }, files: [{ as: 'a.svg' }] })
  })

  it('hands each file back with the entry it was judged by, so that what is read is what was listed', () => {
    const entries = [of(SMALL), { ...of('icons/Crate.SVG'), file: '/a/place/Crate.SVG' }]
    const answer = judgeEntries(entries)
    expect(answer.ok && answer.files.map((file) => [file.as, file.entry])).toEqual([[SMALL, entries[0]], ['icons/Crate.svg', entries[1]]])
  })

  it('the small file is the first of its names that the entries hold, whatever stands under it', () => {
    const [first, second] = PACK_FILES_READ
    expect(smallFileOf([of('icons/a.svg')])).toBeNull()
    expect(smallFileOf([of(second), of(first, 'link')])?.path).toBe(first)
    expect(smallFileOf([of(second)])?.path).toBe(second)
    const fault = judgeEntries([of(second), of(first, 'other'), of('crate.svg')])
    expect(fault).toEqual({ ok: false, fault: `${first} is no file: a pack's small file is a plain file of its own.` })
  })

  it('leaves a file of a kind that the small file does not bring, and counts it', () => {
    const entries = [of(SMALL), of('icons/crate.svg'), of('shapes/router.json'), of('shapes/router.svg')]
    expect(judged(entries)).toEqual({ taken: [SMALL, 'icons/crate.svg', 'shapes/router.json', 'shapes/router.svg'], left: {} })
    expect(judged(entries, 'shapes')).toEqual({ taken: [SMALL, 'shapes/router.json', 'shapes/router.svg'], left: { 'not-brought': 1 } })
    expect(judged(entries, 'icons')).toEqual({ taken: [SMALL, 'icons/crate.svg'], left: { 'not-brought': 2 } })
    expect(leftSaid({ 'not-brought': 2 })).toEqual(['2 files in "icons", "shapes" or "iconSet" were passed over: the pack does not say that it brings them.'])
    expect(leftSaid({ 'not-brought': 1 })).toEqual(['1 file in "icons", "shapes" or "iconSet" was passed over: the pack does not say that it brings it.'])
    // With no small file nothing says what is brought: a folder of pictures, whatever is asked for.
    expect(judged([of('crate.svg'), of('icons/router.svg')], 'shapes')).toEqual({ taken: ['crate.svg'], left: { folders: 1 } })
  })

  it('beside the small file a README.md, a licence and a dot name at the top are passed without a count; a link and a picture there are counted', () => {
    const top = [of('README.md'), of('LICENSE'), of('.DS_Store'), of('example.superglass.json'), of('notes', 'link'), of('crate.svg'), of('NUL.svg')]
    expect(judged([of(SMALL), ...top])).toEqual({ taken: [SMALL], left: { links: 1, loose: 1, device: 1 } })
    // With no small file each of them is one more file that is no picture of the folder.
    expect(judged(top)).toEqual({ taken: ['crate.svg'], left: { elsewhere: 4, links: 1, device: 1 } })
    // Inside "icons" a file that is no picture is counted as before.
    expect(judged([of(SMALL), of('icons/README.md'), of('icons/.DS_Store')]).left).toEqual({ elsewhere: 2 })
  })

  it('leaves what is no plain file by its kind: a link, a submodule, anything else', () => {
    expect(judged([of(SMALL), of('icons/a.svg', 'link', null), of('icons/b.svg', 'other', null), of('icons/inside', 'other', null), of('shapes/c.json', 'submodule', null)])).toEqual({
      taken: [SMALL],
      left: { links: 1, unknown: 2, submodules: 1 },
    })
  })

  it('judges by the bytes of an entry: one byte over is heavy, and the small file over its bound refuses the pack', () => {
    const entries = [of(SMALL, 'file', PACK_LIMITS.manifestBytes), of('icons/crate.svg', 'file', PACK_LIMITS.svgBytes), of('icons/heavy.svg', 'file', PACK_LIMITS.svgBytes + 1), of('shapes/heavy.json', 'file', PACK_LIMITS.shapeBytes + 1)]
    expect(judged(entries)).toEqual({ taken: [SMALL, 'icons/crate.svg'], left: { heavy: 2 } })
    expect(judgeEntries([of(SMALL, 'file', PACK_LIMITS.manifestBytes + 1)])).toEqual({ ok: false, fault: 'superglass-pack.json is 20,001 bytes; 20,000 is the most the small file may be.' })
  })
})
