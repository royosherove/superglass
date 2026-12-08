import { describe, expect, it } from 'vitest'
import { Companions, NAME_BYTES } from './beside'
import type { Beside } from './index'
import { MODEL_LIMITS, NAME_CUT } from './limits'

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
const MTL = Array.from(bytes('.mtl'))
const beside = (...names: string[]): Beside[] => names.map((name) => ({ name, file: new Blob([`the bytes of ${name}`]) }))
const textOf = async (file: Blob | null): Promise<string | null> => (file ? new TextDecoder().decode(await file.arrayBuffer()) : null)
/** What a look for one name in a list comes to: the file's text, and what is said back. */
async function looked(names: string[], name: string): Promise<{ found: string | null; said: object }> {
  const companions = new Companions(beside(...names), 1000)
  return { found: await textOf(companions.find(bytes(name), 1000)), said: companions.said() }
}

describe('a file that another names is looked for among the files of its drop', () => {
  it.each([
    ['its name as it is written', 'part.mtl'],
    ['the last part of a path', 'materials/red/part.mtl'],
    ['the last part of a path that begins at its own folder', './part.mtl'],
    ['the last part of a path of Windows', 'materials\\part.mtl'],
    ['the last part after a drive of Windows, which is no scheme', 'C:\\parts\\part.mtl'],
    ['the last part after a drive and two points, which are one part and no folder above', 'C:..\\part.mtl'],
    ['whatever the case of its letters', 'PART.Mtl'],
    ['with its percent signs undone', 'p%61rt%2Emtl'],
  ])('by %s', async (_, name) => {
    expect(await looked(['notes.pdf', 'part.mtl'], name)).toEqual({ found: 'the bytes of part.mtl', said: { took: [1] } })
  })

  it('a name of the list in capital letters is met by small ones', async () => {
    expect(await looked(['Part.MTL'], 'part.mtl')).toEqual({ found: 'the bytes of Part.MTL', said: { took: [0] } })
  })

  it('as it is written before its percent signs are undone, and a percent sign that two digits of sixteen do not follow stays', async () => {
    expect((await looked(['a b.mtl', 'a%20b.mtl'], 'a%20b.mtl')).said).toEqual({ took: [1] })
    expect((await looked(['a b.mtl'], 'a%20b.mtl')).said).toEqual({ took: [0] })
    expect((await looked(['100%.mtl', '5%zz.mtl'], '5%zz.mtl')).said).toEqual({ took: [1] })
    expect((await looked(['100%.mtl'], '100%.mtl')).said).toEqual({ took: [0] })
  })

  it.each<[string, string[]]>([
    ['that are named as it is written', ['part.mtl', 'notes.pdf', 'part.mtl']],
    ['that each differ from it in the case of a letter, where none is named as it is written', ['Part.MTL', 'PART.mtl']],
    ['that are named as it is written, beside a third that differs in the case of a letter', ['part.mtl', 'Part.mtl', 'part.mtl']],
  ])('two files %s are nobody\'s: a file has no folder to say whose it is, so neither is handed out and the name is said back as one that two files have', async (_, names) => {
    expect(await looked(names, 'materials/part.mtl')).toEqual({ found: null, said: { twice: ['part.mtl'] } })
  })

  it('two names that differ only in the case of a letter are two names: the one file that is named as the name is written is handed out, wherever it lies in the list', async () => {
    expect(await looked(['Part.mtl', 'part.mtl'], 'materials/Part.mtl')).toEqual({ found: 'the bytes of Part.mtl', said: { took: [0] } })
    expect(await looked(['part.mtl', 'Part.mtl'], 'materials/Part.mtl')).toEqual({ found: 'the bytes of Part.mtl', said: { took: [1] } })
    expect(await looked(['PART.MTL', 'part.mtl', 'Part.mtl'], 'part.mtl')).toEqual({ found: 'the bytes of part.mtl', said: { took: [1] } })
    // So too once its percent signs are undone: the file that is named as the undone name is written.
    expect(await looked(['A B.MTL', 'a b.mtl'], 'a%20b.mtl')).toEqual({ found: 'the bytes of a b.mtl', said: { took: [1] } })
  })

  it.each(['two.gltf', 'two.GLB', 'two.obj'])('a file that is named so but for the case of a letter is not taken where another model of the drop, %s, looks for files beside itself: it may be the one that model names as written, and the name is said as one that did not come', async (model) => {
    expect(await looked([model, 'Scene.bin'], 'scene.bin')).toEqual({ found: null, said: { missed: ['scene.bin'] } })
    expect(await looked([model, 'Scene.bin', 'SCENE.bin'], 'scene.bin')).toEqual({ found: null, said: { missed: ['scene.bin'] } })
    expect(await looked([model, 'Scene.bin'], 'Scene.bin')).toEqual({ found: 'the bytes of Scene.bin', said: { took: [1] } })
    expect(await looked(['two.txt', 'Scene.bin'], 'scene.bin')).toEqual({ found: 'the bytes of Scene.bin', said: { took: [1] } })
  })

  it('a name that two files have is not looked for a second time with its percent signs undone', async () => {
    expect(await looked(['a%20b.mtl', 'a b.mtl', 'a%20b.mtl'], 'a%20b.mtl')).toEqual({ found: null, said: { twice: ['a%20b.mtl'] } })
    expect(await looked(['a b.mtl', 'a b.mtl'], 'a%20b.mtl')).toEqual({ found: null, said: { twice: ['a%20b.mtl'] } })
  })

  it('the one file of an ending is none where two files have that ending, of one name or of two: nothing is handed out, and nothing is said', () => {
    for (const names of [['part.mtl', 'part.mtl'], ['one.mtl', 'other.MTL']]) {
      const companions = new Companions(beside(...names), 1000)
      expect(companions.findOnly(MTL, 1000)).toBeNull()
      expect(companions.said()).toEqual({})
    }
    expect(new Companions(beside('notes.pdf', 'one.MTL'), 1000).findOnly(MTL, 1000)?.size).toBe('the bytes of one.MTL'.length)
  })

  it.each([
    ['climbs out of its folder', '../part.mtl'],
    ['climbs out of a folder inside', 'materials/../part.mtl'],
    ['climbs with a backslash', '..\\part.mtl'],
    ['climbs after a drive of Windows', 'C:..\\..\\part.mtl'],
    ['climbs from the root of a drive', 'c:/../part.mtl'],
    ['ends in the folder above', 'materials/..'],
    ['climbs once its percent signs are undone', '%2e%2e/part.mtl'],
    ['begins at the root', '/part.mtl'],
    ['begins at the root of a share', '\\\\server\\part.mtl'],
    ['begins at the root once its percent signs are undone', '%2Fpart.mtl'],
    ['has the scheme of the web', 'https://elsewhere.invalid/part.mtl'],
    ['has the scheme of a file', 'file:part.mtl'],
    ['has a scheme with a hyphen', 'x-y://host/part.mtl'],
    ['has a scheme that begins with a digit', '1x://host/part.mtl'],
    ['has a scheme and no slash', 'view-source:part.mtl'],
    ['has a scheme once its percent signs are undone', 'blob%3Apart.mtl'],
    ['ends in a slash', 'part.mtl/'],
    ['is empty', ''],
    ['is longer than a name may be', `${'a'.repeat(NAME_BYTES - 7)}/part.mtl`],
  ])('a name that %s is never looked up, and is not said back', async (_, name) => {
    expect(await looked(['part.mtl'], name)).toEqual({ found: null, said: {} })
  })

  it('a name of 255 bytes is the longest that is looked up', async () => {
    expect((await looked(['part.mtl'], `${'a'.repeat(NAME_BYTES - 9)}/part.mtl`)).said).toEqual({ took: [0] })
  })

  it('the last part alone is ever held against the list: a name on a drive with no folder finds a file of that whole name and no other', async () => {
    expect(await looked(['part.mtl'], 'C:part.mtl')).toEqual({ found: null, said: { missed: ['C:part.mtl'] } })
    expect((await looked(['part.mtl', 'C:part.mtl'], 'C:part.mtl')).said).toEqual({ took: [1] })
  })

  it('only there: with no file beside it, every name is missed', async () => {
    expect(await looked([], 'part.mtl')).toEqual({ found: null, said: { missed: ['part.mtl'] } })
  })
})

describe('what was looked for and not found is said back', () => {
  it('by its last part, in the letters that are printed: any other sign is a question mark, and a letter of several bytes is one', async () => {
    expect((await looked([], 'materials/pi\u00e8ce \u202e\u0007\t\u05d3.mtl')).said).toEqual({ missed: ['pi?ce ????.mtl'] })
  })

  it('once, however often it was looked for; and a name with no letter that can be said is not said', async () => {
    const companions = new Companions(beside('here.mtl'), 1000)
    for (const name of ['gone.mtl', 'materials/gone.mtl', 'GONE.mtl', 'gone.mtl']) companions.find(bytes(name), 10)
    companions.find(Uint8Array.of(0x80, 0xbf), 10)
    expect(companions.said()).toEqual({ missed: ['gone.mtl', 'GONE.mtl'] })
  })

  it('by its last 60 letters, where its ending is, after the sign of a name that had more: a name of 254 letters; one of 60 is said whole', async () => {
    expect((await looked([], `${'n'.repeat(250)}.mtl`)).said).toEqual({ missed: [`${NAME_CUT}${'n'.repeat(MODEL_LIMITS.nameLetters - 4)}.mtl`] })
    expect((await looked([], `${'n'.repeat(98)}pi\u00e8ce \u202e.mtl`)).said).toEqual({ missed: [`${NAME_CUT}${'n'.repeat(49)}pi?ce ?.mtl`] })
    expect((await looked([], `${'n'.repeat(56)}.mtl`)).said).toEqual({ missed: [`${'n'.repeat(56)}.mtl`] })
  })

  it('eight names at the most, and sixteen looks a read: the seventeenth finds nothing, though the file is there', async () => {
    const companions = new Companions(beside('here.mtl'), 1000)
    for (let n = 0; n < 15; n++) companions.find(bytes(`gone${n}.mtl`), 10)
    expect(companions.find(bytes('here.mtl'), 10)).not.toBeNull()
    expect(companions.find(bytes('here.mtl'), 10)).toBeNull()
    expect(companions.said()).toEqual({ took: [0], missed: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `gone${n}.mtl`) })
  })
})

describe('the bytes of a companion count towards the bound of reading', () => {
  it('no more of it is handed out than is asked, nor than is left of the bound after the file\'s own bytes', async () => {
    const companions = new Companions(beside('a.bin', 'b.bin'), 25)
    expect(companions.find(bytes('a.bin'), 10)?.size).toBe(10)
    expect(await textOf(companions.find(bytes('b.bin'), 1000))).toBe('the bytes of b.')
    // Nothing is left: a file that was handed out before is handed out again as far as it was counted, and no further.
    expect(companions.find(bytes('a.bin'), 1000)?.size).toBe(10)
    expect(companions.room).toBe(0)
    expect(companions.said()).toEqual({ took: [0, 1] })
  })

  it('a file counts once, by the longest stretch of it that was handed out, however often and by whichever of its names it is asked for', async () => {
    const companions = new Companions(beside('a.bin', 'b.bin'), 25)
    expect(companions.find(bytes('a.bin'), 10)?.size).toBe(10)
    expect(companions.find(bytes('./A.BIN'), 10)?.size).toBe(10)
    expect(companions.room).toBe(15)
    expect(companions.find(bytes('a.bin'), 12)?.size).toBe(12)
    expect(companions.room).toBe(13)
    expect(await textOf(companions.find(bytes('b.bin'), 1000))).toBe('the bytes of ')
    expect(companions.said()).toEqual({ took: [0, 1] })
  })

  it('a file that is itself over the bound leaves nothing', () => {
    expect(new Companions(beside('a.bin'), -5).find(bytes('a.bin'), 1000)?.size).toBe(0)
  })

  it.each([-1, -1000, Number.NEGATIVE_INFINITY, Number.NaN])('asked for %d bytes, nothing is handed out: not with bytes left, and not with none', (most) => {
    expect(new Companions(beside('a.bin'), 25).find(bytes('a.bin'), most)?.size).toBe(0)
    expect(new Companions(beside('a.bin'), 0).find(bytes('a.bin'), most)?.size).toBe(0)
  })

  it('a file of which no byte was handed out was not taken', () => {
    const companions = new Companions(beside('a.bin', 'b.bin'), 10)
    expect(companions.find(bytes('a.bin'), 10)?.size).toBe(10)
    expect(companions.find(bytes('b.bin'), 10)?.size).toBe(0)
    expect(companions.said()).toEqual({ took: [0] })
  })
})
