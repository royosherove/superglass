/**
 * THE FILES THAT CAME IN THE SAME DROP as the one that is read: the only place where a reader can look for a
 * file that the one it reads names (the materials of an OBJ, the buffer of a glTF). Nothing in this folder can ask
 * for a file anywhere else, so a name that is not in this list is said back and never followed.
 *
 * A name that stands inside a file is held as that file's bytes. It is met by its LAST PART: by the file that is
 * named as it is written and, where there is none, by the one that is named so but for the case of A to Z, unless
 * the drop holds another model that looks beside itself, whose file that one may be; first as it stands in the file
 * and then with its percent signs undone. A name that begins at a root, has a scheme or
 * climbs out of its own folder is not looked up at all. A name that two files of the list have is met by neither:
 * a file of a drop has no folder, so nothing says which of the two is meant.
 *
 * What a file may read of its companions counts towards the bound of bytes that are read, with its own. A
 * companion counts once, by the longest stretch of it that was handed out, however many names ask for it.
 */
import { wordOf } from './bytes'
import type { Beside, BesideSaid } from './index'
import { MODEL_LIMITS, NAME_CUT } from './limits'

/** The bytes of a name that is looked up, at the most. */
export const NAME_BYTES = 255
/** The names that one read may look up. */
const LOOKS = 16

const SLASH = 0x2f
const BACKSLASH = 0x5c
const COLON = 0x3a
const POINT = 0x2e
const PERCENT = 0x25
/** The letters a name is said back in: those of the first 127 signs that are printed, from the space on. */
const PRINTED = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~'
const FIRST_PRINTED = 0x20
/** What is said for a sign that is none of them. */
const NOT_PRINTED = '?'
/** What stands for the place of a name that two files of the list have. */
const NOBODYS = -1
/** How the names end of the models that look for a file beside themselves: a glTF, a GLB and an OBJ. */
const LOOK_BESIDE = ['.gltf', '.glb', '.obj'].map(wordOf)

const isSlash = (byte: number): boolean => byte === SLASH || byte === BACKSLASH

/** A capital letter of A to Z as its small one; any other byte as it is. */
const lower = (byte: number): number => (byte >= 0x41 && byte <= 0x5a ? byte + 0x20 : byte)

/** Every byte as it is: a name with its case minded. */
const asWritten = (byte: number): number => byte

/** A sign that the scheme of an address may hold: a letter, a digit, a plus, a hyphen or a point. */
function isOfScheme(byte: number): boolean {
  return (lower(byte) >= 0x61 && lower(byte) <= 0x7a) || (byte >= 0x30 && byte <= 0x39) || byte === 0x2b || byte === 0x2d || byte === POINT
}

/** What a digit of sixteen counts, in either case; -1 where the byte is none. */
function sixteenth(byte: number): number {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30
  return lower(byte) >= 0x61 && lower(byte) <= 0x66 ? lower(byte) - 0x57 : -1
}

/** Whether a name ends with these small letters, in either case: a reader asks for a file of its own kind alone. */
export function endsIn(name: Uint8Array, ending: readonly number[]): boolean {
  return name.length > ending.length && ending.every((letter, n) => lower(name[name.length - ending.length + n]) === letter)
}

/** A name with its percent signs undone: `%41` is the one byte 0x41; a percent sign that two such digits do not follow stays. */
function undone(name: Uint8Array): Uint8Array {
  const plain = new Uint8Array(name.length)
  let length = 0
  for (let at = 0; at < name.length; at++) {
    const [high, low] = name[at] === PERCENT && at + 2 < name.length ? [sixteenth(name[at + 1]), sixteenth(name[at + 2])] : [-1, -1]
    if (high >= 0 && low >= 0) {
      plain[length++] = 16 * high + low
      at += 2
    } else plain[length++] = name[at]
  }
  return plain.subarray(0, length)
}

/** Where a name's last part begins: after its last slash of either kind. */
function lastPartOf(name: Uint8Array): number {
  let from = name.length
  while (from > 0 && !isSlash(name[from - 1])) from--
  return from
}

/** Whether a name has a scheme, as an address has: two of a scheme's signs or more, then a colon. One letter and a colon is a drive of Windows. */
function hasScheme(name: Uint8Array): boolean {
  let signs = 0
  while (signs < name.length && isOfScheme(name[signs])) signs++
  return signs >= 2 && name[signs] === COLON
}

/**
 * Whether one of a name's parts is `..`, which climbs out of the folder the name is in. A part is what stands
 * between two slashes, so the `C:..` of `C:..\part.mtl` is a part of its own and no climb: that name is looked up
 * by its last part, as any is.
 */
function climbs(name: Uint8Array): boolean {
  for (let from = 0; from < name.length; from++) {
    let to = from
    while (to < name.length && !isSlash(name[to])) to++
    if (to - from === 2 && name[from] === POINT && name[from + 1] === POINT) return true
    from = to
  }
  return false
}

/** Whether a name is looked up at all: it has a last part, is no longer than a name may be, begins at no root, has no scheme and does not climb. */
function mayBeLooked(name: Uint8Array): boolean {
  if (name.length > NAME_BYTES || lastPartOf(name) === name.length) return false
  return !isSlash(name[0]) && !hasScheme(name) && !climbs(name)
}

/**
 * A name as it can be said to a person: its last letters, where its ending tells which file it is, after the sign
 * of a cut where it had more. Each letter is one of those that are printed, so that no sign of a stranger's can
 * steer a sentence. The name is one that was looked up: 255 bytes at the most.
 */
function lettersOf(name: Uint8Array): string {
  let letters = ''
  for (let at = 0; at < name.length; at++) {
    // The bytes that only go on with a letter of several bytes are left out: such a letter is said once.
    if (name[at] >= 0x80 && name[at] < 0xc0) continue
    letters += name[at] >= FIRST_PRINTED && name[at] < FIRST_PRINTED + PRINTED.length ? PRINTED[name[at] - FIRST_PRINTED] : NOT_PRINTED
  }
  return letters.length > MODEL_LIMITS.nameLetters ? NAME_CUT + letters.slice(-MODEL_LIMITS.nameLetters) : letters
}

export class Companions {
  private readonly list: readonly Beside[]
  /** The bytes that may still be read of them: what the bound of reading leaves after the file's own. */
  private left: number
  /** What each file that was handed out counts towards the bound, by its place: the longest stretch of it. One a look at the most. */
  private readonly counted = new Map<number, number>()
  /** The list's names as bytes, made at the first look. */
  private names: Uint8Array[] | null = null
  private looks = 0
  /** Whether the list holds a model that looks for files beside itself: told at the first look that asks. */
  private holdsModel: boolean | null = null
  private readonly took: number[] = []
  private readonly missed: string[] = []
  private readonly twice: string[] = []

  constructor(list: readonly Beside[], left: number) {
    this.list = list
    this.left = Math.max(0, left)
  }

  /**
   * The file of the list that a name inside the read file means: its first `most` bytes, and no more than may
   * still be read, with what was counted of that file before: a file that two names mean is one file. Null where the list has no file of that name or has two, which is said back, and where the name
   * is not looked up at all.
   */
  find(name: Uint8Array, most: number): Blob | null {
    if (this.looks === LOOKS || !mayBeLooked(name)) return null
    const plain = undone(name)
    // A name that may not be looked up as it reads once its percent signs are undone is not looked up as it is written either.
    if (!mayBeLooked(plain)) return null
    this.looks++
    const at = this.placeOf(name) ?? this.placeOf(plain)
    if (at === null || at === NOBODYS) {
      const [letters, said] = [lettersOf(name.subarray(lastPartOf(name))), at === null ? this.missed : this.twice]
      if (letters !== '' && !said.includes(letters) && said.length < MODEL_LIMITS.namesMissed) said.push(letters)
      return null
    }
    const counted = this.counted.get(at) ?? 0
    // A count under nought would be taken from the file's end. A number that is none hands out nothing.
    const part = this.list[at].file.slice(0, Math.max(0, Math.min(most, this.left + counted)))
    if (part.size > counted) {
      this.left -= part.size - counted
      this.counted.set(at, part.size)
    }
    // A file of which no byte was handed out is no part of the model: it stays what it was in its drop.
    if (part.size > 0 && !this.took.includes(at)) this.took.push(at)
    return part
  }

  /** The bytes that may still be read of the files of the list. */
  get room(): number {
    return this.left
  }

  /** The one file of the list whose name ends with these small letters, where there is exactly one: for a file whose companion was named anew after it was written. */
  findOnly(ending: readonly number[], most: number): Blob | null {
    const names = this.namesOf()
    const places = names.flatMap((name, at) => (endsIn(name, ending) ? [at] : []))
    return places.length === 1 ? this.find(names[places[0]], most) : null
  }

  /** What the looks came to, for the answer: the places of the files that were handed out, the names that no file of the list has, and the names that two have. */
  said(): BesideSaid {
    return { ...(this.took.length > 0 ? { took: this.took } : {}), ...(this.missed.length > 0 ? { missed: this.missed } : {}), ...(this.twice.length > 0 ? { twice: this.twice } : {}) }
  }

  /**
   * The place in the list of the file that a name means, by its last part: the file that is named as the name is
   * written, its case minded; where there is none, the file that is named so but for the case of A to Z. Two names
   * that differ only in the case of a letter are two names, as they are in a folder that minds it: so where the
   * list holds another model that looks beside itself, a file that is named so but for the case may be the one
   * that model names as written, and is not handed out. Null where no file of the list has the name, and `NOBODYS`
   * where two have it in the same way: neither is handed out, and the name is not looked for in another way.
   */
  private placeOf(name: Uint8Array): number | null {
    const part = name.subarray(lastPartOf(name))
    const same = (held: Uint8Array, letter: (byte: number) => number): boolean => held.length === part.length && held.every((byte, n) => letter(byte) === letter(part[n]))
    const names = this.namesOf()
    let written: number | null = null
    let inAnyCase: number | null = null
    for (let at = 0; at < names.length; at++) {
      if (!same(names[at], lower)) continue
      inAnyCase = inAnyCase === null ? at : NOBODYS
      if (same(names[at], asWritten)) written = written === null ? at : NOBODYS
    }
    if (written !== null || inAnyCase === null) return written
    this.holdsModel ??= names.some((held) => LOOK_BESIDE.some((ending) => endsIn(held, ending)))
    return this.holdsModel ? null : inAnyCase
  }

  private namesOf(): Uint8Array[] {
    this.names ??= this.list.map((one) => new TextEncoder().encode(one.name))
    return this.names
  }
}
