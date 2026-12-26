import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { EVERY_SHAPE_EXAMPLE, EXAMPLE_TEXTS, exitCodeOf, KEPT_LISTS, keptDiffers, madeFiles, MAKERS, sentenceOf, strayExampleLines, whatChanged } from '../scripts/packs-make.mjs'
import { SAMPLES } from './samples'

/**
 * The command that makes every file made from the files of the packs (`npm run packs:make`), held on lists
 * that are made up here: what it counts as added, which line of an older shape it names, its one sentence
 * and its exit code. The files themselves are held by the tests that the command runs.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const firstWord = (line: string): string => line.split(' ')[0]

const [ROWS, NAMES, GLB] = ['src/model/kept/shape-rows.txt', 'src/model/kept/shape-names.txt', 'src/export/glb.examples.txt']
const WAS = { [ROWS]: 'kettle 11\nladle 22\nsieve 33\ntongs 55\n', [NAMES]: 'Kettle\tkettle\nLadle\tladle\n', [GLB]: `tea-round/model 5 aa\n${EVERY_SHAPE_EXAMPLE}/model 9 bb\n` }

describe('what the command says of a kept list', () => {
  it('counts a line added, and names by its id a line changed and a line gone', () => {
    expect(keptDiffers(WAS[ROWS], 'kettle 11\nladle 99\nwhisk 44\ntongs 55\n', firstWord)).toEqual({ added: 1, changed: ['ladle'], went: ['sieve'], moved: [] })
  })

  it('names nothing where a new line stands among the old ones', () => {
    expect(keptDiffers(WAS[ROWS], 'kettle 11\nwhisk 44\nladle 22\nsieve 33\ntongs 55\n', firstWord)).toEqual({ added: 1, changed: [], went: [], moved: [] })
  })

  it('names the one line that stands at another place among the lines that stayed', () => {
    expect(keptDiffers(WAS[ROWS], 'ladle 22\nsieve 33\ntongs 55\nkettle 11\n', firstWord).moved).toEqual(['kettle'])
  })

  it('counts a second name of an old shape as a line added, and a name put in the place of another as a line changed', () => {
    const idOf = KEPT_LISTS.find((list) => list.file === NAMES)!.idOf
    expect(keptDiffers(WAS[NAMES], `${WAS[NAMES]}Pot\tkettle\n`, idOf)).toEqual({ added: 1, changed: [], went: [], moved: [] })
    expect(keptDiffers(WAS[NAMES], 'Pot\tkettle\nLadle\tladle\n', idOf)).toEqual({ added: 0, changed: ['kettle'], went: [], moved: [] })
  })
})

describe('what the command says of a text of the examples', () => {
  it('lets the lines of the example that holds every shape differ, and names any other line that does', () => {
    expect(strayExampleLines(WAS[GLB], `tea-round/model 5 aa\n${EVERY_SHAPE_EXAMPLE}/model 12 cc\n`)).toEqual([])
    expect(strayExampleLines(WAS[GLB], `tea-round/model 6 dd\n${EVERY_SHAPE_EXAMPLE}/model 9 bb\n`)).toEqual(['tea-round/model'])
  })
})

describe('the sentence and the exit code at the end of a run', () => {
  it('says that no made file changed, with the code 0', () => {
    const change = whatChanged(WAS, WAS)
    expect([sentenceOf(change), exitCodeOf(change, false)]).toEqual(['No made file changed.', 0])
  })

  it('says how many files it wrote and how many lines were added where only a new shape came, with the code 0', () => {
    const change = whatChanged(WAS, { ...WAS, [ROWS]: `${WAS[ROWS]}whisk 44\n`, [NAMES]: `${WAS[NAMES]}Whisk\twhisk\n`, [GLB]: `tea-round/model 5 aa\n${EVERY_SHAPE_EXAMPLE}/model 12 cc\n` })
    expect(sentenceOf(change)).toBe(
      `Wrote 3 made files again; 2 lines added to the kept lists; no kept line of an older shape changed, went or moved; no example changed but "${EVERY_SHAPE_EXAMPLE}".`,
    )
    expect(exitCodeOf(change, false)).toBe(0)
  })

  it('says that no example changed, and names no example, where it wrote no text of the examples', () => {
    const change = whatChanged(WAS, { ...WAS, [ROWS]: `${WAS[ROWS]}whisk 44\n`, [NAMES]: `${WAS[NAMES]}Whisk\twhisk\n` })
    expect(sentenceOf(change)).toBe('Wrote 2 made files again; 2 lines added to the kept lists; no kept line of an older shape changed, went or moved; no example changed.')
    expect(exitCodeOf(change, false)).toBe(0)
  })

  it('names each turned line of an older shape by its id and its file, marked as the caller asks, with the code 1', () => {
    const change = whatChanged(WAS, { [ROWS]: 'tongs 55\nkettle 11\nladle 99\nwhisk 44\n', [NAMES]: WAS[NAMES], [GLB]: `tea-round/model 6 dd\n${EVERY_SHAPE_EXAMPLE}/model 9 bb\n` })
    expect(sentenceOf(change, { inRed: (words) => `[${words}]` })).toBe(
      `Wrote 2 made files again; 1 line added to the kept lists; [CHANGED: ladle (${ROWS})]; [WENT: sieve (${ROWS})]; [MOVED: tongs (${ROWS})]; [NOT OF "${EVERY_SHAPE_EXAMPLE}": tea-round/model (${GLB})]; read the difference before you commit it.`,
    )
    expect(exitCodeOf(change, false)).toBe(1)
  })

  it('says first that a test failed, with the code 2 whatever else changed', () => {
    const change = whatChanged(WAS, WAS)
    expect([sentenceOf(change, { failed: true }), exitCodeOf(change, true)]).toEqual(['A test that makes the files failed, read its words above; no made file changed.', 2])
  })
})

describe('the files that the command names', () => {
  /** The part of the public page of the packs that says how a shape is added. */
  const addingAShape = (): string => {
    const page = readFileSync(join(ROOT, 'builtin/README.md'), 'utf8')
    return page.slice(page.indexOf('Adding a shape:'), page.indexOf('### Names and ids'))
  }

  it('are there: each test that makes, each kept list, each text of the examples and each page', () => {
    const named = [...MAKERS, ...madeFiles()]
    expect(named.filter((path) => !existsSync(join(ROOT, path)))).toEqual([])
    expect(madeFiles()).toEqual(expect.arrayContaining([...KEPT_LISTS.map((list) => list.file), ...EXAMPLE_TEXTS]))
  })

  it('hold every file that a test of the command keeps by a path written in it', () => {
    const kept = MAKERS.flatMap((test) =>
      [...readFileSync(join(ROOT, test), 'utf8').matchAll(/toMatchFileSnapshot\('([^']+)'\)/g)].map(([, path]) => posix.join(posix.dirname(test), path)),
    )
    expect(kept.length).toBeGreaterThan(0)
    expect(kept.filter((path) => !madeFiles().includes(path))).toEqual([])
  })

  it('name the example that holds every shape by the id that the examples give it', () => {
    expect(SAMPLES.map((sample) => sample.id)).toContain(EVERY_SHAPE_EXAMPLE)
  })

  it('are made by the one word of npm run', () => {
    expect(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['packs:make']).toBe('node scripts/packs-make.mjs')
  })

  it('are made by the command that the page of adding a shape names, with what a run that changed nothing says and each exit code', () => {
    const steps = addingAShape()
    const [still, turned] = [whatChanged(WAS, WAS), whatChanged(WAS, { ...WAS, [ROWS]: 'kettle 99\n' })]
    const codes = [exitCodeOf(still, false), exitCodeOf(turned, false), exitCodeOf(still, true)]
    expect(steps).toContain('`npm run packs:make`')
    expect(steps).toContain(sentenceOf(still))
    expect(codes.filter((code) => !steps.includes(`\`${code}\``))).toEqual([])
  })

  it('are written by no run of one test with the flag that writes, in the words of a test that makes, of a made file or of the pages\' own source', () => {
    const says = [...MAKERS, 'src/api/packPage.ts', ...madeFiles()]
    expect(says.filter((path) => /npx vitest run \S+ -u/.test(readFileSync(join(ROOT, path), 'utf8')))).toEqual([])
  })

  it('are told apart from the files that a hand still types on that page, and each of those is there', () => {
    const steps = addingAShape()
    const typed = [...steps.slice(steps.indexOf('A shape of a cloud pack')).matchAll(/`((?:src|docs)\/[^`]+\.[a-z]+)`/g)].map(([, path]) => path)
    expect(typed.length).toBeGreaterThan(0)
    expect(typed.filter((path) => !existsSync(join(ROOT, path)) || madeFiles().includes(path))).toEqual([])
  })
})
