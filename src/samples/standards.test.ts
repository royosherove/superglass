import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import type { ArchDocument, NodeItem } from '../model/types'
import { startDiagram } from './builder'
import { KEEPS_ITS_IDS, READABLE_IDS } from './idsTestkit'
import { loadSample, SAMPLES } from './index'
import { lendingDesk, roundOf } from './onlyTellsTestkit'
import { layerTint } from './palette'
import { stolenAccessKey } from './response/stolenKey'
import { withSankeyOf } from './sankey/kit'
import { DRAWING_STANDARDS, FACTORY_STANDARDS, NOT_ASKED_OF_A_TOUR, ONLY_TELL, TELLING_STANDARDS, factoryProblems, tellingProblems } from './standards'
import type { Standard } from './standards'
import { themesUnderTest } from './testThemes'

/**
 * The standards made callable on any document are proven to BITE: every listed example meets them in every
 * shape theme, and for each relation one small spoiled copy of an example answers that relation's sentence.
 */
const THEMES = themesUnderTest()
const EXAMPLES = SAMPLES.filter((sample) => !sample.testing).map((sample) => sample.id)

const load = (id: string, theme: string = CLASSIC_THEME): ArchDocument => loadSample(id, theme) as ArchDocument

/** The standards an example is held to: every one, but the readable ids for a drawing that keeps the ids of its reader. */
const heldTo = (id: string): readonly Standard[] => (id in KEEPS_ITS_IDS ? DRAWING_STANDARDS.filter((standard) => standard.name !== READABLE_IDS) : DRAWING_STANDARDS)

describe.each(THEMES)('every listed example, in the %s theme', (theme) => {
  it.each(EXAMPLES)('%s is drawn to the standard', (id) => {
    const doc = load(id, theme)
    expect(heldTo(id).flatMap((standard) => standard.problems(doc))).toEqual([])
  })

  // A drawing with no scenario of its own is no factory, and neither is one that only tells: how it runs is asked of the others, as factory.test.ts does.
  it.each(EXAMPLES.filter((id) => (load(id).factory?.scenarios ?? []).length > 0 && !ONLY_TELL.includes(id)))('%s runs to the standard', (id) => {
    expect(factoryProblems(load(id, theme))).toEqual([])
  })
})

/* ------------------------------------------------------------------ each relation, on a spoiled copy */

/** The example the copies are spoiled from: a line with ways back, a person with a name under them, a load. */
const BASE = 'ticket-to-pull-request'

const shape = (doc: ArchDocument, key: string): NodeItem => doc.nodes[`n_${key}`]
const onto = (moved: NodeItem, other: NodeItem): void => {
  moved.position = { ...other.position }
}
/** The office of a shape never opens: whatever comes to it waits for good. */
const closed = (node: NodeItem): void => {
  node.factory = { ...node.factory, hours: 'closed' }
}

/** For each standard by its name, what spoils a copy of the example so that the standard no longer holds. */
const SPOILED: Readonly<Record<string, (doc: ArchDocument) => void>> = {
  'its diagrams inside can be opened': (doc) => {
    shape(doc, 'agent').explodesTo = 'g_nowhere'
  },
  'its ids are readable': (doc) => {
    doc.nodes.ci_again = { ...shape(doc, 'ci'), id: 'ci_again', position: { x: 2000, z: 2000 } }
  },
  'every id is used once': (doc) => {
    doc.views[0].id = doc.layers[0].id
  },
  'its shapes and bends are on the grid': (doc) => {
    shape(doc, 'ci').position.x += 5
  },
  'it is centred within a tenth of its size': (doc) => {
    for (const node of Object.values(doc.nodes)) node.position.x += 2000
  },
  'no shapes overlap on a layer': (doc) => onto(shape(doc, 'ci'), shape(doc, 'pull_request')),
  'no shapes overlap across layers': (doc) => onto(shape(doc, 'reviewer'), shape(doc, 'ci')),
  'every shape is named': (doc) => {
    shape(doc, 'ci').label = ''
  },
  'every connector says both its sides': (doc) => {
    doc.edges.e_new_ticket_to_agent.source.side = 'auto'
  },
  'every bend is written': (doc) => {
    doc.edges.e_ci_to_agent.waypoints = []
  },
  'connectors are clear of shapes': (doc) => {
    const [a, b] = [shape(doc, 'pull_request').position, shape(doc, 'ci').position]
    shape(doc, 'checkpoint').position = { ...a, x: (a.x + b.x) / 2 }
  },
  'connectors are clear of names': (doc) => {
    // Into the south side of a person, where their name hangs.
    doc.edges.e_reviewer_agent_to_reviewer.target.side = 's'
    doc.edges.e_reviewer_agent_to_reviewer.waypoints = []
  },
  'it opens from a saved copy with no repair': (doc) => {
    shape(doc, 'ci').size.width = -10
  },
  'every shape is a concept of the catalogue, a zone that only frames shapes or a note that only says words': (doc) => {
    delete shape(doc, 'ci').concept
  },
  'there is nothing to fix': (doc) => {
    // What the agent gives up on has no way on.
    delete doc.edges.e_agent_to_reviewer
  },
  'each scenario can happen': (doc) => {
    // A step that cannot happen: the story opens on the last connector of the line.
    if (doc.factory) doc.factory.scenarios[0].steps[0].hops[0].edge = 'e_reviewer_to_main'
  },
  'there is nothing to fix with each scenario in hand': (doc) => {
    if (doc.factory) doc.factory.scenarios[0].steps[0].hops[0].edge = 'e_reviewer_to_main'
  },
  'each lead finishes': (doc) => closed(shape(doc, 'reviewer')),
  'each lead travels every told hop in order': (doc) => {
    // The story tells the way back of a red run after the merge: the lead never travels it.
    const steps = doc.factory?.scenarios[0].steps
    steps?.push({ id: 's_ticket_extra', hops: [{ edge: 'e_ci_to_agent' }], say: 'It goes back.' })
  },
  'each load ends with nothing gone wrong': (doc) => closed(shape(doc, 'new_ticket')),
  'the built-in scenario plays': (doc) => closed(shape(doc, 'reviewer')),
}

/**
 * The one relation no document can spoil today: the router draws through every bend point it is given, however
 * the bend lies (tried: a curved and a straight connector, a held south side, a far bend, a bend inside the
 * shape it leaves). The check it asks is proven on a route of the test's own in quality.test.ts ("missedBends").
 */
const NO_DOCUMENT_SPOILS = ['the router goes through every bend']

const ALL: readonly Standard[] = [...DRAWING_STANDARDS, ...FACTORY_STANDARDS]

describe('an example that keeps the ids of its reader', () => {
  it('is let off one standard that stands, the readable ids, and is an example of the list', () => {
    expect(DRAWING_STANDARDS.filter((standard) => standard.name === READABLE_IDS)).toHaveLength(1)
    expect(EXAMPLES).toEqual(expect.arrayContaining(Object.keys(KEEPS_ITS_IDS)))
  })

  it.each(Object.keys(KEEPS_ITS_IDS))('%s has ids that are not the readable ones, and uses each once', (id) => {
    const problems = (name: string): string[] => DRAWING_STANDARDS.filter((standard) => standard.name === name).flatMap((standard) => standard.problems(load(id)))
    expect(problems(READABLE_IDS)).not.toEqual([])
    expect(problems('every id is used once')).toEqual([])
  })
})

describe('each standard', () => {
  it('has one spoiled copy, and the table names no standard that is gone', () => {
    expect([...Object.keys(SPOILED), ...NO_DOCUMENT_SPOILS].sort()).toEqual(ALL.map((standard) => standard.name).sort())
  })

  it.each(Object.keys(SPOILED))('"%s" holds of the example and says so of its spoiled copy', (name) => {
    const standard = ALL.find((one) => one.name === name) as Standard
    const doc = load(BASE)
    expect(standard.problems(doc)).toEqual([])
    SPOILED[name](doc)
    expect(standard.problems(doc).length).toBeGreaterThan(0)
  })
})

/* ------------------------------------------------------------------ the one shape that needs no concept */

describe('a zone that only frames shapes', () => {
  const standard = ALL.find((one) => one.name === 'every shape is a concept of the catalogue, a zone that only frames shapes or a note that only says words') as Standard
  /** The example with such a zone: the frame round what its agents load on demand, with a connector that ends at it. */
  const WITH_FRAME = 'ai-software-factory'
  const frame = (doc: ArchDocument): NodeItem => shape(doc, 'extensions')
  const SAID = ['n_extensions is no concept of the catalogue.']

  it('needs no concept of the catalogue: the frame of the AI software factory is one', () => {
    const doc = load(WITH_FRAME)
    expect([frame(doc).kind, frame(doc).concept]).toEqual(['zone', undefined])
    expect(standard.problems(doc)).toEqual([])
  })

  const OTHERS: Record<string, (doc: ArchDocument) => void> = {
    'a box': (doc) => {
      frame(doc).kind = 'box'
    },
    'a zone that holds nothing': (doc) => {
      frame(doc).position.x += 5000
    },
    'a zone at which a flow ends': (doc) => {
      doc.edges.e_always_on_to_extensions.factory = { role: 'flow' }
    },
    'a zone with a part in a run': (doc) => {
      frame(doc).factory = { role: 'work' }
    },
  }

  it.each(Object.keys(OTHERS))('lets nothing else pass with no concept: %s', (other) => {
    const doc = load(WITH_FRAME)
    OTHERS[other](doc)
    expect(standard.problems(doc)).toEqual(SAID)
  })
})

/* ------------------------------------------------------------------ the other shape that needs no concept */

describe('a note that only says words', () => {
  const standard = ALL.find((one) => one.name === 'every shape is a concept of the catalogue, a zone that only frames shapes or a note that only says words') as Standard
  /** A drawing with such a note beside a story: it names the source that the drawing follows. */
  const withNote = (): ArchDocument => stolenAccessKey(CLASSIC_THEME)
  const note = (doc: ArchDocument): NodeItem => shape(doc, 'note')
  const SAID = ['n_note is no concept of the catalogue.']

  it('needs no concept of the catalogue: the note of the stolen access key is one', () => {
    const doc = withNote()
    expect([note(doc).kind, note(doc).concept]).toEqual(['note', undefined])
    expect(standard.problems(doc)).toEqual([])
  })

  const OTHERS: Record<string, (doc: ArchDocument) => void> = {
    'a box': (doc) => {
      note(doc).kind = 'box'
    },
    'a note at which a connector ends': (doc) => {
      doc.edges.e_timeline_to_review.target.nodeId = note(doc).id
    },
    'a note from which a connector leaves': (doc) => {
      doc.edges.e_timeline_to_review.source.nodeId = note(doc).id
    },
    'a note with a part in a run': (doc) => {
      note(doc).factory = { role: 'work' }
    },
  }

  it.each(Object.keys(OTHERS))('lets nothing else pass with no concept: %s', (other) => {
    const doc = withNote()
    OTHERS[other](doc)
    expect(standard.problems(doc)).toEqual(SAID)
  })
})

/* ------------------------------------------------------------------ the one shape that may be turned */

describe('a boundary drawn as a line', () => {
  const standard = ALL.find((one) => one.name === 'its shapes and bends are on the grid') as Standard
  /** The example with such a line lying across: between the payments and the payment provider. */
  const WITH_LINE = 'ride-request'
  const line = (doc: ArchDocument): NodeItem => shape(doc, 'outside')

  it('may lie across, by a quarter turn: the ride request has one', () => {
    const doc = load(WITH_LINE)
    expect([line(doc).concept, line(doc).rotation]).toEqual(['threat-trust-line', 90])
    expect(standard.problems(doc)).toEqual([])
  })

  const OTHERS: Record<string, (doc: ArchDocument) => string> = {
    'the line turned by another angle': (doc) => {
      line(doc).rotation = 45
      return 'n_outside'
    },
    'the line lifted': (doc) => {
      line(doc).lift = 20
      return 'n_outside'
    },
    'another shape turned a quarter': (doc) => {
      shape(doc, 'provider').rotation = 90
      return 'n_provider'
    },
  }

  it.each(Object.keys(OTHERS))('lets nothing else pass: %s', (other) => {
    const doc = load(WITH_LINE)
    const spoiled = OTHERS[other](doc)
    expect(standard.problems(doc)).toEqual([`${spoiled} is turned or lifted.`])
  })
})

describe('a bar of a Sankey', () => {
  const standard = ALL.find((one) => one.name === 'its shapes and bends are on the grid') as Standard
  const offGrid = (node: NodeItem): boolean => node.position.x % 20 !== 0 || node.position.z % 20 !== 0

  /** A Sankey of three bars, laid from a table, beside one shape that is no bar. */
  function withSankey(): ArchDocument {
    const d = startDiagram('A river to the sea')
    d.layer('land', { name: 'The land', color: layerTint('green') })
    d.shape('land', 'spring', { concept: 'email', label: 'Spring', at: [-600, 0] })
    return withSankeyOf(d.build(), { table: 'From, To, Amount\nRiver, Lake, 9\nLake, Sea, 6', layer: 'land', middle: [0, 0] })
  }

  it('stands where its Sankey lays it, off the grid of 20, and the standard of the grid asks nothing of it', () => {
    const doc = withSankey()
    expect(Object.values(doc.nodes).filter(offGrid).map((node) => node.id)).toEqual(['n_river', 'n_lake', 'n_sea'])
    expect(standard.problems(doc)).toEqual([])
  })

  it('lets nothing else pass: a shape that is no bar off the grid, and a bar that is lifted', () => {
    const moved = withSankey()
    moved.nodes.n_spring.position.x += 5
    expect(standard.problems(moved)).toEqual(['n_spring is off the grid of 20.'])
    const lifted = withSankey()
    lifted.nodes.n_lake.lift = 20
    expect(standard.problems(lifted)).toEqual(['n_lake is turned or lifted.'])
  })
})

/* ------------------------------------------------------------------ a drawing that only tells */

/** A caption of more words than the stage shows at its widest. */
const TOO_LONG = Array.from({ length: 80 }, () => 'word').join(' ')

/** For each relation of a drawing that only tells by its name, what spoils a copy of the made-up drawing so that it no longer holds. */
const SPOILED_TOUR: Readonly<Record<string, (doc: ArchDocument) => void>> = {
  'it has a scenario of its own, and each is a tour': (doc) => {
    delete doc.factory
  },
  'every step stands at a shape of the drawing and has no hop': (doc) => {
    roundOf(doc).steps[1].at = { node: 'n_cellar' }
  },
  'no scenario lists a start': (doc) => {
    roundOf(doc).starts.push({ at: { node: 'n_desk' }, when: 0 })
  },
  'no shape takes part in a run': (doc) => {
    shape(doc, 'lending').factory = { role: 'work' }
  },
  'each scenario has eight steps at the most': (doc) => {
    const { steps } = roundOf(doc)
    for (let more = 1; steps.length <= 8; more++) steps.push({ ...steps[0], id: `s_round_more_${more}` })
  },
  'no caption, no title and no opening sentence is cut': (doc) => {
    roundOf(doc).steps[0].say = TOO_LONG
  },
  'each built-in scenario starts no work': (doc) => {
    shape(doc, 'desk').factory = { role: 'source' }
  },
}

/** The second half of a relation that asks two things, and the other two places where words are cut: each by what spoils a copy and the relation that then speaks. */
const ALSO_SPOILS: Readonly<Record<string, { relation: string; spoil: (doc: ArchDocument) => void }>> = {
  'a second scenario that is no tour': {
    relation: 'it has a scenario of its own, and each is a tour',
    spoil: (doc) => {
      doc.factory?.scenarios.push({ ...roundOf(doc), id: 's_second', name: 'A second round', steps: [] })
    },
  },
  'a step with a hop': {
    relation: 'every step stands at a shape of the drawing and has no hop',
    spoil: (doc) => {
      roundOf(doc).steps[1].hops.push({ edge: 'e_desk_to_lending' })
    },
  },
  'a title that is cut': {
    relation: 'no caption, no title and no opening sentence is cut',
    spoil: (doc) => {
      roundOf(doc).steps[2].title = TOO_LONG
    },
  },
  'an opening sentence that is cut': {
    relation: 'no caption, no title and no opening sentence is cut',
    spoil: (doc) => {
      roundOf(doc).about = TOO_LONG
    },
  },
}

const telling = (name: string): Standard => TELLING_STANDARDS.find((one) => one.name === name) as Standard

describe('a drawing that only tells', () => {
  it.each(THEMES)('meets what is asked of its kind in the %s theme', (theme) => {
    expect(tellingProblems(lendingDesk(theme))).toEqual([])
  })

  it('has one spoiled copy for each relation of its own, and the table names no relation that is gone', () => {
    expect(Object.keys(SPOILED_TOUR).sort()).toEqual(TELLING_STANDARDS.map((standard) => standard.name).sort())
    expect(TELLING_STANDARDS).toHaveLength(7)
  })

  it.each(Object.keys(SPOILED_TOUR))('"%s" holds of the drawing and says so of its spoiled copy', (name) => {
    const doc = lendingDesk()
    expect(telling(name).problems(doc)).toEqual([])
    SPOILED_TOUR[name](doc)
    expect(telling(name).problems(doc).length).toBeGreaterThan(0)
  })

  it.each(Object.keys(ALSO_SPOILS))('is told of %s', (other) => {
    const doc = lendingDesk()
    ALSO_SPOILS[other].spoil(doc)
    expect(telling(ALSO_SPOILS[other].relation).problems(doc).length).toBeGreaterThan(0)
  })

  it('may stand with a step at a shape of a diagram inside a shape, and not at one of a diagram that the drawing does not hold', () => {
    const stands = telling('every step stands at a shape of the drawing and has no hop')
    const doc = lendingDesk()
    roundOf(doc).steps[2].at = { node: 'n_shelves', diagram: 'g_stacks' }
    expect(stands.problems(doc)).toEqual(['"A round of the desk": step 3 stands at no shape of the drawing.'])
    doc.diagrams = { g_stacks: { ...structuredClone(doc), id: 'g_stacks', name: 'The stacks' } }
    expect(stands.problems(doc)).toEqual([])
  })

  it('is asked every relation of a factory but one that stands: a shape that is no concept of the catalogue is said', () => {
    expect(FACTORY_STANDARDS.filter((standard) => standard.name === NOT_ASKED_OF_A_TOUR)).toHaveLength(1)
    const doc = lendingDesk()
    delete shape(doc, 'shelves').concept
    expect(TELLING_STANDARDS.flatMap((standard) => standard.problems(doc))).toEqual([])
    expect(tellingProblems(doc)).toEqual(['n_shelves is no concept of the catalogue.'])
  })

  it('is told of a shape that takes part in a run', () => {
    const doc = lendingDesk()
    SPOILED_TOUR['no shape takes part in a run'](doc)
    expect(tellingProblems(doc)).toContain('n_lending takes part in a run.')
  })

  it('is told of a second scenario that is no tour', () => {
    const doc = lendingDesk()
    ALSO_SPOILS['a second scenario that is no tour'].spoil(doc)
    expect(tellingProblems(doc)).toContain('"A second round" is no tour.')
  })
})

describe('the examples that only tell', () => {
  it('has examples to hold', () => {
    expect(ONLY_TELL.length).toBeGreaterThan(0)
  })

  it('are listed examples, each named once, with a scenario of their own, and meet what is asked of their kind in every theme', () => {
    expect(ONLY_TELL.filter((id) => !EXAMPLES.includes(id))).toEqual([])
    expect(ONLY_TELL.filter((id, index) => ONLY_TELL.indexOf(id) !== index)).toEqual([])
    for (const id of ONLY_TELL) {
      expect((load(id).factory?.scenarios ?? []).length, id).toBeGreaterThan(0)
      for (const theme of THEMES) expect(tellingProblems(load(id, theme)), `${id} in the ${theme} theme`).toEqual([])
    }
  })
})
