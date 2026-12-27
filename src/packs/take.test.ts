import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { comesWith } from './said'
import { shapesInOrder, takePack } from './take'
import type { PackFound } from './take'
import type { ShapeLists } from './shape'

const LISTS: ShapeLists<'box', 'Agents' | 'Tools'> = { kinds: ['box'], groups: ['Agents', 'Tools'], hasGlyph: () => false }

const manifest = (more: object = {}): string => JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Hello pack', about: 'Two shapes.', release: '1.0.0', brings: { shapes: { contract: 1 } }, ...more })
const shape = (name: string, more: object = {}): string => JSON.stringify({ name, hint: `What ${name} is for`, group: 'Agents', kind: 'box', ...more })

const HELLO: PackFound = {
  id: 'hello',
  manifest: manifest(),
  shapes: [
    { id: 'router', text: shape('Router', { order: 20 }) },
    { id: 'planner', text: shape('Planner', { order: 10 }) },
  ],
}

describe('taking a pack', () => {
  it('takes what the small file says of the pack, and its shapes, on the shipped road', () => {
    const taken = takePack(HELLO, 'shipped', LISTS)
    expect(taken).toMatchObject({ id: 'hello', name: 'Hello pack', about: 'Two shapes.', release: '1.0.0', brings: ['shapes'], left: [], faults: [] })
    expect(taken.shapes.map((one) => one.name)).toEqual(['Planner', 'Router'])
  })

  it('gives the shapes by their order, one that names none last, and by id where two are level', () => {
    const files = [
      { id: 'zebra', text: shape('Zebra') },
      { id: 'late', text: shape('Late', { order: 30 }) },
      { id: 'b-level', text: shape('B', { order: 10 }) },
      { id: 'a-level', text: shape('A', { order: 10 }) },
      { id: 'apple', text: shape('Apple') },
    ]
    expect(takePack({ ...HELLO, shapes: files }, 'shipped', LISTS).shapes.map((one) => one.id)).toEqual(['a-level', 'b-level', 'late', 'apple', 'zebra'])
  })

  it('takes when to use the pack and how its shapes go together where the small file says them, and has neither where it does not', () => {
    const said = { use: 'When a drawing needs a planner.', together: 'A planner hands its plan to a router.' }
    expect(takePack({ ...HELLO, manifest: manifest(said) }, 'shipped', LISTS)).toMatchObject({ ...said, left: [], faults: [] })
    for (const without of [takePack(HELLO, 'shipped', LISTS), takePack({ ...HELLO, manifest: manifest({ ...said, version: 'one' }) }, 'shipped', LISTS)]) {
      expect(Object.keys(without)).not.toContain('use')
      expect(Object.keys(without)).not.toContain('together')
    }
  })

  it('goes by its folder where the small file gives no name', () => {
    expect(takePack({ ...HELLO, manifest: manifest({ name: undefined }) }, 'shipped', LISTS).name).toBe('hello')
  })

  it('leaves a shape whose file has a fault, says why under the name of the file, and takes the rest', () => {
    const files = [...HELLO.shapes, { id: 'robot', text: shape('Robot', { group: 'Robots' }) }]
    const taken = takePack({ ...HELLO, shapes: files }, 'shipped', LISTS)
    expect(taken.shapes.map((one) => one.id)).toEqual(['planner', 'router'])
    expect(taken.left).toEqual(['shapes/robot.json was left: "group" must be one of the families of the Library (Agents, Tools); it is "Robots".'])
    expect(taken.faults).toEqual([])
  })

  it('takes a shape whose file is called constructor under that id, and leaves every other name that all objects have, each with why', () => {
    const names = Object.getOwnPropertyNames(Object.prototype)
    const taken = takePack({ ...HELLO, shapes: names.map((id) => ({ id, text: shape('Named') })) }, 'shipped', LISTS)
    expect(taken.shapes.map((one) => one.id)).toEqual(['constructor'])
    expect(taken.faults).toEqual([])
    expect(taken.left.map((line) => line.split(' was left: ')[0]).sort()).toEqual(names.filter((name) => name !== 'constructor').map((name) => `shapes/${name}.json`).sort())
  })

  it("says what a shape's file left, under the name of the file", () => {
    const taken = takePack({ ...HELLO, shapes: [{ id: 'router', text: shape('Router', { icon: 'router.svg' }) }] }, 'shipped', LISTS)
    expect(taken.left).toEqual(['shapes/router.json: Ignored the unknown property "icon".'])
    expect(taken.shapes).toHaveLength(1)
  })

  it('brings nothing where the small file has a fault', () => {
    const taken = takePack({ ...HELLO, manifest: manifest({ version: 'one' }) }, 'shipped', LISTS)
    expect(taken).toMatchObject({ id: 'hello', name: 'hello', brings: [], shapes: [], left: [] })
    expect(taken.faults).toEqual(['"version" must be 1; it is "one".'])
  })

  it('reads no shape of a pack that does not say it brings shapes', () => {
    const taken = takePack({ ...HELLO, manifest: manifest({ brings: { iconSet: { contract: 1 } } }) }, 'shipped', LISTS)
    expect(taken).toMatchObject({ brings: ['iconSet'], shapes: [], left: [] })
  })
})

describe('trust is the road a pack came by, never a word of the pack', () => {
  it('reads no shape of a pack a person copied in, and says that its shapes were left', () => {
    const taken = takePack(HELLO, 'copied', LISTS)
    expect(taken).toMatchObject({ brings: [], shapes: [], faults: [] })
    expect(taken.left).toEqual(['This pack brings "shapes", which this Superglass does not know: it was left. Update Superglass to take it.'])
  })

  it('takes no word of a pack as a claim to have come with the app', () => {
    const taken = takePack({ ...HELLO, manifest: manifest({ builtIn: true, road: 'shipped' }) }, 'copied', LISTS)
    expect(taken.shapes).toEqual([])
    expect(taken.left).toContain('Ignored the unknown property "builtIn".')
    expect(taken.left).toContain('Ignored the unknown property "road".')
  })

  it('takes "bar": false on the shipped road alone: a pack that a person copied and that says it is told that the app does not know the property', () => {
    const says = { ...HELLO, manifest: manifest({ bar: false }) }
    expect(takePack(says, 'shipped', LISTS)).toMatchObject({ bar: false, left: [] })
    const copied = takePack(says, 'copied', LISTS)
    expect(copied.left).toContain('Ignored the unknown property "bar".')
    expect(Object.keys(copied)).not.toContain('bar')
  })

  it('takes a notice on the shipped road alone: a pack that a person copied and that says one is told that the app does not know the property', () => {
    const says = { ...HELLO, manifest: manifest({ notice: 'Hello is a trademark of its owner.' }) }
    expect(takePack(says, 'shipped', LISTS)).toMatchObject({ notice: 'Hello is a trademark of its owner.', left: [] })
    const copied = takePack(says, 'copied', LISTS)
    expect(copied.left).toContain('Ignored the unknown property "notice".')
    expect(Object.keys(copied)).not.toContain('notice')
  })

  it('is the one reader that says a small file came with the app: every other call of the reader, the server\'s two among them, hands it three arguments at the most', () => {
    const root = resolve(import.meta.dirname, '../..')
    const calls = ['src', 'server', 'cli', 'mcp'].flatMap((folder) => sourcesOf(folder)).flatMap((file) => (readFileSync(resolve(root, file), 'utf8').match(/\breadManifest\([^\n]*/g) ?? []).map((call) => `${file}: ${call}`))
    expect(calls.filter((call) => !call.startsWith('src/extend/packs/manifest.ts')).sort()).toEqual([
      'server/packInstall/look.ts: readManifest(textIn(bytes), kinds, small.name)',
      'server/packs.ts: readManifest(text, FOLDER_KINDS, name)',
      'src/extend/packs/archive.ts: readManifest(smallFileText(small.data), FOLDER_KINDS, small.name)',
      "src/packs/take.ts: readManifest(found.manifest, READS[road], PACK_FILE, road === 'shipped')",
    ])
  })

  it('is named by one place of the app: the model, as it reads the folders of builtin/', () => {
    const root = resolve(import.meta.dirname, '../..')
    const callers = sourcesOf('src').filter((file) => file !== 'src/packs/take.ts' && /\btakePack\(/.test(readFileSync(resolve(root, file), 'utf8')))
    expect(callers).toEqual(['src/model/defaults.ts'])
    const calls = readFileSync(resolve(root, 'src/model/defaults.ts'), 'utf8').match(/\btakePack\([^\n]*/g)
    expect(calls).toHaveLength(1)
    expect(calls?.[0]).toMatch(/^takePack\(found, 'shipped', /)
  })
})

describe('what File, Extensions says of the packs that come with the app', () => {
  const kiro = takePack({ ...HELLO, manifest: manifest({ name: 'Kiro' }) }, 'shipped', LISTS)
  const one = takePack({ ...HELLO, manifest: manifest({ name: 'Strands' }), shapes: HELLO.shapes.slice(0, 1) }, 'shipped', LISTS)
  const set = takePack({ ...HELLO, manifest: manifest({ name: 'Slate', brings: { iconSet: { contract: 1 } } }) }, 'shipped', LISTS)

  it('counts the shapes, the packs that hold them and the shape themes, in one sentence', () => {
    expect(comesWith([kiro, one, set, set])).toBe('Comes with Superglass: 3 shapes in 2 packs, and 2 icon sets')
  })

  it('says one of a thing as one', () => {
    expect(comesWith([one, set])).toBe('Comes with Superglass: 1 shape in 1 pack, and 1 icon set')
  })

  it('says nothing of what no pack brings', () => {
    expect(comesWith([kiro])).toBe('Comes with Superglass: 2 shapes in 1 pack')
    expect(comesWith([set])).toBe('Comes with Superglass: 1 icon set')
  })

  it('writes a count past 999 with a comma', () => {
    const large = { ...kiro, shapes: Array.from({ length: 1000 }, () => kiro.shapes[0]) }
    expect(comesWith([large, one])).toBe('Comes with Superglass: 1,001 shapes in 2 packs')
    expect(comesWith([large])).toBe('Comes with Superglass: 1,000 shapes in 1 pack')
  })
})

describe('the shapes of several packs as one list', () => {
  const more: PackFound = {
    id: 'more',
    manifest: manifest({ name: 'More' }),
    shapes: [
      { id: 'sorter', text: shape('Sorter', { order: 15 }) },
      { id: 'zebra', text: shape('Zebra') },
      { id: 'ant', text: shape('Ant') },
      { id: 'level', text: shape('Level', { order: 20 }) },
    ],
  }

  it("stand by the order their files say, whatever pack each is of: one that says none last, and by id where two are level", () => {
    const packs = [takePack(more, 'shipped', LISTS), takePack(HELLO, 'shipped', LISTS)]
    expect(shapesInOrder(packs).map((one) => one.id)).toEqual(['planner', 'sorter', 'level', 'router', 'ant', 'zebra'])
  })

  it("keeps the order each shape's file says beside the pack, by the shape's id", () => {
    expect([...takePack(more, 'shipped', LISTS).orders]).toEqual([['sorter', 15], ['level', 20]])
  })
})

describe('a picture beside a shape', () => {
  const PICTURE = '<svg viewBox="0 0 120 80"><rect x="2" y="2" width="116" height="76" fill="#825cf6" data-role="body"/></svg>'
  const WITH_ZONE: ShapeLists<'box' | 'zone', 'Agents' | 'Tools'> = { kinds: ['box', 'zone'], groups: ['Agents', 'Tools'], hasGlyph: () => false }
  const drawn = (pictures: PackFound['pictures']): PackFound => ({ ...HELLO, pictures })

  it('leaves a picture whose tag is a name of every object, with the sentence of an unknown tag', () => {
    const taken = takePack(drawn([{ id: 'planner', text: PICTURE.replace('</svg>', '<Constructor d="M0 0L5 5"/></svg>') }]), 'shipped', LISTS)
    expect([...taken.pictures]).toEqual([])
    expect(taken.faults).toEqual([])
    expect(taken.left).toEqual([expect.stringContaining('its shape is drawn as its outline: <constructor> is not part of the artwork format and was ignored.')])
  })

  it("is handed on under its shape's id on the shipped road, as the text that its file holds", () => {
    const taken = takePack(drawn([{ id: 'planner', text: PICTURE }]), 'shipped', LISTS)
    expect([...taken.pictures]).toEqual([['planner', PICTURE]])
    expect(taken.left).toEqual([])
    expect(taken.shapes.map((one) => one.id)).toEqual(['planner', 'router'])
  })

  it('with a gradient said in the box of its element is the look of its shape, and nothing is left', () => {
    const stops = '<stop offset="0%" stop-color="#825cf6"/><stop offset="100%" stop-color="#1b2a4a"/>'
    const fading = `<svg viewBox="0 0 120 80"><defs><linearGradient id="dusk" x2="0%" y2="100%">${stops}</linearGradient></defs><rect x="2" y="2" width="116" height="76" fill="url(#dusk)" data-role="body"/></svg>`
    const taken = takePack(drawn([{ id: 'planner', text: fading }]), 'shipped', LISTS)
    expect([...taken.pictures]).toEqual([['planner', fading]])
    expect(taken.left).toEqual([])
  })

  it('that the format does not read whole is left with one sentence, and its shape is taken without it', () => {
    const taken = takePack(drawn([{ id: 'planner', text: '<svg viewBox="0 0 120 80"><text>Planner</text></svg>' }, { id: 'router', text: 'no picture at all' }]), 'shipped', LISTS)
    expect([...taken.pictures]).toEqual([])
    expect(taken.shapes.map((one) => one.id)).toEqual(['planner', 'router'])
    expect(taken.left).toHaveLength(2)
    expect(taken.left[0]).toMatch(/^shapes\/planner\.svg was left and its shape is drawn as its outline: \S.*\.$/)
    expect(taken.left[1]).toMatch(/^shapes\/router\.svg was left and its shape is drawn as its outline: \S.*\.$/)
  })

  it('with no file of a shape beside it is said and not handed on', () => {
    const taken = takePack(drawn([{ id: 'ghost', text: PICTURE }]), 'shipped', LISTS)
    expect([...taken.pictures]).toEqual([])
    expect(taken.left).toEqual(['shapes/ghost.svg was left: it is the picture of a shape, and no shape was taken from shapes/ghost.json.'])
  })

  it('beside a zone is left: a zone is a region whatever stands beside its file', () => {
    const found: PackFound = { ...HELLO, shapes: [{ id: 'area', text: shape('Area', { kind: 'zone' }) }], pictures: [{ id: 'area', text: PICTURE }] }
    const taken = takePack(found, 'shipped', WITH_ZONE)
    expect([...taken.pictures]).toEqual([])
    expect(taken.left).toEqual(['shapes/area.svg was left: a zone is drawn as a region and shows no picture.'])
  })

  it('is not read on the copied road, whatever the folder was found with: nothing is handed on and nothing is said of it', () => {
    const copied = takePack(drawn([{ id: 'planner', text: PICTURE }, { id: 'ghost', text: PICTURE }]), 'copied', LISTS)
    expect([...copied.pictures]).toEqual([])
    expect(copied.left).toEqual(takePack(HELLO, 'copied', LISTS).left)
  })

  it('a pack with a fault, and a pack that brings no shapes, hand on none', () => {
    expect([...takePack({ ...drawn([{ id: 'planner', text: PICTURE }]), manifest: '{' }, 'shipped', LISTS).pictures]).toEqual([])
  })
})
