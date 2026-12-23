import { describe, expect, it } from 'vitest'
import { HANDED_MOST, plainLines, turnsLines } from './bounds'
import { held } from './held'
import { linesThatPoint, seemsSecret } from './secrets'
import { AROUND_MARKS, BEHIND_MARKS, BY_FORM, HELD, HONEST, MOVED, NOT_ASKED, PRICE, TURNED, mixed } from './testing/pointsElsewhere'
import type { HeldText, MadeText } from './testing/pointsElsewhere'

const answer = ({ name, text }: MadeText): ReturnType<typeof seemsSecret> => seemsSecret(name, text)

/** A rule of numbers that gives the same ones for the same seed. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixedUp = Math.imul(state ^ (state >>> 15), 1 | state)
    mixedUp = (mixedUp + Math.imul(mixedUp ^ (mixedUp >>> 7), 61 | mixedUp)) ^ mixedUp
    return ((mixedUp ^ (mixedUp >>> 14)) >>> 0) / 4294967296
  }
}

const oneLine = <Row extends MadeText>(rows: readonly Row[]): Row[] => rows.filter(({ inside }) => inside !== undefined)
const isHeld = (row: MadeText): row is HeldText => 'held' in row

/** 2,000 blocks of one to nine lines of the tables, mixed: which lines each holds, and whether its lines end with a carriage return. */
function mixedBlocks(): { rows: MadeText[]; carriageReturns: boolean }[] {
  const next = seeded(2312202662)
  const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
  const honest = oneLine(HONEST)
  const held = oneLine([...HELD, ...BY_FORM, ...PRICE])
  return Array.from({ length: 2000 }, () => {
    const share = pick([0, 0, 0.2, 0.5, 1])
    const rows = Array.from({ length: 1 + Math.floor(next() * 9) }, () => (next() < share ? pick(held) : pick(honest)))
    return { rows, carriageReturns: next() < 0.25 }
  })
}

describe('a Terraform file that sets the name of a secret to a value', () => {
  it('is held against forty-three made texts that are held back, four with a made value under a line that points elsewhere, and fifteen that point elsewhere alone', () => {
    expect([HELD.length, MOVED.length, HONEST.length]).toEqual([43, 4, 15])
    expect([oneLine(HELD).length, oneLine(HONEST).length]).toEqual([21, 10])
  })

  it.each(HELD)('holds back $title', (row) => {
    expect(answer(row)).toEqual(row.held)
  })

  it('is held against forty-two made values in the form of a value that points elsewhere, and twelve lines that stay held back', () => {
    expect([BY_FORM.length, PRICE.length]).toEqual([42, 12])
  })

  it.each(BY_FORM)('holds back $title', (row) => {
    expect(answer(row)).toEqual(row.held)
  })

  it.each(PRICE)('$title', (row) => {
    expect(answer(row)).toEqual(row.held)
  })

  it('is held against ten rows of a line that is not asked, sixteen of a line behind a mark of a heredoc or an open text, and five that are let through around a mark', () => {
    expect([NOT_ASKED.length, BEHIND_MARKS.length, AROUND_MARKS.length]).toEqual([10, 16, 5])
  })

  it.each([...NOT_ASKED, ...BEHIND_MARKS])('holds back $title', (row) => {
    expect(answer(row)).toEqual(row.held)
  })

  it.each(AROUND_MARKS)('lets through $title', (row) => {
    expect(answer(row)).toBeNull()
  })

  it.each(MOVED)('holds back $title', (row) => {
    expect(answer(row)).toEqual(row.held)
  })

  it.each(HONEST)('lets through $title', (row) => {
    expect(answer(row)).toBeNull()
  })

  it('of 2,000 mixed blocks lets through each that points elsewhere on every line, and holds back each other one at its first line that sets a value', () => {
    const blocks = mixedBlocks()
    for (const { rows, carriageReturns } of blocks) {
      const text = mixed(rows.map(({ inside }) => inside ?? ''), carriageReturns)
      const first = rows.findIndex(isHeld)
      const held = rows.find(isHeld)
      expect(seemsSecret('main.tf', text), text).toEqual(held === undefined ? null : { ...held.held, line: first + 2 })
    }
    const withHeld = blocks.filter(({ rows }) => rows.some(isHeld)).length
    expect([blocks.length - withHeld, withHeld]).toEqual([1003, 997])
  })
})

describe('a Terraform file whose bytes hold a control or a carriage return in the middle of a line', () => {
  /** What stops a file of these bytes, as the command and a chat ask it. */
  const stops = ({ name, text }: MadeText): ReturnType<typeof seemsSecret> => {
    const head = new TextEncoder().encode(text)
    return held(name, { head, size: head.length }).seems
  }

  it.each(TURNED)('holds back $title', (row) => {
    expect(stops(row)).toEqual(row.held)
  })

  it('knows every unit up to U+009F that the cleaning turns or takes away between two letters, and no carriage return that ends a line or the file', () => {
    const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)
    const between = Array.from({ length: 0xa0 }, (_, point) => `a${String.fromCodePoint(point)}b`)
    expect(between.filter((text) => turnsLines(bytes(text)) !== (plainLines(text) !== text))).toEqual([])
    expect(between.filter((text) => turnsLines(bytes(text))).length).toBe(63)
    expect(['a\r\nb\r\n', 'a\nb\r', String.fromCodePoint(0xc5, 0x200b, 0xfeff)].map((text) => turnsLines(bytes(text)))).toEqual([false, false, false])
  })

  it('lets through the fifteen texts that point elsewhere alone, and each of them where every line ends with a carriage return and a line feed or the file ends with a carriage return', () => {
    const cleaned = (text: string): string => text.replaceAll('\r', '')
    for (const row of HONEST) {
      expect([row, { ...row, text: cleaned(row.text).replaceAll('\n', '\r\n') }, { ...row, text: `${cleaned(row.text)}\r` }].map(stops)).toEqual([null, null, null])
    }
  })
})

describe('the walk over the lines of a Terraform text that says which of them only point elsewhere', () => {
  /** Which of the lines inside one block point elsewhere. */
  const pointing = (...inside: string[]): string[] => {
    const lines = ['resource "depot_database" "main" {', ...inside, '}']
    return [...linesThatPoint(lines)].map((at) => lines[at].trim())
  }

  it('knows each word of Terraform as a first name, with as many names behind it as it needs', () => {
    const lines = ['a = var.user', 'b = local.user', 'c = data.depot_word.db.text', 'd = module.depot.text', 'e = ephemeral.depot_word.db.text', 'f = resource.depot_word.db.text']
    expect(pointing(...lines)).toEqual(lines)
    expect(pointing('c = data.depot_word', 'd = module.depot', 'e = ephemeral.depot_word', 'f = resource.depot_word', 'g = depot_word.db', 'h = variable.user.name')).toEqual([])
  })

  it.each([
    ['null, true and false beside a name', 'x = coalesce(var.first, null, true, false)', true],
    ['null alone', 'x = tostring(null)', false],
    ['a number of six digits beside a name', 'x = format(var.form, 407129)', true],
    ['a number of seven digits beside a name', 'x = format(var.form, 4071299)', false],
    ['two numbers of four digits beside a name', 'x = format(var.form, 4071, 2998)', false],
    ['names that hold six digits in all', 'x = coalesce(var.first_2026, var.second_40)', true],
    ['names that hold seven digits in all', 'x = coalesce(var.first_2026, var.second_407)', false],
    ['a number with a point beside a name', 'x = coalesce(var.first, 40.7)', false],
    ['a point behind a list', 'x = one([var.first].text)', false],
    ['a list of two values that point elsewhere', 'x = concat([depot_word.a.text], [depot_word.b.text])', true],
    ['a name that stands behind a digit', 'x = format(4var.form)', false],
    ['a name that stands behind a closed call', 'x = format(tostring(var.a)var.form)', false],
  ])('inside a call takes %s as its rule says', (_, line, points) => {
    expect(pointing(line)).toEqual(points ? [line] : [])
  })

  it('knows the names of Terraform itself with one name behind them, and a quoted name', () => {
    const lines = ['auth_token = each.key', 'size = count.index', 'home = path.module', 'stage = terraform.workspace', 'address = self.id', '"DB_HOST" = depot_database.main.address,', 'ids = [for one in var.all : one.id]']
    expect(pointing(...lines)).toEqual(lines.slice(0, 6))
  })

  it.each([
    ['one of Terraform\'s own names alone', 'x = self'],
    ['two names', 'x = depot.name'],
    ['a first name that begins with a digit', 'x = 4depot.name.text'],
    ['a dot with nothing behind it', 'x = depot.name.text.'],
    ['two dots side by side', 'x = depot..name.text'],
    ['a word in square brackets', 'x = depot.name[first].text'],
    ['square brackets that hold nothing', 'x = depot.name[].text'],
    ['a call around a number alone', 'x = tostring(40712)'],
    ['a call around a name that begins with an underscore', 'x = tostring(_made)'],
    ['a call whose brackets close out of their order', 'x = one(depot.name[0)]'],
    ['a call with a name behind it', 'x = one(depot.name).text'],
    ['a call that holds a brace', 'x = merge({ a = depot.name })'],
    ['a call that holds a colon', 'x = one(var.first ? var.a : var.b)'],
    ['two commas behind the value', 'x = depot.name.text,,'],
    ['an equals sign with no blank before it', 'x= depot.name.text'],
    ['two equals signs', 'x == depot.name.text'],
    ['a name with one quotation mark', '"x = depot.name.text'],
    ['a line of more than 400 units', `x = depot.name.${'t'.repeat(400)}`],
  ])('takes for a value no line with %s, whether its first name has the form of a resource type or not', (_, line) => {
    expect(pointing(line, line.replaceAll('depot.', 'depot_word.'))).toEqual([])
  })

it('takes behind the first name lowercase letters, digits and underscores, a number alone of four digits at the most, and a number of as many or a star in square brackets', () => {
    const lines = ['a = depot_word.main_db2._text', 'b = self.root_key_2', 'c = depot_word.db.0.text', 'd = depot_word.db[0].text[*]', 'e = depot_word.db.40.text', 'f = depot_word.db.407.text', 'g = depot_word.db.4071.text', 'h = self[4071].text']
    expect(pointing(...lines)).toEqual(lines)
  })

  it('takes six digits in all in the numbers alone and the numbers in square brackets of one value, and counts no digit of a name of letters', () => {
    const lines = ['a = depot_word.db[4].text[12]', 'b = depot_word.db[40].text[71]', 'c = depot_word.db.407.text[299]', 'd = self[40].db[71].text[29]', 'e = self.main_db2026.4071.text_2998[29]']
    expect(pointing(...lines)).toEqual(lines)
  })

  it.each([
    ['four numbers alone of four digits', 'x = self.4071.2998.3615.4071'],
    ['two numbers alone of four digits', 'x = self.4071.2998'],
    ['a number alone of four digits and one of three in square brackets', 'x = depot_word.db.4071.text[299]'],
    ['two numbers of four digits in square brackets', 'x = depot_word.db[4071].text[2998]'],
    ['three numbers in square brackets of seven digits in all', 'x = self[40].db[712].text[29]'],
  ])('takes for a value no line whose numbers behind the first name hold more than six digits in all: %s', (_, line) => {
    expect(pointing(line)).toEqual([])
  })

  it.each([
    ['a capital', 'x = depot_word.Main.text'],
    ['a hyphen', 'x = depot_word.main-db.text'],
    ['a capital, behind a word of Terraform', 'x = each.value.Token'],
    ['a hyphen, inside a call', 'x = one(self.root-key)'],
    ['a capital, inside a call', 'x = one(depot_word.db.textOf)'],
    ['five digits alone', 'x = depot_word.db.40712.text'],
    ['five digits alone, inside a call', 'x = one(self.40712)'],
    ['twelve digits alone, twice', 'x = self.407129983615.299836154071'],
    ['five digits in square brackets', 'x = depot_word.db[40712].text'],
    ['five digits in square brackets, inside a call', 'x = one(self.id[40712])'],
    ['five digits in square brackets, where the first name bears them', 'x = self[40712].id'],
    ['twelve digits in square brackets, twice', `x = self.id[${'4071'.repeat(3)}].text[${'2998'.repeat(3)}]`],
  ])('takes for a value no line whose name behind the first holds %s', (_, line) => {
    expect(pointing(line)).toEqual([])
  })

  it('takes a call by the name of a function of Terraform, and by no other name', () => {
    const lines = ['a = sensitive(var.first)', 'b = nonsensitive(var.first)', 'c = coalesce(var.first, var.second)', 'd = try(var.first, null)', 'e = base64decode(var.first)', 'f = one(var.first[*].text)']
    expect(pointing(...lines)).toEqual(lines)
    expect(pointing('a = made(var.first)', 'b = Sensitive(var.first)', 'c = sensitive2(var.first)', 'd = sensitive (var.first)', 'e = to_string(var.first)', 'f = constructor(var.first)')).toEqual([])
  })

    it('takes no line above the first brace, behind the last one, or inside a comment that a line of code opens', () => {
    const honest = 'password = depot_made_word.db.text'
    expect([...linesThatPoint([honest, 'locals {', honest, '}', honest, 'locals { /* a note', honest, '*/ }', 'locals {', honest])]).toEqual([2, 9])
  })

  it('takes no line under one that leaves a text in quotation marks open, and takes the lines under a text that closes on its line', () => {
    const honest = '  password = depot_made_word.db.text'
    const under = (line: string): number[] => [...linesThatPoint(['locals {', honest, line, honest, '}', 'locals {', honest, '}'])]
    expect(['  note = "${', '  note = "a word', '  note = "${var.stage} {"', '  note = "a word" # "'].map(under)).toEqual([[1], [1], [1, 3, 6], [1, 3, 6]])
  })

  const N = HANDED_MOST
  const fill = (lines: string): string => lines.repeat(Math.ceil(N / lines.length)).slice(0, N)
  const SETS = '  password = depot_made_word.db.text\n'

  it.each([
    ['every line sets a password to a value that points elsewhere', `{\n${fill(SETS)}`, 233_518, 1621],
    ['the same, with a heredoc opened on every second line', `{\n${fill(`${SETS}  note = <<EOT\n`)}`, 173_131, 1],
    ['one line that opens a heredoc again and again', '<<EOT '.repeat(N / 6), 2 * N, 0],
    ['60,001 empty lines', '\n'.repeat(N), 0, 0],
  ])('is handed each unit of a text of the bound four times at the most: %s', (_, text, steps, lines) => {
    const walked = { steps: 0 }
    expect(linesThatPoint(text.split('\n'), walked).size).toBe(lines)
    expect(walked.steps).toBe(steps)
    expect(steps).toBeLessThanOrEqual(4 * text.length)
  })
})
