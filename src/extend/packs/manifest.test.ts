import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { marksRead, markWritten } from '../../model/formatMarks'
import { NAME, TECH } from '../../name.mjs'
import { FOLDER_KINDS, lineOf, nameOf, NO_MANIFEST, PACK_FILE, PACK_FILES_READ, PACK_LIMITS, readManifest, SERVED_KINDS } from './manifest'
import type { ManifestRead, PackSaid } from './manifest'

/** The small file of a pack, as text: the good one with what a case changes laid over it. */
function file(over: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Hello pack', about: 'Three pictures to try a pack with.', release: '1.0.0', brings: { icons: { contract: 1 } }, ...over })
}

function taken(read: ManifestRead): PackSaid {
  if (!read.ok) throw new Error(`refused: ${read.faults.join(' ')}`)
  return read.said
}

function refused(read: ManifestRead): string[] {
  if (read.ok) throw new Error('taken')
  return read.faults
}

describe('the small file of a pack', () => {
  it('says the pack: its name, one sentence, its release and what it brings', () => {
    expect(taken(readManifest(file()))).toEqual({ name: 'Hello pack', about: 'Three pictures to try a pack with.', release: '1.0.0', brings: ['icons'], left: [] })
  })

  it('is the same file when it was saved with a byte order mark', () => {
    expect(taken(readManifest(`\ufeff${file()}`)).name).toBe('Hello pack')
  })

  it('that is not JSON is refused in one sentence that shows how the file looks', () => {
    const faults = refused(readManifest('{ "format": "superglass-pack", '))
    expect(faults).toHaveLength(1)
    expect(faults[0]).toBe(
      'superglass-pack.json is not JSON, so nothing of this pack was read. It looks like { "format": "superglass-pack", "version": 1, "name": "Hello pack", "brings": { "icons": { "contract": 1 } } }.',
    )
  })

  it('that is not one object, or is not a pack\'s file, is refused', () => {
    expect(refused(readManifest('[1, 2]'))[0]).toMatch(/^superglass-pack\.json must be one JSON object; it is a list\./)
    expect(refused(readManifest(file({ format: 'superglass-extension' })))).toEqual(['This is not a pack\'s file: "format" must be "superglass-pack"; it is "superglass-extension".'])
  })

  it('reads a pack’s small file that says either word in its format as the same pack', () => {
    const said = taken(readManifest(file()))
    for (const mark of marksRead('pack')) {
      expect(taken(readManifest(file({ format: mark })))).toEqual(said)
      // To the letter: in other capitals, with a space or as the mark of a note of origin it is no pack's file.
      for (const none of [mark.toUpperCase(), `${mark} `, markWritten('origin')]) {
        expect(refused(readManifest(file({ format: none })))).toEqual([`This is not a pack's file: "format" must be "${markWritten('pack')}"; it is "${none}".`])
      }
    }
  })

  it('of a later version leaves the pack, with the one thing to do', () => {
    expect(refused(readManifest(file({ version: 2, brings: 'whatever a later file says' })))).toEqual(['This pack is version 2 of superglass-pack.json; this app reads version 1. Update Superglass to take it.'])
  })

  it('whose version is no number is refused', () => {
    expect(refused(readManifest(file({ version: '1' })))).toEqual(['"version" must be 1; it is "1".'])
  })

  it('that does not say what it brings is refused with the line to add', () => {
    const { brings: _, ...without } = JSON.parse(file()) as Record<string, unknown>
    expect(refused(readManifest(JSON.stringify(without)))).toEqual(['"brings" must say what the pack brings, like "brings": { "icons": { "contract": 1 } }; it is not there.'])
    expect(refused(readManifest(file({ brings: { icons: 1 } })))).toEqual(['"brings.icons" must name the contract its files were written for, like { "contract": 1 }; it is 1.'])
  })

  it('keeps the rest of a pack that brings a kind this app does not know', () => {
    const said = taken(readManifest(file({ brings: { icons: { contract: 1 }, sounds: { contract: 1 } } })))
    expect(said.brings).toEqual(['icons'])
    expect(said.left).toEqual(['This pack brings "sounds", which this Superglass does not know: it was left. Update Superglass to take it.'])
  })

  describe('that names views or rules among what it brings', () => {
    const CONTRACT = { contract: 1 }
    const GO_INTO_EXTENSIONS = `Views and rules go into the pack's folder "extensions": put "extensions": { "contract": 1 } under "brings" in place of "views" and "rules".`
    const notKnown = (key: string): string => `This pack brings ${JSON.stringify(key)}, which this Superglass does not know: it was left. Update Superglass to take it.`

    it.each([
      ['views', { icons: CONTRACT, views: CONTRACT }],
      ['rules', { icons: CONTRACT, rules: CONTRACT }],
      ['views, then rules', { views: CONTRACT, icons: CONTRACT, rules: CONTRACT }],
      ['rules, then views', { rules: CONTRACT, views: CONTRACT, icons: CONTRACT }],
    ])('%s: the rest is taken and one sentence says where such a file goes', (_, brings) => {
      const said = taken(readManifest(file({ brings })))
      expect(said.brings).toEqual(['icons'])
      expect(said.left).toEqual([GO_INTO_EXTENSIONS])
    })

    it('says the sentence where the first of the two keys stands in the file', () => {
      const said = taken(readManifest(file({ brings: { sounds: CONTRACT, rules: CONTRACT, icons: { contract: 3 }, views: CONTRACT } })))
      expect(said.left).toEqual([notKnown('sounds'), GO_INTO_EXTENSIONS, 'The icons of this pack were written for contract 3; this app reads contract 1 of a pack\'s icons: they were left. Update Superglass to take them.'])
    })

    it('promises nothing and names no update', () => {
      for (const word of ['yet', 'run as code', 'does not know', 'Update']) expect(GO_INTO_EXTENSIONS).not.toContain(word)
    })

    it.each([
      ['a number', 7],
      ['a text', 'costs'],
      ['null', null],
      ['a list', [1, 'two']],
      ['an object', {}],
      ['a contract of 0', { contract: 0 }],
      ['a contract of 99', { contract: 99 }],
      ['a text of 5,000 letters with a line break', `${'m'.repeat(2500)}${String.fromCharCode(0x0a)}${'w'.repeat(2499)}`],
      ['the mark of a turn from right to left', String.fromCharCode(0x202e)],
      ['an escape', String.fromCharCode(0x1b)],
    ])('never reads what stands under the key: %s', (_, under) => {
      for (const key of ['views', 'rules']) {
        const said = taken(readManifest(file({ brings: { icons: CONTRACT, [key]: under } })))
        expect(said.brings).toEqual(['icons'])
        expect(said.left).toEqual([GO_INTO_EXTENSIONS])
        expect(said.left[0]).toMatch(/^[\x20-\x7e]+$/)
      }
    })

    it.each(['Views', 'RULES', 'Rules', 'view', 'rule', 'views ', ' rules', 'viewsrules', 'extensions'])('says of the key %j what it says of any kind it does not know', (key) => {
      const said = taken(readManifest(file({ brings: { icons: CONTRACT, [key]: CONTRACT } })))
      expect(said.brings).toEqual(['icons'])
      expect(said.left).toEqual([notKnown(key)])
    })

    it('names a key that a pack can say, which is then read beside the two and changes nothing of the sentence', () => {
      const brings = JSON.parse(`{ ${GO_INTO_EXTENSIONS.slice(GO_INTO_EXTENSIONS.indexOf('"extensions": {'), GO_INTO_EXTENSIONS.indexOf('}') + 1)} }`) as Record<string, unknown>
      const said = taken(readManifest(file({ brings: { ...brings, views: CONTRACT, rules: CONTRACT } }), FOLDER_KINDS))
      expect([said.brings, said.left]).toEqual([['extensions'], [GO_INTO_EXTENSIONS]])
    })

    it('fits the row of the app: under 200 letters', () => {
      expect(GO_INTO_EXTENSIONS.length).toBeLessThan(200)
    })
  })

  it('leaves a kind that was written for a later contract, and takes the rest', () => {
    const said = taken(readManifest(file({ brings: { icons: { contract: 3 } } })))
    expect(said.brings).toEqual([])
    expect(said.left).toEqual(['The icons of this pack were written for contract 3; this app reads contract 1 of a pack\'s icons: they were left. Update Superglass to take them.'])
  })

  it('passes over a property it does not know, with a note', () => {
    const said = taken(readManifest(file({ id: 'another-pack', homepage: 'https://example.com' })))
    expect(said.brings).toEqual(['icons'])
    expect(said.left).toEqual(['Ignored the unknown property "id".', 'Ignored the unknown property "homepage".'])
  })

  it('reads "__proto__" as a word like any other: no kind, no property, nothing laid on every object', () => {
    const said = taken(readManifest('{ "format": "superglass-pack", "version": 1, "__proto__": { "polluted": true }, "brings": { "__proto__": { "contract": 1 }, "constructor": { "contract": 1 } } }'))
    expect(said.brings).toEqual([])
    expect(said.left).toEqual([
      'This pack brings "__proto__", which this Superglass does not know: it was left. Update Superglass to take it.',
      'This pack brings "constructor", which this Superglass does not know: it was left. Update Superglass to take it.',
      'Ignored the unknown property "__proto__".',
    ])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('gives its name as one line of 40 characters, the marks that turn the text taken out', () => {
    const said = taken(readManifest(file({ name: `  Hello\u202e pack\n${'x'.repeat(60)}`, about: 'a'.repeat(300), release: '1.0.0-a-very-long-word-of-a-release' })))
    expect(said.name).toBe(`Hello pack ${'x'.repeat(29)}`)
    expect(said.name).toHaveLength(PACK_LIMITS.name)
    expect(said.about).toHaveLength(120)
    expect(said.release).toBe('1.0.0-a-very-long-wo')
  })

  it('may leave its name, its sentence and its release out; one that is no text is refused', () => {
    expect(taken(readManifest('{ "format": "superglass-pack", "version": 1, "brings": {} }'))).toEqual({ name: '', about: '', release: '', brings: [], left: [] })
    expect(refused(readManifest(file({ name: ['Hello'], release: 1 })))).toEqual(['"name" must be a text; it is a list.', '"release" must be a text; it is 1.'])
  })

  it('may say when to use it and how its shapes go together: one line each, of 160 and of 240 characters', () => {
    const said = taken(readManifest(file({ use: `  When a team\u202e draws\nits own tools. ${'u'.repeat(200)}`, together: 't'.repeat(300) })))
    expect(said.use).toBe(`When a team draws its own tools. ${'u'.repeat(127)}`)
    expect(said.use).toHaveLength(PACK_LIMITS.use)
    expect(said.together).toBe('t'.repeat(240))
    expect(said.together).toHaveLength(PACK_LIMITS.together)
    expect(said.left).toEqual([])
  })

  it('has neither where the file gives none, or gives only blanks', () => {
    for (const text of [file(), file({ use: '', together: ' \n ' })]) {
      expect(Object.keys(taken(readManifest(text)))).toEqual(['name', 'about', 'release', 'brings', 'left'])
    }
  })

  it('reads "bar": false only of a pack that comes with the app: it keeps the pack off the left bar until it is ticked; any other value is left and said', () => {
    const shipped = (over: Record<string, unknown>) => taken(readManifest(file(over), ['icons'], PACK_FILE, true))
    expect(shipped({ bar: false })).toMatchObject({ bar: false, left: [] })
    expect(Object.keys(shipped({}))).not.toContain('bar')
    for (const value of [true, 'no', 0, null]) {
      const said = shipped({ bar: value })
      expect(Object.keys(said), String(value)).not.toContain('bar')
      expect(said.left, String(value)).toEqual([expect.stringMatching(/^"bar" can only be false, for a pack that stays off the left bar until it is ticked; it is .+\. It was left\.$/)])
    }
  })

  it('tells a pack that did not come with the app that "bar" is a property the app does not know, and takes nothing of it', () => {
    const said = taken(readManifest(file({ bar: false })))
    expect(said.left).toEqual(['Ignored the unknown property "bar".'])
    expect(Object.keys(said)).not.toContain('bar')
  })

  it('reads the notice only of a pack that comes with the app: one line of 600 characters at the most, and none where the file gives none', () => {
    const shipped = (over: Record<string, unknown>) => taken(readManifest(file(over), ['icons'], PACK_FILE, true))
    expect(shipped({ notice: '  Hello is a trademark\nof its owner.  ' })).toMatchObject({ notice: 'Hello is a trademark of its owner.', left: [] })
    expect(shipped({ notice: 'n'.repeat(700) }).notice).toHaveLength(PACK_LIMITS.notice)
    expect(PACK_LIMITS.notice).toBe(600)
    expect(Object.keys(shipped({ notice: ' ' }))).not.toContain('notice')
    expect(shipped({ notice: 7 })).toMatchObject({ left: ['"notice" must be a text; it is 7. It was left.'] })
  })

  it('tells a pack that did not come with the app that "notice" is a property the app does not know, and takes nothing of it', () => {
    const said = taken(readManifest(file({ notice: 'Hello is a trademark of its owner.' })))
    expect(said.left).toEqual(['Ignored the unknown property "notice".'])
    expect(Object.keys(said)).not.toContain('notice')
  })

  it('leaves a "use" or a "together" that is no text and says so: the pack is taken, as it was before these two were read', () => {
    const said = taken(readManifest(file({ use: ['often'], together: 7 })))
    expect(said).toEqual({
      name: 'Hello pack',
      about: 'Three pictures to try a pack with.',
      release: '1.0.0',
      brings: ['icons'],
      left: ['"use" must be a text; it is a list. It was left.', '"together" must be a text; it is 7. It was left.'],
    })
    expect(Object.keys(said)).not.toContain('use')
    expect(Object.keys(said)).not.toContain('together')
  })

  it('may say its author and its license: one line each, of 60 and of 40 characters; a wrong type is left and said', () => {
    const said = taken(readManifest(file({ author: `  Ada\n${'a'.repeat(80)}`, license: `MIT ${'x'.repeat(60)}` })))
    expect(said.author).toBe(`Ada ${'a'.repeat(56)}`)
    expect(said.license).toBe(`MIT ${'x'.repeat(36)}`)
    expect(said.left).toEqual([])
    const wrong = taken(readManifest(file({ author: 7, license: ['MIT'] })))
    expect(wrong.author).toBeUndefined()
    expect(wrong.license).toBeUndefined()
    expect(wrong.left).toEqual(['"author" must be a text; it is 7. It was left.', '"license" must be a text; it is a list. It was left.'])
  })

  it('keeps six ids under "samples", each once; one that is no id and what is past six is left and said', () => {
    expect(taken(readManifest(file({ samples: ['router', 'crate', 'router'] })))).toMatchObject({ samples: ['router', 'crate'], left: [] })
    const many = taken(readManifest(file({ samples: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'No Id', 7] })))
    expect(many.samples).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(taken(readManifest(file({ samples: [7] }))).left).toEqual(['1 entry of "samples" is not an id of a shape: it was left.'])
    expect(many.left).toEqual(['2 entries of "samples" are not ids of shapes: they were left.', '"samples" names 7 shapes; 6 is the most. The rest was left.'])
    const wrong = taken(readManifest(file({ samples: 'router' })))
    expect(wrong.samples).toBeUndefined()
    expect(wrong.left).toEqual(['"samples" must be a list of ids of this pack\'s shapes; it is "router". It was left.'])
    expect(taken(readManifest(file({ samples: [] }))).samples).toBeUndefined()
  })

  it('that says none of author, license and samples reads as before: no key of them and nothing left', () => {
    const said = taken(readManifest(file()))
    expect(Object.keys(said).sort()).toEqual(['about', 'brings', 'left', 'name', 'release'])
  })

  it('goes by its own name, and by its folder\'s where it gives none: 40 characters either way', () => {
    expect(nameOf({ name: 'Hello pack' }, 'hello')).toBe('Hello pack')
    expect(nameOf({ name: '' }, 'my-icons')).toBe('my-icons')
    expect(nameOf({ name: '' }, 'f'.repeat(80))).toBe('f'.repeat(PACK_LIMITS.name))
  })

  it('is read under every name that the declaration gives, today\'s first, and written under one of them; its reader says the name that it is handed, and the written name where it is handed none', () => {
    expect(PACK_FILES_READ).toEqual(TECH.packFile.read)
    expect(PACK_FILES_READ[0].startsWith(TECH.word)).toBe(true)
    expect(PACK_FILE).toBe(TECH.packFile.written)
    expect(PACK_FILES_READ).toContain(PACK_FILE)
    const sentences = (name?: string): string[] => ['{ "format": ', '[1, 2]', file({ version: 2 })].map((text) => refused(readManifest(text, undefined, name))[0])
    for (const name of PACK_FILES_READ) {
      const [noJson, noObject, later] = sentences(name)
      expect(noJson.startsWith(`${name} is not JSON, so nothing of this pack was read. It looks like { `), noJson).toBe(true)
      expect(noObject.startsWith(`${name} must be one JSON object; it is a list. It looks like { `), noObject).toBe(true)
      expect(later).toBe(`This pack is version 2 of ${name}; this app reads version 1. Update ${NAME.display} to take it.`)
    }
    expect(sentences()).toEqual(sentences(PACK_FILE))
  })

  it('has one name that is written, and a folder without it says so of itself with that name', () => {
    expect(PACK_FILE).toBe('superglass-pack.json')
    expect(NO_MANIFEST).toBe('no superglass-pack.json: taken as a folder of pictures')
  })
})

describe('the icon set that a pack says it brings', () => {
  const small = (iconSet: unknown): string => JSON.stringify({ format: 'superglass-pack', version: 1, name: 'Mine', brings: { iconSet } })

  it('is taken by an install and by the reader of a pack that stands in a workspace alike: they read one list of kinds', () => {
    expect(SERVED_KINDS).toEqual(['icons', 'shapes', 'iconSet'])
    expect(readManifest(small({ contract: 1 }), SERVED_KINDS)).toMatchObject({ ok: true, said: { brings: ['iconSet'], left: [] } })
    // A reader that is not handed the kind leaves it, as one that this app does not know.
    expect(readManifest(small({ contract: 1 }), ['icons', 'shapes'])).toMatchObject({ ok: true, said: { brings: [], left: [expect.stringContaining('"iconSet", which this')] } })
  })

  it('names in the example of a fault every kind that the reader takes, the icon set among them', () => {
    for (const broken of ['{', '[]', JSON.stringify({ format: 'superglass-pack', version: 1, brings: 7 })]) {
      const read = readManifest(broken, SERVED_KINDS)
      expect(!read.ok && read.faults.join(' ')).toContain('"brings": { "icons": { "contract": 1 }, "shapes": { "contract": 1 }, "iconSet": { "contract": 1 } }')
    }
  })

  it('leaves "order" and "lines" of a pack that a person installs, each with a sentence, and takes the set', () => {
    const read = readManifest(small({ contract: 1, order: 3, lines: 'freehand' }), SERVED_KINDS)
    expect(read).toMatchObject({ ok: true, said: { brings: ['iconSet'] } })
    expect(read.ok && read.said.left).toEqual([
      `"brings.iconSet" says "order": only an icon set that comes with ${NAME.display} says it. It was left.`,
      `"brings.iconSet" says "lines": only an icon set that comes with ${NAME.display} says it. It was left.`,
    ])
  })

  it('reads the small file of each of the eight sets that ship as before: the set is taken and nothing is left', () => {
    const builtin = new URL('../../../builtin/', import.meta.url)
    const sets = readdirSync(builtin).flatMap((folder) => {
      const file = new URL(`${folder}/${PACK_FILE}`, builtin)
      if (!existsSync(file)) return []
      const text = readFileSync(file, 'utf8')
      return Object.hasOwn((JSON.parse(text) as { brings: object }).brings, 'iconSet') ? [[folder, readManifest(text, ['shapes', 'iconSet'], PACK_FILE, true)] as const] : []
    })
    expect(sets.map(([folder]) => folder).sort()).toEqual(['factory-floor', 'hand-drawn', 'notation', 'pictograms', 'schematic', 'silhouettes', 'slate', 'tiles'])
    for (const [, read] of sets) expect(read).toMatchObject({ ok: true, said: { brings: expect.arrayContaining(['iconSet']), left: [] } })
  })
})

describe('the name and the sentence of a pack, as its small file writes them', () => {
  const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
  const [NON_JOINER, JOINER, FILLER] = [sign(0x200c), sign(0x200d), sign(0x3164)]
  const FAMILY = sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467)
  /** A Persian word of two parts with the non-joiner between them, and a Hindi word with a joiner after its virama. */
  const PERSIAN = sign(0x06a9, 0x062a, 0x0627, 0x0628, 0x200c, 0x0647, 0x0627)
  const HINDI = sign(0x0915, 0x094d, 0x200d, 0x0937)
  /** What a pack writes with signs that draw nothing because its words draw as they are written only with them. */
  const AS_WRITTEN: [what: string, written: string][] = [
    ['an emoji of several pictures', FAMILY],
    ['a heart drawn as a picture', sign(0x2764, 0xfe0f)],
    ['a key cap', sign(0x32, 0xfe0f, 0x20e3)],
    ['the flag of Wales', sign(0x1f3f4, 0xe0067, 0xe0062, 0xe0077, 0xe006c, 0xe0073, 0xe007f)],
    ['a Hindi word with a joiner', HINDI],
    ['a Mongolian word with its vowel separator', sign(0x1830, 0x1820, 0x1837, 0x180e, 0x1820)],
    ['an ideograph with a selector of a variant', sign(0x845b, 0xe0100, 0x98fe)],
    ['two words of braille with the pattern with no dot between them', sign(0x2813, 0x2811, 0x2800, 0x2807, 0x2815)],
    ['a Persian word of two parts', PERSIAN],
  ]
  /** The name and the sentence that the reader says of a small file that writes `text` as both. */
  const bothOf = (text: string): string[] => {
    const { name, about } = taken(readManifest(file({ name: text, about: text })))
    return [name, about]
  }
  const nameOfFile = (name: string): string => taken(readManifest(file({ name }))).name
  const sentenceOf = (about: string): string => taken(readManifest(file({ about }))).about

  it.each(AS_WRITTEN)('keep %s to the unit', (_, written) => {
    expect(bothOf(`Yard ${written}`)).toEqual([`Yard ${written}`, `Yard ${written}`])
  })

  it('keep each of the two joiners between two letters, and lose it at an end, beside a blank and where three stand in a row', () => {
    for (const joiner of [NON_JOINER, JOINER]) {
      expect(bothOf(`a${joiner}b`)).toEqual([`a${joiner}b`, `a${joiner}b`])
      expect([`${joiner}ab`, `ab${joiner}`, `a ${joiner}b`, `a${joiner} b`, `a${joiner.repeat(3)}b`].flatMap(bothOf)).toEqual(['ab', 'ab', 'ab', 'ab', 'a b', 'a b', 'a b', 'a b', 'ab', 'ab'])
    }
  })

  it('hold no sign that draws nothing: of more than 4,000 such signs, each between two letters, before them and after them, none stays but the two joiners between the two letters', () => {
    const DRAWS_NOTHING = /[\p{Default_Ignorable_Code_Point}\u2800\ufff9-\ufffb]/u
    const stays: string[] = []
    let signs = 0
    for (let code = 0; code <= 0x10ffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue
      const one = sign(code)
      if (!DRAWS_NOTHING.test(one)) continue
      signs += 1
      for (const [where, text] of [['between', `a${one}b`], ['before', `${one}ab`], ['after', `ab${one}`]]) {
        const [name, about] = bothOf(text)
        if (name !== 'ab' || about !== 'ab') stays.push(`${code.toString(16)} ${where}`)
      }
    }
    expect(signs).toBeGreaterThan(4000)
    expect(stays).toEqual(['200c between', '200d between'])
  })

  it('are measured without such signs: 39 letters, five fillers and a letter are a name of 40 letters, and 119 fillers before a word leave the word whole', () => {
    expect(nameOfFile(`${'n'.repeat(39)}${FILLER.repeat(5)}m`)).toBe(`${'n'.repeat(39)}m`)
    expect(sentenceOf(`${FILLER.repeat(119)}Lanterns`)).toBe('Lanterns')
  })

  it('are none where nothing of them draws: the pack then goes by the name of its folder', () => {
    const said = taken(readManifest(file({ name: FILLER.repeat(40), about: `${FILLER} ${JOINER}` })))
    expect([said.name, said.about]).toEqual(['', ''])
    expect(nameOf(said, 'lantern-yard')).toBe('lantern-yard')
  })

  it('end a sentence that is cut with the mark of a cut inside its 120 characters, and leave one of 120 as it is', () => {
    expect(sentenceOf('s'.repeat(121))).toBe(`${'s'.repeat(119)}…`)
    expect(sentenceOf('s'.repeat(120))).toBe('s'.repeat(120))
  })

  it('end a sentence that is cut inside a joined emoji with a whole picture and the mark', () => {
    expect(sentenceOf(`${'s'.repeat(116)}${FAMILY}`)).toBe(`${'s'.repeat(116)}${sign(0x1f468)}…`)
  })

  it('cut a name of more than 40 characters with no mark, and leave no joiner at its end', () => {
    expect(nameOfFile('n'.repeat(41))).toBe('n'.repeat(40))
    expect(nameOfFile(`${'n'.repeat(39)}${JOINER}mm`)).toBe('n'.repeat(39))
  })

  it('read 3,000 seeded names and sentences of plain letters, digits, blanks and marks as a line of the file is read, to the byte', () => {
    const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789      .,;:!?()[]<>&\'"/-_+=*#%@$^`~|\\{}'
    let state = 2721
    const below = (most: number): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return Math.floor((state / 4294967296) * most)
    }
    const written = (most: number): string => Array.from({ length: 1 + below(most) }, () => PLAIN[below(PLAIN.length)]).join('')
    const differs: string[] = []
    for (let at = 0; at < 3000; at += 1) {
      const [name, about] = [written(PACK_LIMITS.name), written(120)]
      const said = taken(readManifest(file({ name, about })))
      if (said.name !== lineOf({ name }, 'name', PACK_LIMITS.name, []) || said.about !== lineOf({ about }, 'about', 120, [])) differs.push(`${name} | ${about}`)
    }
    expect(differs).toEqual([])
  })
})
