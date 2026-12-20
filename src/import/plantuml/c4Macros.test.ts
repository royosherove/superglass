import { describe, expect, it } from 'vitest'
import { conceptById } from '../../model/defaults'
import { boxed } from '../../samples/bikeShare/cast'
import { c4Macro, C4_MACRO_NAMES, c4Said, c4Words, type C4Macro } from './c4Macros'

const WAYS = ['', '_U', '_Up', '_D', '_Down', '_L', '_Left', '_R', '_Right', '_Neighbor']
const withExt = (...names: string[]): string[] => names.flatMap((name) => [name, `${name}_Ext`])

/** The names that say how shapes, relations and boundaries look. */
const LOOKS = [
  'AddElementTag', 'AddRelTag', 'AddBoundaryTag', 'AddPersonTag', 'AddExternalPersonTag', 'AddSystemTag', 'AddExternalSystemTag', 'AddContainerTag',
  'AddExternalContainerTag', 'AddComponentTag', 'AddExternalComponentTag', 'AddNodeTag',
  'UpdateElementStyle', 'UpdateRelStyle', 'UpdateBoundaryStyle', 'UpdateEnterpriseBoundaryStyle', 'UpdateSystemBoundaryStyle', 'UpdateContainerBoundaryStyle',
]

/** Every name of the table, written out by its families. */
const NAMES = [
  ...withExt('Person', 'System', 'Container', 'Component'),
  ...withExt('SystemDb', 'ContainerDb', 'ComponentDb', 'SystemQueue', 'ContainerQueue', 'ComponentQueue'),
  'Boundary', 'Enterprise_Boundary', 'System_Boundary', 'Container_Boundary', 'Boundary_End',
  'Deployment_Node', 'Deployment_Node_L', 'Deployment_Node_R', 'Node', 'Node_L', 'Node_R',
  ...WAYS.flatMap((way) => [`Rel${way}`, `BiRel${way}`, `RelIndex${way}`]),
  'Rel_Back', 'Rel_Back_Neighbor', 'RelIndex_Back', 'RelIndex_Back_Neighbor',
  'AddProperty', 'SetPropertyHeader', 'WithoutPropertyHeader',
  'Lay_U', 'Lay_Up', 'Lay_D', 'Lay_Down', 'Lay_L', 'Lay_Left', 'Lay_R', 'Lay_Right', 'Lay_Distance',
  'LAYOUT_LEFT_RIGHT', 'LAYOUT_LANDSCAPE', 'LAYOUT_TOP_DOWN',
  'LAYOUT_WITH_LEGEND', 'LAYOUT_AS_SKETCH', 'SET_SKETCH_STYLE', 'SHOW_LEGEND', 'SHOW_FLOATING_LEGEND', 'HIDE_STEREOTYPE', 'SHOW_PERSON_SPRITE',
  'SHOW_PERSON_PORTRAIT', 'SHOW_PERSON_OUTLINE', 'HIDE_PERSON_SPRITE', 'SHOW_ELEMENT_DESCRIPTIONS', 'SHOW_FOOT_BOXES', 'SHOW_INDEX', 'UpdateLegendTitle',
  ...LOOKS,
]

const macro = (name: string): C4Macro => {
  const found = c4Macro(name)
  if (found === undefined) throw new Error(`no macro ${name}`)
  return found
}
const drawing = (name: string): Extract<C4Macro, { places: unknown }> => {
  const found = macro(name)
  if (!('places' in found)) throw new Error(`${name} draws nothing`)
  return found
}

describe('the table of the macros of the C4 model', () => {
  it('holds 112 names, each once, and no other', () => {
    expect(NAMES).toHaveLength(112)
    expect([...C4_MACRO_NAMES].sort()).toEqual([...NAMES].sort())
  })

  it('says what each name makes', () => {
    expect(macro('Person')).toEqual({ makes: 'shape', concept: 'c4-person', kind: 'Person', places: ['alias', 'label', 'description'] })
    expect(macro('Person_Ext')).toMatchObject({ concept: 'c4-person', kind: 'External person' })
    expect(macro('System')).toMatchObject({ concept: 'c4-software-system', kind: 'Software system' })
    expect(macro('System_Ext')).toMatchObject({ concept: 'c4-external-system', kind: 'Software system', places: ['alias', 'label', 'description'] })
    expect(macro('Container_Ext')).toEqual({ makes: 'shape', concept: 'c4-container', kind: 'External container', places: ['alias', 'label', 'technology', 'description'] })
    expect(macro('Component')).toMatchObject({ concept: 'c4-component', kind: 'Component', places: ['alias', 'label', 'technology', 'description'] })
    expect(macro('SystemDb_Ext')).toMatchObject({ concept: 'c4-database', kind: 'External software system', places: ['alias', 'label', 'description'] })
    expect(macro('ContainerDb')).toMatchObject({ concept: 'c4-database', kind: 'Container' })
    expect(macro('ComponentQueue')).toMatchObject({ concept: 'c4-queue', kind: 'Component' })
    expect(macro('Boundary')).toEqual({ makes: 'zone', concept: 'c4-boundary', places: ['alias', 'label', 'type'] })
    expect(macro('Enterprise_Boundary')).toEqual({ makes: 'zone', concept: 'c4-boundary', kind: 'Enterprise', places: ['alias', 'label'] })
    expect(macro('System_Boundary')).toMatchObject({ kind: 'Software system' })
    expect(macro('Container_Boundary')).toMatchObject({ kind: 'Container' })
    for (const name of ['Deployment_Node', 'Deployment_Node_L', 'Node', 'Node_R']) {
      expect(macro(name)).toEqual({ makes: 'zone', concept: 'c4-deployment-node', kind: 'Deployment node', places: ['alias', 'label', 'type', 'description'] })
    }
    expect(macro('Rel_Down')).toEqual({ makes: 'relation', head: 'second', places: ['from', 'to', 'label', 'technology'] })
    expect(macro('BiRel_Neighbor')).toMatchObject({ makes: 'relation', head: 'both' })
    for (const name of ['Rel_Back', 'Rel_Back_Neighbor']) expect(macro(name)).toMatchObject({ makes: 'relation', head: 'first' })
    expect(macro('RelIndex_Left')).toEqual({ makes: 'relation', head: 'second', places: ['step', 'from', 'to', 'label', 'technology'] })
    for (const name of ['LAYOUT_LEFT_RIGHT', 'LAYOUT_LANDSCAPE']) expect(macro(name)).toEqual({ makes: 'direction', runs: 'right' })
    expect(macro('LAYOUT_TOP_DOWN')).toEqual({ makes: 'direction', runs: 'down' })
    expect(macro('Boundary_End')).toEqual({ makes: 'end' })
    for (const name of ['RelIndex_Back', 'RelIndex_Back_Neighbor']) expect(macro(name)).toEqual({ makes: 'relation', head: 'first', places: ['step', 'from', 'to', 'label', 'technology'] })
    for (const name of ['Lay_Distance', 'Lay_U', 'SHOW_LEGEND', 'SHOW_INDEX', 'SET_SKETCH_STYLE', 'SetPropertyHeader', 'WithoutPropertyHeader']) expect(macro(name)).toEqual({ makes: 'nothing' })
    for (const name of LOOKS) expect(macro(name)).toEqual({ makes: 'look' })
    expect(macro('AddProperty')).toEqual({ makes: 'property' })
  })

  it('holds every concept to a shape of the pack of the C4 model: a zone where it makes a zone, a shape where it makes a shape', () => {
    const concepts = new Set<string>()
    for (const name of C4_MACRO_NAMES) {
      const made = macro(name)
      if (made.makes !== 'shape' && made.makes !== 'zone') continue
      concepts.add(made.concept)
      const shape = conceptById(made.concept)
      expect(shape?.id.startsWith('c4-'), name).toBe(true)
      expect(shape?.kind === 'zone', name).toBe(made.makes === 'zone')
    }
    expect([...concepts].sort()).toEqual(['c4-boundary', 'c4-component', 'c4-container', 'c4-database', 'c4-deployment-node', 'c4-external-system', 'c4-person', 'c4-queue', 'c4-software-system'])
  })

  it('is asked by keys of its own alone, to the letter', () => {
    for (const name of ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__', 'person', 'PERSON', 'Person ', 'rel', 'Kit_Box', 'c4-person', '']) expect(c4Macro(name), name).toBeUndefined()
  })

  it('words a box and a zone as the C4 example of the app words them', () => {
    for (const [name, kind, technology] of [['Rentals', 'Container', 'Java'], ['Rider', 'Person', undefined], ['Dock events', 'Container', 'RabbitMQ'], ['Gateway', 'Component', '']] as const) {
      const called = kind === 'Person' ? 'Person' : name === 'Dock events' ? 'ContainerQueue' : kind
      expect(c4Words(drawing(called), { alias: 'a', label: name, technology })).toBe(boxed(name, kind, technology))
    }
    expect(c4Words(drawing('Node'), { alias: 'a', label: 'Dock', type: 'ARM board' })).toBe(boxed('Dock', 'Deployment node', 'ARM board'))
    expect(c4Words(drawing('System_Boundary'), { alias: 'a', label: 'Bike share' })).toBe(boxed('Bike share', 'Software system'))
  })

  it('lays the description under the line in brackets, the alias where no label is said, and the type of a boundary alone', () => {
    expect(c4Words(drawing('Container_Ext'), { alias: 'web', label: 'Web', technology: 'React', description: 'Shows the bikes' })).toBe('Web\n[External container: React]\nShows the bikes')
    expect(c4Words(drawing('Person'), { alias: 'rider' })).toBe('rider\n[Person]')
    expect(c4Words(drawing('Person'), { alias: 'rider', label: '' })).toBe('rider\n[Person]')
    expect(c4Words(drawing('Boundary'), { alias: 'b', label: 'Depot' })).toBe('Depot')
    expect(c4Words(drawing('Boundary'), { alias: 'b', label: 'Depot', type: 'Building' })).toBe('Depot\n[Building]')
    expect(c4Words(drawing('Node'), { alias: 'n', label: 'Rack', description: 'In the depot' })).toBe('Rack\n[Deployment node]\nIn the depot')
  })

  it('words a relation as its label and, on a second line, its technology in square brackets', () => {
    expect(c4Words(drawing('Rel'), { from: 'a', to: 'b', label: 'asks', technology: 'HTTPS' })).toBe('asks\n[HTTPS]')
    expect(c4Words(drawing('Rel'), { from: 'a', to: 'b', label: 'asks' })).toBe('asks')
    expect(c4Words(drawing('Rel'), { from: 'a', to: 'b' })).toBe('')
    expect(c4Words(drawing('BiRel'), { from: 'a', to: 'b', technology: 'AMQP' })).toBe('[AMQP]')
  })

  it('lays the arguments of a line on the places of its macro, a keyword on the place that it names', () => {
    const none = new Map<string, string>()
    expect(c4Said(drawing('Container'), ['web', 'Web', 'React', 'Shows'], none)).toEqual({ said: { alias: 'web', label: 'Web', technology: 'React', description: 'Shows' } })
    expect(c4Said(drawing('RelIndex'), ['3', 'a', 'b', 'asks'], none)).toEqual({ said: { step: '3', from: 'a', to: 'b', label: 'asks' } })
    expect(c4Said(drawing('Container'), ['web'], new Map([['label', 'Web'], ['techn', 'React'], ['descr', 'Shows']]))).toEqual({ said: { alias: 'web', label: 'Web', technology: 'React', description: 'Shows' } })
    expect(c4Said(drawing('Node'), ['n', 'Rack'], new Map([['type', 'Server']]))).toEqual({ said: { alias: 'n', label: 'Rack', type: 'Server' } })
  })

  it('carries nothing else of a line and says under which kind the line counts: a link, or a look', () => {
    expect(c4Said(drawing('Person'), ['rider', 'Rider', 'Rents', 'person2'], new Map())).toEqual({ said: { alias: 'rider', label: 'Rider', description: 'Rents' }, lost: 'styles' })
    expect(c4Said(drawing('Person'), ['rider'], new Map([['sprite', 'robot'], ['tags', 'v1']]))).toEqual({ said: { alias: 'rider' }, lost: 'styles' })
    expect(c4Said(drawing('Person'), ['rider'], new Map([['techn', 'Feet']]))).toEqual({ said: { alias: 'rider' }, lost: 'styles' })
    expect(c4Said(drawing('Person'), ['rider'], new Map([['tags', 'v1'], ['link', 'made-up://rider']]))).toEqual({ said: { alias: 'rider' }, lost: 'links' })
    for (const word of ['constructor', '__proto__', 'toString']) expect(c4Said(drawing('Person'), ['rider'], new Map([[word, 'x']]))).toEqual({ said: { alias: 'rider' }, lost: 'styles' })
    expect(c4Said(drawing('Person'), ['rider', 'Rider', '', ''], new Map())).toEqual({ said: { alias: 'rider', label: 'Rider', description: '' } })
  })
})
