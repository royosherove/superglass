import { describe, expect, it } from 'vitest'
import { LAID_SIZES, LETTERS_ACROSS } from '../laid/sizes'
import { SHAPE_WORDS } from './kinds'
import { PLANTUML_LIMITS } from './limits'
import { diagramOf, drawnOf, fileOf, leftOutOfFile, refusalOf, walked } from './testing/text'

const labels = (bytes: Uint8Array): string[] => drawnOf(bytes).shapes.map((shape) => shape.label)
const kinds = (bytes: Uint8Array): string[] => drawnOf(bytes).shapes.map((shape) => shape.kind)
const styles = (...lines: string[]): unknown[] => drawnOf(diagramOf('component a', 'component b', ...lines)).connectors.map((one) => one.style)

describe('a PlantUML file of components, as a drawing with no places', () => {
  it('reads a component diagram of three components and two arrows into three boxes and two connectors', () => {
    const drawn = drawnOf(diagramOf('component Web', 'component Api', 'component Store', 'Web --> Api : asks', 'Api --> Store'))
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Web' },
      { kind: 'box', label: 'Api' },
      { kind: 'box', label: 'Store' },
    ])
    expect(drawn.connectors).toEqual([
      { from: { shape: 0 }, to: { shape: 1 }, label: 'asks', style: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' } },
      { from: { shape: 1 }, to: { shape: 2 }, style: { arrowStart: 'none', arrowEnd: 'arrow', dash: 'solid' } },
    ])
    expect(drawn.zones).toEqual([])
  })

  it('reads each word for a shape into its kind: a database a cylinder, a queue a pipe, an actor a person', () => {
    const words = ['database', 'queue', 'actor', 'person', 'cloud', 'usecase', 'interface', 'hexagon', 'diamond', 'label', 'component', 'node', 'class', 'entity']
    expect(kinds(diagramOf(...words.map((word, at) => `${word} s${at}`)))).toEqual([
      'cylinder', 'pipe', 'person', 'person', 'cloud', 'ellipse', 'ellipse', 'hexagon', 'diamond', 'text', 'box', 'box', 'box', 'box',
    ])
  })

  it('reads every word of its list into a shape, and `abstract class` and `<>` as the words they stand for', () => {
    const words = [...SHAPE_WORDS.keys()]
    expect(kinds(diagramOf(...words.map((word, at) => `${word} s${at}`)))).toEqual(words.map((word) => SHAPE_WORDS.get(word)))
    expect(drawnOf(diagramOf('abstract class Shape', '<> choice')).shapes).toEqual([
      { kind: 'box', label: 'Shape' },
      { kind: 'diamond', label: 'choice' },
    ])
  })

  it('reads the short forms `[A]`, `(B)`, `:C:`, `() D`, each with and without an alias', () => {
    const drawn = drawnOf(diagramOf('[Web app]', '(Sign in)', ':Buyer:', '() Http', '[Order desk] as desk', '(Pay) as pay', ':Clerk: as clerk', '() "Rest door" as rest', 'desk --> pay', 'clerk --> rest'))
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Web app' },
      { kind: 'ellipse', label: 'Sign in' },
      { kind: 'person', label: 'Buyer' },
      { kind: 'ellipse', label: 'Http' },
      { kind: 'box', label: 'Order desk' },
      { kind: 'ellipse', label: 'Pay' },
      { kind: 'person', label: 'Clerk' },
      { kind: 'ellipse', label: 'Rest door' },
    ])
    expect(drawn.connectors.map((one) => [one.from, one.to])).toEqual([
      [{ shape: 4 }, { shape: 5 }],
      [{ shape: 6 }, { shape: 7 }],
    ])
  })

  it('names a shape by its alias in links and shows its label; `"Label" as a` and `a as "Label"` are one way to say it', () => {
    const drawn = drawnOf(diagramOf('component "Order desk" as desk', 'database store as "Order store"', 'desk --> store', '[Order desk] --> store'))
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Order desk' },
      { kind: 'cylinder', label: 'Order store' },
    ])
    expect(drawn.connectors.map((one) => [one.from, one.to])).toEqual([
      [{ shape: 0 }, { shape: 1 }],
      [{ shape: 0 }, { shape: 1 }],
    ])
  })

  it('reads an alias that is written as a short form too, and finds the shape by either name however a link writes it', () => {
    const drawn = drawnOf(diagramOf('(Refund the buyer) as (Refund) << Main >>', ':Clerk: --> (Refund)', 'Clerk --> Refund', '(Refund the buyer) --> Clerk'))
    expect(drawn.shapes).toEqual([
      { kind: 'ellipse', label: 'Refund the buyer' },
      { kind: 'person', label: 'Clerk' },
    ])
    expect(drawn.connectors.map((one) => [one.from, one.to])).toEqual([
      [{ shape: 1 }, { shape: 0 }],
      [{ shape: 1 }, { shape: 0 }],
      [{ shape: 0 }, { shape: 1 }],
    ])
  })

  it('reads a label in quotes that runs over several lines after `as`, and none of its lines as a line of the diagram', () => {
    const file = diagramOf('usecase Pay as "Pay the order', '--', '== by card ==', 'component NotThis', 'or by transfer"', 'actor Buyer', 'Buyer --> Pay')
    expect(drawnOf(file).shapes).toEqual([
      { kind: 'ellipse', label: 'Pay the order\n--\n== by card ==\ncomponent NotThis\nor by transfer' },
      { kind: 'person', label: 'Buyer' },
    ])
    expect(drawnOf(file).connectors.map((one) => [one.from, one.to])).toEqual([[{ shape: 1 }, { shape: 0 }]])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('makes a shape of a name that only a link names, in the group where the link stands', () => {
    const drawn = drawnOf(diagramOf('package Shop {', '  [Cart] --> (Pay)', '  Cart --> "Stock room"', '}', ':Buyer: --> Cart'))
    expect(drawn.zones).toEqual([{ label: 'Shop' }])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Cart', zone: 0 },
      { kind: 'ellipse', label: 'Pay', zone: 0 },
      { kind: 'box', label: 'Stock room', zone: 0 },
      { kind: 'person', label: 'Buyer' },
    ])
    expect(drawn.connectors).toHaveLength(3)
  })

  it('makes a zone of a group, three groups deep, each around the next, with its shapes in it', () => {
    const drawn = drawnOf(diagramOf('cloud "Region" as region {', '  node Rack {', '    database Disks {', '      component Shard', '    }', '    component Agent', '  }', '}', 'component Outside', 'Outside --> region'))
    expect(drawn.zones).toEqual([{ label: 'Region' }, { label: 'Rack', zone: 0 }, { label: 'Disks', zone: 1 }])
    expect(drawn.shapes).toEqual([
      { kind: 'box', label: 'Shard', zone: 2 },
      { kind: 'box', label: 'Agent', zone: 1 },
      { kind: 'box', label: 'Outside' },
    ])
    expect(drawn.connectors.map((one) => [one.from, one.to])).toEqual([[{ shape: 2 }, { zone: 0 }]])
  })

  it('makes no zone of `together { }`: what is in it stands in the group around it', () => {
    const drawn = drawnOf(diagramOf('package Shop {', 'together {', 'component A', 'component B', '}', 'component C', '}', 'component D'))
    expect(drawn.zones).toEqual([{ label: 'Shop' }])
    expect(drawn.shapes.map((shape) => shape.zone)).toEqual([0, 0, 0, undefined])
  })

  it('joins a group past the 32nd in one another to the 32nd and counts it, 10,000 deep with no deep call', () => {
    const deep = diagramOf(...Array.from({ length: 10_000 }, (_, at) => `package p${at} {`), 'component Core')
    const drawn = drawnOf(deep)
    expect(drawn.zones).toHaveLength(32)
    expect(drawn.zones[31]).toEqual({ label: 'p31', zone: 30 })
    expect(drawn.shapes).toEqual([{ kind: 'box', label: 'Core', zone: 31 }])
    expect(leftOutOfFile(deep)).toEqual({ merged: 9_968 })
  })

  it('says the direction: down by default, right after `left to right direction`, down again after `top to bottom direction`', () => {
    expect(drawnOf(diagramOf('component a')).direction).toBe('down')
    expect(drawnOf(diagramOf('left  to right   direction', 'component a')).direction).toBe('right')
    expect(drawnOf(diagramOf('left to right direction', 'top to bottom direction', 'component a')).direction).toBe('down')
  })

  it('reads the line of an arrow: `--` solid, `..` dashed, `~~` dotted, `-[dashed]->` dashed, `-[hidden]->` none', () => {
    expect(styles('a -- b', 'a .. b', 'a ~~ b', 'a == b', 'a -[dashed]-> b', 'a -[dotted]-> b', 'a -[hidden]-> b').map((style) => (style as { dash: string }).dash)).toEqual([
      'solid', 'dashed', 'dotted', 'solid', 'dashed', 'dotted',
    ])
  })

  it('reads the ends of an arrow: `-->` a head at the end, `<|--` at the start, `<-->` both, `--` none, `*--` a dot', () => {
    const ends = (line: string): string => {
      const style = styles(line)[0] as { arrowStart: string; arrowEnd: string }
      return `${style.arrowStart} ${style.arrowEnd}`
    }
    expect(['a --> b', 'a <|-- b', 'a <--> b', 'a -- b', 'a *-- b', 'a --o b', 'a 0-- b', 'a ..|> b', 'a -->> b', 'a --^ b', 'a-->b'].map(ends)).toEqual([
      'none arrow', 'arrow none', 'arrow arrow', 'none none', 'dot none', 'none dot', 'dot none', 'none arrow', 'none arrow', 'none arrow', 'none arrow',
    ])
  })

  it('makes an end of another notation plain and counts it, the ends of an entity relationship diagram too', () => {
    const file = diagramOf('component a', 'component b', 'a x--x b', 'a }o--|| b', 'a #-- b', 'a --+ b', 'a -[#red,bold]-> b')
    expect(drawnOf(file).connectors.map((one) => `${one.style?.arrowStart} ${one.style?.arrowEnd}`)).toEqual(['none none', 'none none', 'none none', 'none none', 'none arrow'])
    expect(leftOutOfFile(file)).toEqual({ styles: 5 })
  })

  it('makes each further end of an entity relationship diagram plain, at either side of a line, and counts each link once', () => {
    const arrows = ['|o--', '||--', '}o--', '}|--', '--o|', '--||', '--o{', '--|{', '}|..|{']
    const file = diagramOf('entity a', 'entity b', ...arrows.map((arrow) => `a ${arrow} b`))
    expect(drawnOf(file).connectors.map((one) => `${one.style?.arrowStart} ${one.style?.arrowEnd} ${one.style?.dash}`)).toEqual(arrows.map((arrow) => `none none ${arrow.includes('..') ? 'dashed' : 'solid'}`))
    expect(leftOutOfFile(file)).toEqual({ styles: arrows.length })
  })

  it('does not carry a direction word, the length of an arrow or a figure beside an end', () => {
    const drawn = drawnOf(diagramOf('component a', 'component b', 'a -up-> b', 'a -ri- b', 'a ------> b', 'a "1" --> "many" b : holds', '"a" --> "b"'))
    expect(drawn.shapes).toHaveLength(2)
    expect(drawn.connectors.map((one) => [one.from, one.to, one.label, one.style?.arrowEnd])).toEqual([
      [{ shape: 0 }, { shape: 1 }, undefined, 'arrow'],
      [{ shape: 0 }, { shape: 1 }, undefined, 'none'],
      [{ shape: 0 }, { shape: 1 }, undefined, 'arrow'],
      [{ shape: 0 }, { shape: 1 }, 'holds', 'arrow'],
      [{ shape: 0 }, { shape: 1 }, undefined, 'arrow'],
    ])
  })

  it('reads a label in `[` … `]` over several lines, and the two signs backslash and n as a line break', () => {
    expect(labels(diagramOf('component desk [', 'Order desk', 'takes orders', ']', 'node n [One line]', 'component "Two\\nlines" as two', 'desk --> two'))).toEqual([
      'Order desk\ntakes orders', 'One line', 'Two\nlines',
    ])
  })

  it('keeps the label of a link in a label and no address, drops a picture, and counts both', () => {
    const file = diagramOf('component "See [[http://127.0.0.1:9/page the page]] <img:/opt/art/logo.png> here <$kit>" as a', 'component "[[http://127.0.0.1:9/alone]]Bare" as b')
    expect(labels(file)).toEqual(['See the page  here', 'Bare'])
    expect(leftOutOfFile(file)).toEqual({ pictures: 2, links: 2 })
  })

  it('drops the marks of text of a label and keeps its words, marks in angle brackets and pairs of signs, and counts the label once', () => {
    const file = diagramOf('component "<b>Order</b> <color:red>desk</color>" as a', 'component "**Bold** //slanted// __under__ --struck-- ~~waved~~" as b', 'a --> b : <size:18><i>sends</I></size>', 'component Plain')
    expect(labels(file)).toEqual(['Order desk', 'Bold slanted under struck waved', 'Plain'])
    expect(drawnOf(file).connectors.map((one) => one.label)).toEqual(['sends'])
    expect(leftOutOfFile(file)).toEqual({ styles: 3 })
  })

  it('keeps `<<service>>` in a label, a mark that never closes, the two slashes of an address, also between a pair, and a sign of comparison', () => {
    const file = diagramOf('component "Api <<service>>" as a', 'component "<<b>> **open" as b', 'component "read http://127.0.0.1:9 and //there" as c', 'component "a < b > c <bold> <b" as d', 'component "<color:red" as e', 'component "//see http://127.0.0.1:9/a//" as f')
    expect(labels(file).slice(0, 5)).toEqual(['Api <<service>>', '<<b>> **open', 'read http://127.0.0.1:9 and //there', 'a < b > c <bold> <b', '<color:red'])
    expect(labels(file)[5]).toBe('see http://127.0.0.1:9/a')
    expect(leftOutOfFile(file)).toEqual({ styles: 1 })
  })

  it('skips the lines of looks, over several lines too, and counts none of them', () => {
    const file = diagramOf('title Orders', 'title', 'two lines', 'end title', 'skinparam monochrome true', 'skinparam component {', 'BackgroundColor red', '}', 'hide stereotype', 'scale 2', 'legend right', 'component NotThis', 'endlegend', 'header', 'x', 'endheader', '<style>', 'component { }', '</style>', 'sprite $s [2x2/16] {', 'FF', '}', 'caption c', 'component Only')
    expect(labels(file)).toEqual(['Only'])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('counts a stereotype and a colour of a shape as its style, and what else stands on its line as not read', () => {
    const file = diagramOf('component Api <<service>> #LightBlue', 'database Store #red {', '}', 'class Shape extends Thing')
    expect(drawnOf(file).zones).toEqual([{ label: 'Store' }])
    expect(labels(file)).toEqual(['Api', 'Shape'])
    expect(leftOutOfFile(file)).toEqual({ styles: 2, notRead: 1 })
  })

  it('keeps the lines of the body of a declared shape as lines of its label, under its name, in the order of the file, and counts nothing', () => {
    const file = diagramOf('class Order {', '  +id: int', '', '-total: Money', '#lines: Line[]', '~tag', 'pay(by: Card): Receipt', '}', 'entity Line {', '* line_id : number', '--', 'name : text', '}', 'component After')
    expect(labels(file)).toEqual(['Order\n+id: int\n-total: Money\n#lines: Line[]\n~tag\npay(by: Card): Receipt', 'Line\n* line_id : number\nname : text', 'After'])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('reads a class, an abstract class, an enum, an entity, an object, a struct and an interface with a body as one box each; an interface with no body stays an ellipse', () => {
    const file = diagramOf('class Order {', '+id: int', '}', 'abstract class Shape {', '{abstract} area()', '}', 'enum Colour {', 'RED', 'GREEN', '}', 'entity Line {', '* id', '--', 'name', '}', 'object first {', 'id = 1', '}', 'abstract Thing {', '}', 'interface Paid {', 'pay()', '}', 'interface Bare', 'struct Point {', 'x', '}', 'Order --> Line')
    expect(labels(file)).toEqual(['Order\n+id: int', 'Shape\nabstract area()', 'Colour\nRED\nGREEN', 'Line\n* id\nname', 'first\nid = 1', 'Thing', 'Paid\npay()', 'Bare', 'Point\nx'])
    expect(kinds(file)).toEqual(['box', 'box', 'box', 'box', 'box', 'box', 'box', 'ellipse', 'box'])
    expect(drawnOf(file).connectors).toHaveLength(1)
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('never reads a line of a body as a shape, a link, a group, a note or the sign of another kind of diagram', () => {
    const lines = ['component Hidden', 'Order --> Line', 'package Inner', 'note left of Order : said', 'participant Buyer', 'state Open', ':pay;', 'start', '<> choice', 'Rel(a, b)']
    const file = diagramOf('class Order {', ...lines, '== paid ==', '}', 'component After')
    expect(drawnOf(file)).toEqual({
      shapes: [
        { kind: 'box', label: ['Order', ...lines, 'paid'].join('\n') },
        { kind: 'box', label: 'After' },
      ],
      zones: [],
      connectors: [],
      direction: 'down',
    })
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('keeps of a word in braces at the head of a member the word alone, after a mark of visibility too, and drops `{field}` and `{method}`', () => {
    const file = diagramOf('class Shape {', '{static} count: int', '+{abstract} area()', '{classifier}made()', '{field} sides()', '{method}   turn', '- {Static}n', '{other} kept', 'last {static}', '}')
    expect(labels(file)).toEqual(['Shape\nstatic count: int\n+abstract area()\nclassifier made()\nsides()\nturn\n- static n\n{other} kept\nlast {static}'])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('makes no line of a separator of dashes, dots, equals signs or underlines, and a line of its title where it holds one', () => {
    const file = diagramOf('entity Line {', '* id', '--', '..', '==', '__', '--------', '-- keys --', '..more..', '== last ==', '__ own __', '-- --', '-', '--x-', '}')
    expect(labels(file)).toEqual(['Line\n* id\nkeys\nmore\nlast\nown\n-\n--x-'])
    expect(leftOutOfFile(file)).toEqual({})
  })

  it('cleans each member by itself as every label is cleaned, and counts a box as one label that lost its marks of text', () => {
    const file = diagramOf('class "**Order**" as o {', '+less(): i--', '+more(): j--', '<b>id</b>', '//slanted//', '[[http://127.0.0.1:9 docs]] here', '[[http://127.0.0.1:9/a]]', '<img:http://127.0.0.1:9/a.png> seal', 'open [[ never', 'one\\ntwo', '}')
    expect(labels(file)).toEqual(['Order\n+less(): i--\n+more(): j--\nid\nslanted\ndocs here\nseal\nopen [[ never\none\ntwo'])
    expect(leftOutOfFile(file)).toEqual({ styles: 1, links: 2, pictures: 1 })
    expect(leftOutOfFile(diagramOf('component "+less(): i--\\n+more(): j--" as one'))).toEqual({ styles: 1 })
  })

  it('makes no member of a comment, of a line of the preprocessor, of the lines of braces inside a body and of a line that is too long', () => {
    const tooLong = 'w'.repeat(PLANTUML_LIMITS.lineCharacters + 1)
    const file = diagramOf('class Order {', "' a comment", "/' over", 'lines', "'/", '!define KIT', '!if (%true())', 'not run', '!endif', 'inner {', 'deeper {', '}', 'passed over', '}', tooLong, 'kept', '}', 'component After')
    expect(labels(file)).toEqual(['Order\nkept', 'After'])
    expect(leftOutOfFile(file)).toEqual({ preprocessor: 4, notRead: 2 })
  })

  it('keeps the first 20 lines of the members of a box and the first 200 signs of a member, and counts a class that lost any of them once', () => {
    const members = (count: number): string[] => Array.from({ length: count }, (_, at) => `m${at}`)
    const pair = String.fromCodePoint(0x1f600)
    const wide = 'word '.repeat(40).replace(/ $/, 's')
    const file = diagramOf('class Full {', ...members(20), '--', '', "' said", '}', 'class Over {', ...members(25), '}', 'class Wide {', wide, '}', 'class Wider {', `${wide}w`, `${wide.slice(0, 199)}${pair}`, '}', 'class Broken {', ...members(19), 'a\\nb\\nc', '}')
    const twenty = members(20).join('\n')
    expect(labels(file)).toEqual([`Full\n${twenty}`, `Over\n${twenty}`, `Wide\n${wide}`, `Wider\n${wide}\n${wide.slice(0, 199)}`, `Broken\n${members(19).join('\n')}\na`])
    expect(leftOutOfFile(file)).toEqual({ members: 3 })
  })

  it('has room in the deepest box that the layout makes for a name and as many lines as a box keeps', () => {
    expect((1 + PLANTUML_LIMITS.memberLines) * LAID_SIZES.line).toBeLessThanOrEqual(LAID_SIZES.mostDepth)
  })

  it('cuts the name and the members together at the most of one label, and counts the class as cut short', () => {
    const [label] = labels(diagramOf(`class "${'w'.repeat(9_990)}" as a {`, 'a member of some signs', '}'))
    expect(label).toBe(`${'w'.repeat(9_990)}\na member `)
    expect(leftOutOfFile(diagramOf(`class "${'w'.repeat(9_990)}" as a {`, 'a member of some signs', '}'))).toEqual({ members: 1 })
  })

  it('gives the lines of a body to the shape that a link made of the name before', () => {
    const file = diagramOf('Order --> Line', 'class Order {', '+id', '}')
    expect(labels(file)).toEqual(['Order\n+id', 'Line'])
  })

  it('keeps the fields and methods of a class that is declared again with no body or with an empty one', () => {
    const file = diagramOf('class Order {', '+id', '+total()', '}', 'class Order', 'entity Line {', '*sku', '}', 'entity Line <<row>> #red', 'interface Paid {', 'pay()', '}', 'interface Paid {', '}')
    expect(labels(file)).toEqual(['Order\n+id\n+total()', 'Line\n*sku', 'Paid\npay()'])
    expect(leftOutOfFile(file)).toEqual({ styles: 1 })
  })

  it('wears the name of the last declaration over the lines of an earlier body', () => {
    expect(labels(diagramOf('class o {', '+id', '}', 'class "Order of a day" as o'))).toEqual(['Order of a day\n+id'])
  })

  it('joins two bodies of one class in the order of the file under the bounds of one box, and counts a class that is cut short once', () => {
    const members = (letter: string, count: number): string[] => Array.from({ length: count }, (_, at) => `${letter}${at}`)
    const joined = diagramOf('class Order {', ...members('m', 15), '}', 'component Between', 'class Order {', ...members('n', 10), '}')
    expect(labels(joined)).toEqual([['Order', ...members('m', 15), ...members('n', 5)].join('\n'), 'Between'])
    expect(leftOutOfFile(joined)).toEqual({ members: 1 })
    const whole = diagramOf('class Order {', '+id', '}', 'class Order {', '+total()', '}')
    expect(labels(whole)).toEqual(['Order\n+id\n+total()'])
    expect(leftOutOfFile(whole)).toEqual({})
    expect(leftOutOfFile(diagramOf('class Order {', ...members('m', 25), '}', 'class Order {', ...members('n', 25), '}'))).toEqual({ members: 1 })
  })

  it('counts the label of a shape that is declared again once against the most of all labels', () => {
    const body = ['class Order {', ...Array.from({ length: 20 }, (_, at) => `${at} ${'word '.repeat(39)}`), '}']
    const often = diagramOf(...Array.from({ length: 480 }, () => body).flat(), 'component After')
    expect(labels(often).map((label) => label.split('\n').length)).toEqual([21, 1])
    expect(leftOutOfFile(often)).toEqual({ members: 1 })
    const long = `component Wide [${'word '.repeat(1_999)}]`
    const again = diagramOf(...Array.from({ length: 150 }, () => long))
    expect(labels(again)).toEqual(['word '.repeat(1_999).trim()])
    expect(leftOutOfFile(again)).toEqual({})
  })

  it('counts a member that is cleaned to nothing and counted as nothing else as not read', () => {
    const controls = String.fromCodePoint(0x1b, 0x07, 0x9b)
    const file = diagramOf('class Order {', controls, '+id', `${controls} ${controls}`, '}')
    expect(labels(file)).toEqual(['Order\n+id'])
    expect(leftOutOfFile(file)).toEqual({ notRead: 2 })
    expect(leftOutOfFile(diagramOf('class Order {', '<b></b>', '[[http://127.0.0.1:9/a]]', '}'))).toEqual({ styles: 1, links: 1 })
  })

  it('cuts a word of a member that one line of the widest box cannot hold at that line, three dots at its end, and counts the class as cut short', () => {
    const fits = 'w'.repeat(LETTERS_ACROSS)
    const cut = `${'w'.repeat(LETTERS_ACROSS - 3)}...`
    const pair = String.fromCodePoint(0x1f600)
    const file = diagramOf('class Fits {', fits, `+id: ${fits} kept`, '}', 'class Long {', `${fits}w`, `+id: ${'w'.repeat(190)} kept`, `${'w'.repeat(LETTERS_ACROSS - 4)}${pair}www`, '}')
    expect(labels(file)).toEqual([`Fits\n${fits}\n+id: ${fits} kept`, `Long\n${cut}\n+id: ${cut} kept\n${'w'.repeat(LETTERS_ACROSS - 4)}...`])
    expect(leftOutOfFile(file)).toEqual({ members: 1 })
  })

  it('counts a note and reads none of its lines; a link to a note is part of it', () => {
    const file = diagramOf('component a', 'note left of a : short', 'note right of a', 'component InNote', 'end note', 'note as N', 'words', 'endnote', 'note "said" as M', 'N .. a', 'a .. M')
    expect(labels(file)).toEqual(['a'])
    expect(drawnOf(file).connectors).toEqual([])
    expect(leftOutOfFile(file)).toEqual({ notes: 4 })
  })

  it('reads a comment as nothing: a line that begins with a quote sign, and the lines from /\' to \'/', () => {
    expect(labels(diagramOf("' component No", "/' component No", 'component Neither', "'/", "/' one line '/", 'component Yes'))).toEqual(['Yes'])
  })

  it('counts every other line as not read, and makes the declared shape of a name that a link named first', () => {
    const file = diagramOf('worker --> store', 'database "Order store" as store', 'allowmixing', 'what is this', '}', 'namespace bare')
    expect(drawnOf(file).shapes).toEqual([
      { kind: 'box', label: 'worker' },
      { kind: 'cylinder', label: 'Order store' },
    ])
    expect(leftOutOfFile(file)).toEqual({ notRead: 4 })
  })
})

describe('a PlantUML file that is not opened', () => {
  it('refuses a sequence, an activity and a state diagram by its name', () => {
    const sequences = [['participant Bob'], ['Bob -> Alice : hello', 'Alice --> Bob'], ['component a', '== later =='], ['autonumber'], ['activate Bob'], ['alt ok'], ['loop 3 times']]
    for (const lines of sequences) expect(refusalOf(diagramOf(...lines))).toEqual({ kind: 'own', key: 'sequence' })
    for (const lines of [['start'], ['component a', ':read the order;'], ['(*) --> "First"'], ['stop']]) expect(refusalOf(diagramOf(...lines))).toEqual({ kind: 'own', key: 'activity' })
    for (const lines of [['[*] --> Idle'], ['state Idle'], ['Idle --> [*]']]) expect(refusalOf(diagramOf(...lines))).toEqual({ kind: 'own', key: 'state' })
  })

  it('opens links between bare names where anything else is drawn: a declared shape, a short form, a group, another arrow', () => {
    for (const lines of [['actor Bob', 'Bob -> Alice'], ['[Web] -> Api', 'Api -> Store'], ['package P {', 'a -> b', '}'], ['a ..> b'], ['a -> "b c"']]) {
      expect(drawnOf(diagramOf(...lines)).connectors.length).toBeGreaterThan(0)
    }
  })

  it('refuses a mind map and a Gantt chart, and any other kind of block, by the word that begins it', () => {
    expect(refusalOf(fileOf('@startmindmap', '* root', '@endmindmap'))).toEqual({ kind: 'own', key: 'mindmap' })
    expect(refusalOf(fileOf('@startgantt', '[Task] lasts 3 days', '@endgantt'))).toEqual({ kind: 'own', key: 'gantt' })
    expect(refusalOf(fileOf('@startjson', '{}', '@endjson'))).toEqual({ kind: 'own', key: 'otherKind' })
  })

  it('opens the first of three blocks and says that there are three', () => {
    const end = walked(fileOf('notes before', '@startuml', 'component First', '@enduml', '@startuml second', 'component Second', '@enduml', '@startmindmap', '* x', '@endmindmap'))
    expect(end).toMatchObject({ parts: 3, part: 1, drawn: { shapes: [{ kind: 'box', label: 'First' }] } })
  })

  it('opens the first block of components where another kind of block stands before it, and says which it is', () => {
    expect(walked(fileOf('@startmindmap', '* x', '@endmindmap', '@startuml', 'component Second'))).toMatchObject({ parts: 2, part: 2, drawn: { shapes: [{ label: 'Second' }] } })
  })

  it('reads a file with no line that begins a block as one block, and says that prose is no PlantUML diagram', () => {
    expect(walked(fileOf('component Part', '[Part] --> [Other]'))).toMatchObject({ parts: 1, part: 1, drawn: { shapes: [{ label: 'Part' }, { label: 'Other' }] } })
    expect(refusalOf(fileOf('Dear all,', 'this is a letter.'))).toEqual({ kind: 'notThis' })
    expect(refusalOf(diagramOf('title Nothing here'))).toEqual({ kind: 'nothingDrawn' })
  })

  it('refuses a file over 2 MB before it is read, and bytes that are no UTF-8', () => {
    expect(refusalOf(new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff))).toEqual({ kind: 'tooLarge' })
    expect(refusalOf(new Uint8Array(2 * 1024 * 1024).fill(0xff))).toEqual({ kind: 'notText' })
    expect(refusalOf(Uint8Array.of(0xff, 0xfe, 0x40, 0x00))).toEqual({ kind: 'notText' })
  })

  it('refuses a file of 1,001 shapes and one of 1,001 connectors with the count of each, and opens 1,000 of either', () => {
    const shapes = (count: number): string[] => Array.from({ length: count }, (_, at) => `component c${at}`)
    const links = (count: number): string[] => Array.from({ length: count }, () => '[a] --> [b]')
    expect(drawnOf(diagramOf(...shapes(1_000))).shapes).toHaveLength(1_000)
    expect(refusalOf(diagramOf(...shapes(999), 'package P {', '}', 'component last'))).toEqual({ kind: 'tooMany', shapes: 1_001, connectors: 0, most: 1_000 })
    expect(drawnOf(diagramOf(...links(1_000))).connectors).toHaveLength(1_000)
    expect(refusalOf(diagramOf(...links(1_001)))).toEqual({ kind: 'tooMany', shapes: 2, connectors: 1_001, most: 1_000 })
  })

  it('counts on past the bound: links between 3,000 new names are refused with the count of every name', () => {
    const lines = Array.from({ length: 1_500 }, (_, at) => `[a${at}] --> [b${at}]`)
    expect(refusalOf(diagramOf(...lines))).toEqual({ kind: 'tooMany', shapes: 3_000, connectors: 1_500, most: 1_000 })
  })

  it('refuses a file of 50,001 lines, and reads one of 50,000', () => {
    expect(refusalOf(new TextEncoder().encode(`@startuml\ncomponent a${'\n'.repeat(49_999)}`))).toEqual({ kind: 'own', key: 'lines' })
    expect(drawnOf(new TextEncoder().encode(`@startuml\ncomponent a${'\n'.repeat(49_998)}`)).shapes).toHaveLength(1)
    expect(refusalOf(new TextEncoder().encode(`@startuml\rcomponent a${'\r'.repeat(49_999)}`))).toEqual({ kind: 'own', key: 'lines' })
  })

  it('does not read a line of more than 16,384 characters or a name of more than 200, and counts each', () => {
    const file = diagramOf('component a', `component ${'b'.repeat(16_384)}`, `a --> ${'c'.repeat(201)}`, `component ${'d'.repeat(201)}`, `${'d'.repeat(201)} --> a`)
    expect(drawnOf(file).shapes.map((shape) => shape.label.length)).toEqual([1, 201])
    expect(drawnOf(file).connectors).toEqual([])
    expect(leftOutOfFile(file)).toEqual({ notRead: 3 })
  })

  it('keeps 10,000 characters of a label, and no label past a million characters in all', () => {
    const long = (at: number): string => `component "${'w'.repeat(12_000)}" as c${at}`
    const file = diagramOf(...Array.from({ length: 101 }, (_, at) => long(at)))
    const lengths = drawnOf(file).shapes.map((shape) => shape.label.length)
    expect(lengths.slice(0, 100)).toEqual(Array.from({ length: 100 }, () => 10_000))
    expect(lengths[100]).toBe(0)
    expect(leftOutOfFile(file)).toEqual({ notRead: 1 })
  })

  it('cuts a label between two signs, never through one that is written as a pair', () => {
    const pair = String.fromCodePoint(0x1f600)
    const [label] = labels(diagramOf(`component "${'w'.repeat(9_999)}${pair}${pair}" as a`))
    expect(label).toBe('w'.repeat(9_999))
  })

  it('counts what never ends as not read, in one pass to the end: a note, a comment, a body, a block', () => {
    for (const open of ['note as N', "/' a comment", 'component desk [', 'usecase desk as "never closed', 'legend']) {
      const file = fileOf('@startuml', 'component a', open, 'component Swallowed', 'a --> b')
      expect(labels(file)).toEqual(['a'])
      expect(leftOutOfFile(file).notRead).toBe(1)
    }
    // The shape that the body belongs to was declared on the line that opens it, and keeps the lines that were read.
    const body = fileOf('@startuml', 'component a', 'class Order {', 'component Swallowed', 'a --> b')
    expect(labels(body)).toEqual(['a', 'Order\ncomponent Swallowed\na --> b'])
    expect(leftOutOfFile(body)).toEqual({ notRead: 1 })
  })
})
