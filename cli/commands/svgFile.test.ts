import { execFileSync } from 'node:child_process'
import { appendFile, mkdir, mkdtemp, readdir, rename, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Workspace } from '../../server'
import { startServer } from '../../server/app'
import type { RunningServer } from '../../server/app'
import type { NodeItem } from '../../src/model/types'
import { EXIT } from '../errors'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { run } from '../run'

/** A shape from an SVG file: what `add-shape --svg` and `files add` make of one, and what they do not read. */

/** What becomes of a file between the look at its path and its opening, and between that and its reading; each once. */
const meanwhile = vi.hoisted(() => ({ looked: undefined as (() => Promise<unknown>) | undefined, opened: undefined as (() => Promise<unknown>) | undefined }))

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  const then = async (when: keyof typeof meanwhile): Promise<void> => {
    const does = meanwhile[when]
    meanwhile[when] = undefined
    await does?.()
  }
  const lstat = async (file: string): Promise<unknown> => {
    const found = await real.lstat(file)
    if (file.endsWith('moving.svg')) await then('looked')
    return found
  }
  const open = async (file: string, ...how: [string | number | undefined]): Promise<unknown> => {
    const handle = await real.open(file, ...how)
    if (!file.endsWith('moving.svg')) return handle
    // A real handle whose first question about the file is answered before the file changes.
    const stat = handle.stat.bind(handle)
    handle.stat = (async () => {
      const found = await stat()
      await then('opened')
      return found
    }) as typeof handle.stat
    return handle
  }
  return { ...real, lstat, open }
})

/** The sign of a bakery: a loaf with a hole in it, and a grain beside it in a second colour. */
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16"><path fill="#c8553d" fill-rule="evenodd" d="M0 0H24V16H0Z M8 4H16V12H8Z"/><circle cx="20" cy="8" r="2" fill="#f2e8cf"/></svg>'
const PHOTO = '<image href="data:image/png;base64,iVBORw0KGgo=" width="24" height="16"/>'
const framed = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16">${inside}</svg>`
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 9])

let root: string
let folder: string
let running: RunningServer
let made = 0
let id = ''

async function command(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const inFolder = (...args: string[]) => command(...args, '--dir', folder)
const shapes = async (dir = folder): Promise<NodeItem[]> => Object.values((await new Workspace(dir).get(id)).document.nodes)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'svg-file-'))
  folder = path.join(root, 'drawings')
  const appDir = path.join(root, 'app')
  await mkdir(appDir)
  await mkdir(folder)
  await mkdir(path.join(root, 'signs'))
  await writeFile(path.join(appDir, 'index.html'), '<title>app</title>')
  await writeFile(path.join(root, 'rye-bakery_logo.svg'), LOGO)
  await writeFile(path.join(root, 'half $1 off.svg'), LOGO)
  await writeFile(path.join(root, 'mixed.svg'), framed(`<g fill="#c8553d"><rect width="24" height="16"/></g>${PHOTO}`))
  await writeFile(path.join(root, 'photo.svg'), framed(PHOTO))
  await writeFile(path.join(root, 'empty.svg'), framed(''))
  await writeFile(path.join(root, 'lines.svg'), framed('<path d="M2 2L20 12" fill="none" stroke="#c8553d" stroke-width="2"/>'))
  await writeFile(path.join(root, 'notes.svg'), 'The oven is on.')
  await writeFile(path.join(root, 'page.html'), `<html><body>${LOGO}</body></html>`)
  await writeFile(path.join(root, 'shop.png'), PNG)
  await truncate(path.join(root, 'shop.png'), 2_000_000)
  await writeFile(path.join(root, 'marked.svg'), `\uFEFF${LOGO}`)
  await symlink('rye-bakery_logo.svg', path.join(root, 'link.svg'))
  await writeFile(path.join(root, 'huge.svg'), LOGO)
  await truncate(path.join(root, 'huge.svg'), 900_001)
  await writeFile(path.join(root, 'long.svg'), framed(`<!--${'a'.repeat(300_000)}--><rect width="24" height="16"/>`))
  running = await startServer({ dir: path.join(root, 'served'), port: 0, appDir })
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  made += 1
  id = `bakery-${made}`
  await new Workspace(folder).create({ id, name: 'Bakery' })
})

describe('add-shape --svg', () => {
  it('lays the drawing flat in its own colours, 120 on its longer side, named after its file', async () => {
    const { code, err } = await inFolder('add-shape', id, '--svg', 'rye-bakery_logo.svg')
    expect([code, err]).toEqual([EXIT.ok, ''])
    const [shape, ...others] = await shapes()
    expect(others).toEqual([])
    expect(shape).toMatchObject({ kind: 'art', label: 'Rye bakery logo', size: { width: 120, depth: 80 } })
    expect(shape.artSvg).toContain('#c8553d')
    expect(shape.artSvg).toContain('#f2e8cf')
    expect(shape.parts).toBeUndefined()
  })

  it('stands the drawing up with --standing, in its own colours, and says how to look at it', async () => {
    const { code, out, err } = await inFolder('add-shape', id, '--svg', 'rye-bakery_logo.svg', '--standing', '--label', 'Rye')
    expect([code, err]).toEqual([EXIT.ok, ''])
    expect(out).toContain('2 parts out of an SVG in 2 colours')
    expect(out).toContain(`${commandName()} screenshot "${id}" --dir "${folder}" --view 3d`)
    const [shape] = await shapes()
    expect(shape).toMatchObject({ kind: 'art', label: 'Rye', size: { width: 120, height: 80 } })
    expect(shape.artSvg).toBeUndefined()
    expect(shape.parts?.parts.map((part) => [part.is, part.colour])).toEqual([['outline', '#c8553d'], ['outline', '#f2e8cf']])
  })

  it('takes a size, a layer, a place and an id as for any shape', async () => {
    await inFolder('add-layer', id, 'Signs')
    const { code } = await inFolder('add-shape', id, '--svg', 'rye-bakery_logo.svg', '--size', '60x40', '--layer', 'Signs', '--at', '400,120', '--id', 'sign')
    expect(code).toBe(EXIT.ok)
    const { document } = await new Workspace(folder).get(id)
    expect(document.nodes.sign).toMatchObject({ size: { width: 60, depth: 40 }, position: { x: 400, z: 120 } })
    expect(document.layers.find(({ id: layer }) => layer === document.nodes.sign.layerId)?.name).toBe('Signs')
  })

  it.each([[[]], [['--standing']]])('makes the same shape through a running server as in a folder %s', async (standing) => {
    await new Workspace(path.join(root, 'served')).create({ id, name: 'Bakery' })
    expect((await inFolder('add-shape', id, '--svg', 'rye-bakery_logo.svg', ...standing)).code).toBe(EXIT.ok)
    expect(await command('add-shape', id, '--svg', 'rye-bakery_logo.svg', ...standing, '--server', running.url)).toMatchObject({ code: EXIT.ok, err: '' })
    expect(await shapes(path.join(root, 'served'))).toEqual(await shapes())
  })

  it('takes a file that begins with a mark of its encoding', async () => {
    expect((await inFolder('add-shape', id, '--svg', 'marked.svg')).code).toBe(EXIT.ok)
  })

  it.each([[[], '"artSvg": Photos'], [['--standing'], 'part 1: Photos']])('says what was left out as the operation says it %s', async (standing, said) => {
    const { code, err } = await inFolder('add-shape', id, '--svg', 'mixed.svg', ...standing)
    expect(code).toBe(EXIT.ok)
    expect(err).toContain(`${said} and other embedded images were left out.`)
  })
})

/** One sentence, or two: what it is, and what would pass. */
const REFUSED: ReadonlyArray<readonly [file: string, code: number, said: string]> = [
  ['none.svg', EXIT.notFound, 'There is no file at '],
  ['link.svg', EXIT.refused, '"link.svg" is a link. Give the path of the SVG file itself.'],
  ['signs', EXIT.notFound, '"signs" is a folder. What passes is one SVG file of at most 300,000 characters.'],
  ['/dev/zero', EXIT.notFound, '"/dev/zero" is a device. What passes is one SVG file of at most 300,000 characters.'],
  ['huge.svg', EXIT.refused, '"huge.svg" is too large (879 kB): an SVG for a shape has at most 300,000 characters. Simplify it in a drawing tool and save it again.'],
  ['long.svg', EXIT.refused, '"long.svg" is too large (293 kB): an SVG for a shape has at most 300,000 characters. Simplify it in a drawing tool and save it again.'],
  ['notes.svg', EXIT.refused, '"notes.svg" is not an SVG: an SVG is a text that begins with <svg.'],
  ['page.html', EXIT.refused, '"page.html" is not an SVG: an SVG is a text that begins with <svg.'],
  ['photo.svg', EXIT.refused, '"photo.svg" holds only a photo, and a photo makes no shape. An SVG with filled or outlined shapes passes: trace the photo in a drawing tool.'],
  ['empty.svg', EXIT.refused, '"empty.svg" draws nothing. An SVG with filled or outlined shapes passes.'],
]

/** A path of so many small teeth that its text is long, or its teeth close to nothing. */
const teeth = (count: number, deep: number): string =>
  `<path fill="#c8553d" d="M${Array.from({ length: count * 2 }, (_, i) => {
    const turn = (i * Math.PI) / count
    const from = i % 2 === 0 ? 8 : 8 - deep
    return `${(12 + from * Math.cos(turn)).toFixed(4)} ${(8 + from * Math.sin(turn)).toFixed(4)}`
  }).join('L')}Z"/>`

describe('an SVG file that draws more than is read', () => {
  const crusts = (count: number): string => framed(Array.from({ length: count }, (_, i) => `<rect x="${i % 20}" y="${Math.floor(i / 20)}" width=".5" height=".5" fill="#c8553d"/>`).join(''))

  it('is refused with what is too much of it, not as one that draws nothing', async () => {
    await writeFile(path.join(root, 'long-path.svg'), framed(teeth(2000, 1)))
    for (const standing of [[], ['--standing']]) {
      const { code, err } = await inFolder('add-shape', id, '--svg', 'long-path.svg', ...standing)
      expect(code).toBe(EXIT.refused)
      expect(err).toContain('"long-path.svg" makes no shape: A <path> element was dropped: its "d" has more than 20000 characters. Change it in a drawing tool and save it again.')
    }
    expect(await shapes()).toEqual([])
  })

  it('and a photo beside it is not called the only thing that it holds', async () => {
    await writeFile(path.join(root, 'photo-path.svg'), framed(PHOTO + teeth(2000, 1)))
    const { err } = await inFolder('add-shape', id, '--svg', 'photo-path.svg')
    expect(err).toContain('"photo-path.svg" makes no shape: A <path> element was dropped')
    expect(err).not.toContain('only a photo')
  })

  it.each([
    ['add-shape', ['add-shape', '--svg', 'crusts.svg']],
    ['add-shape --standing', ['add-shape', '--svg', 'crusts.svg', '--standing']],
    ['files add', ['files', 'add', 'crusts.svg', '--diagram']],
  ])('of which a part came is not told as the whole by %s', async (_, args) => {
    await writeFile(path.join(root, 'crusts.svg'), crusts(90))
    const typed = args[0] === 'files' ? [...args, id] : [args[0], id, ...args.slice(1)]
    const { code, out, err } = await inFolder(...typed)
    expect([code, err]).toEqual([EXIT.ok, expect.stringContaining('Only the first 60 elements were kept.')])
    expect(out).toContain('Only a part of "crusts.svg" is in the shape: the warnings say what was left out.')
    await writeFile(path.join(root, 'crusts.svg'), crusts(20))
    expect((await inFolder(...typed)).out).not.toContain('Only a part')
  })

  it('says so of a drawing with a photo in it too', async () => {
    for (const standing of [[], ['--standing']]) expect((await inFolder('add-shape', id, '--svg', 'mixed.svg', ...standing)).out).toContain('Only a part of "mixed.svg" is in the shape')
  })
})

describe('a file that add-shape --svg does not take', () => {
  it.each(REFUSED)('%s is refused with what would pass, lying and standing, and nothing is added', async (file, code, said) => {
    for (const standing of [[], ['--standing']]) {
      const answer = await inFolder('add-shape', id, '--svg', file, ...standing)
      expect(answer.code).toBe(code)
      expect(answer.err).toContain(said)
      expect(answer.err).not.toMatch(/artSvg|"parts"|ops\[/)
    }
    expect(await shapes()).toEqual([])
  })

  it('a pipe is refused by its kind, and nobody waits for its writer', async () => {
    execFileSync('mkfifo', [path.join(root, 'pipe.svg')])
    const { code, err } = await inFolder('add-shape', id, '--svg', 'pipe.svg')
    expect(code).toBe(EXIT.notFound)
    expect(err).toContain('"pipe.svg" is a pipe. What passes is one SVG file')
  })

  it('a socket is refused by its kind', async () => {
    const socket = createServer()
    // The path of a socket has about a hundred characters at the most: it is made from inside its folder.
    const short = path.relative(process.cwd(), path.join(root, 's.svg'))
    await new Promise<void>((resolve) => socket.listen(short.length < 100 ? short : path.join('/proc/self/cwd', short), resolve))
    const { code, err } = await inFolder('add-shape', id, '--svg', 's.svg')
    await new Promise((resolve) => socket.close(resolve))
    expect(code).toBe(EXIT.notFound)
    expect(err).toContain('"s.svg" is a socket.')
  })

  it('a link that takes the place of the file after the look is not followed', async () => {
    const moving = path.join(root, 'moving.svg')
    await writeFile(moving, LOGO)
    meanwhile.looked = async () => {
      await rename(moving, path.join(root, 'moved.svg'))
      await symlink('moved.svg', moving)
    }
    const { code, err } = await inFolder('add-shape', id, '--svg', 'moving.svg')
    expect([meanwhile.looked, code]).toEqual([undefined, EXIT.refused])
    expect(err).toContain('"moving.svg" is a link.')
    await rm(moving)
  })

  it('a file that grows after its size was asked is read no further than the bound', async () => {
    const moving = path.join(root, 'moving.svg')
    await writeFile(moving, LOGO)
    meanwhile.opened = () => appendFile(moving, ' '.repeat(900_000))
    const { code, err } = await inFolder('add-shape', id, '--svg', 'moving.svg')
    expect([meanwhile.opened, code]).toEqual([undefined, EXIT.refused])
    expect(err).toContain('"moving.svg" is too large (more than')
    await rm(moving)
  })

  it('a photo is answered with the command that adds a photo', async () => {
    const { code, err } = await inFolder('add-shape', id, '--svg', 'shop.png')
    expect(code).toBe(EXIT.refused)
    expect(err).toContain(`"shop.png" is not an SVG. A picture like it is added with: ${commandName()} files add "shop.png" --diagram "${id}" --dir "${folder}"`)
  })

  it('a drawing in lines stands too', async () => {
    expect((await inFolder('add-shape', id, '--svg', 'lines.svg', '--standing')).code).toBe(EXIT.ok)
  })

  it('a drawing of too many outlines is refused where it is to stand, in the words of the command line, and lies flat without --standing', async () => {
    await writeFile(path.join(root, 'crumbs.svg'), framed(`<path fill="#c8553d" d="${Array.from({ length: 300 }, (_, i) => `M${i % 20} ${Math.floor(i / 20)}h.5v.5h-.5z`).join('')}"/>`))
    const { code, err } = await inFolder('add-shape', id, '--svg', 'crumbs.svg', '--standing')
    expect(code).toBe(EXIT.refused)
    expect(err).toContain('"crumbs.svg" cannot be used with --standing: this SVG makes 300 outlines, and a figure has at most 200 parts.')
    expect(err).toContain('or leave --standing out: it then lies flat.')
    expect(err).not.toMatch(/artSvg|"parts"|part 1/)
    expect((await inFolder('add-shape', id, '--svg', 'crumbs.svg')).code).toBe(EXIT.ok)
  })

  it('a drawing with an outline too fine to stand is refused by its name, with a size and without one, and lies flat without --standing', async () => {
    let seed = 7
    const near = (): number => 100 + ((seed = (seed * 48271) % 2147483647) % 5) - 2
    const knot = Array.from({ length: 1000 }, () => `${near()} ${near()}`).join(' ')
    await writeFile(path.join(root, 'knot.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2000 2000"><path fill="#f2e8cf" d="M0 0H2000V2000H0Z"/><path fill="#c8553d" d="M${knot}Z"/></svg>`)
    for (const size of [[], ['--size', '2000x20x2000']]) {
      const { code, err } = await inFolder('add-shape', id, '--svg', 'knot.svg', '--standing', ...size)
      expect(code).toBe(EXIT.refused)
      expect(err).toContain('"knot.svg" cannot be used with --standing: an outline in it is too fine to stand. Simplify it in a drawing tool, or leave --standing out: it then lies flat.')
      expect(err).not.toMatch(/artSvg|"parts"|part 1|ops\[/)
    }
    expect(await shapes()).toEqual([])
    expect((await inFolder('add-shape', id, '--svg', 'knot.svg')).code).toBe(EXIT.ok)
  })

  it('a file is refused before the diagram is asked for', async () => {
    expect((await inFolder('add-shape', 'nowhere', '--svg', 'link.svg')).err).toContain('is a link')
  })

  it.each([
    [['--svg', 'rye-bakery_logo.svg', '--concept', 'service'], '--svg gives the shape a picture of its own: leave --concept out.'],
    [['--svg', 'rye-bakery_logo.svg', '--kind', 'box'], '--svg gives the shape a picture of its own: leave --kind out.'],
    [['--concept', 'service', '--standing'], '--standing is for the drawing of --svg: give --svg <file> with it.'],
    [['--svg', ''], '--svg takes the path of an SVG file.'],
  ])('options that do not go together are a wrong command line %s', async (options, said) => {
    const { code, err } = await inFolder('add-shape', id, ...options)
    expect(code).toBe(EXIT.usage)
    expect(err).toContain(said)
  })
})

describe('files add of an SVG', () => {
  it('makes the flat shape in a diagram, stores no file, and names the command that stands one up', async () => {
    const { code, out } = await inFolder('files', 'add', 'rye-bakery_logo.svg', '--diagram', id)
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n').at(-1)).toBe(`It lies flat. To add one that stands up in 3D: ${commandName()} add-shape "${id}" --svg "rye-bakery_logo.svg" --standing --dir "${folder}"`)
    const [shape] = await shapes()
    expect(shape).toMatchObject({ kind: 'art', label: 'Rye bakery logo', size: { width: 120, depth: 80 } })
    expect(shape.file).toBeUndefined()
    expect((await readdir(folder)).filter((name) => name === 'files')).toEqual([])
  })

  it('names the shape by --label, else by --name', async () => {
    await inFolder('files', 'add', 'rye-bakery_logo.svg', '--diagram', id, '--name', 'Oven sign.svg')
    await inFolder('files', 'add', 'rye-bakery_logo.svg', '--diagram', id, '--name', 'Oven sign.svg', '--label', 'Rye')
    expect((await shapes()).map(({ label }) => label).sort()).toEqual(['Oven sign', 'Rye'])
  })

  it('writes a path that a shell would change as a place to fill in', async () => {
    const { out } = await inFolder('files', 'add', 'half $1 off.svg', '--diagram', id)
    expect(out).toContain('--svg <the file> --standing')
  })

  it('refuses a link to an SVG as add-shape does', async () => {
    expect((await inFolder('files', 'add', 'link.svg', '--diagram', id)).err).toContain('"link.svg" is a link.')
  })

  it('stores it where no diagram is named, and names the command that draws it', async () => {
    const { code, out } = await inFolder('files', 'add', 'rye-bakery_logo.svg')
    expect(code).toBe(EXIT.ok)
    expect(out).toContain('New: "rye-bakery_logo.svg"')
    expect(out.split('\n').at(-1)).toBe(`To draw it as a shape: ${commandName()} add-shape <diagram> --svg "rye-bakery_logo.svg" --dir "${folder}"`)
  })
})

describe('the catalogue', () => {
  const LINE = `A logo or any SVG file of your own: ${commandName()} add-shape <diagram> --svg logo.svg --standing. It stands in 3D; without --standing it lies flat.`

  it.each([['logo'], ['company logos'], ['SVG'], ['brand']])('ends the search for %s with the command that draws a file', async (search) => {
    expect((await command('catalogue', '--search', search)).out.split('\n').at(-1)).toBe(LINE)
  })

  it('says it once for several searches', async () => {
    const { out } = await command('catalogue', '--search', 'logo', '--search', 'queue', '--search', 'brand')
    expect(out.split(LINE)).toHaveLength(2)
    expect(out.endsWith(LINE)).toBe(true)
  })

  it('says nothing of it where neither was asked for', async () => {
    expect((await command('catalogue', '--search', 'queue')).out).not.toContain('--svg')
  })
})
