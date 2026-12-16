import { become } from '../become'
import { FIXTURE_PHASES, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from '../phasesFixture'
import { shapeThemeOf } from '../themes'
import type { ArchDocument, ID, KindChoice, Vec2 } from '../types'

/**
 * THE EDITS THAT ARE WRITTEN FROM A PHASE ON, one row each: a drawing in three phases and a recipe, made as the
 * store makes it for that act. The law of such an edit is held over every row and every later phase
 * (../phaseEdit.test.ts): whoever hands a new kind of edit over adds its row here.
 */
export interface PhaseEditRow {
  name: string
  drawing: () => ArchDocument
  recipe: (draft: ArchDocument) => void
}

/** Where "Review" stands from "Scale" on in the drawing that says so: two steps south of its row. */
export const SCALE_SAYS: Vec2 = { x: 120, z: 600 }

/** The drawing in which "Review" says a place of its own from "Scale" on, and none from "Pilot" on. */
export function phasesFixtureScaleSays(): ArchDocument {
  const doc = phasesFixture()
  doc.nodes.n_review.later = [{ from: FIXTURE_PHASES.scale, position: { ...SCALE_SAYS } }]
  return doc
}

/** The store's recipe of a place given to a shape. */
function place(draft: ArchDocument, id: ID, to: Vec2): void {
  const node = draft.nodes[id]
  if (node) Object.assign(node.position, to)
}

/** The recipe of a drag: each shape and each bend between two of them goes the same distance. */
export function dragged(shapes: readonly ID[], bends: readonly ID[], by: Vec2): (draft: ArchDocument) => void {
  return (draft) => {
    for (const id of shapes) place(draft, id, { x: draft.nodes[id].position.x + by.x, z: draft.nodes[id].position.z + by.z })
    for (const id of bends) {
      for (const bend of draft.edges[id].waypoints ?? []) {
        bend.x += by.x
        bend.z += by.z
      }
    }
  }
}

/** The recipe of a step of the move handle: each shape goes the same distance and the bends between two of them are laid anew. */
export function pulled(shapes: readonly ID[], bends: readonly ID[], by: Vec2): (draft: ArchDocument) => void {
  return (draft) => {
    for (const id of shapes) place(draft, id, { x: draft.nodes[id].position.x + by.x, z: draft.nodes[id].position.z + by.z })
    for (const id of bends) draft.edges[id].waypoints = (draft.edges[id].waypoints ?? []).map((bend) => ({ x: bend.x + by.x, z: bend.z + by.z }))
  }
}

/** The store's recipe of "Change shape": these shapes become that sort, by the rule that every door has. */
export function becoming(ids: readonly ID[], choice: KindChoice): (draft: ArchDocument) => void {
  return (draft) => {
    const theme = shapeThemeOf(draft)
    for (const id of ids) {
      const node = draft.nodes[id]
      if (node) become(theme, node, choice)
    }
  }
}

const ELSEWHERE: Vec2 = { x: 360, z: 480 }
const toElsewhere = (draft: ArchDocument): void => place(draft, 'n_review', ELSEWHERE)

export const PHASE_EDITS: readonly PhaseEditRow[] = [
  { name: 'a shape of the first phase is given a place', drawing: phasesFixture, recipe: toElsewhere },
  { name: 'a shape that stands elsewhere from a later phase on is given a place', drawing: phasesFixtureMoved, recipe: toElsewhere },
  { name: 'a shape that is another shape from a later phase on is given a place', drawing: phasesFixtureTurned, recipe: toElsewhere },
  { name: 'a shape that the last phase says a place of is given a place', drawing: phasesFixtureScaleSays, recipe: toElsewhere },
  {
    name: 'two shapes of the first phase are given the same place change',
    drawing: phasesFixture,
    recipe: (draft) => {
      for (const id of ['n_build', 'n_review']) place(draft, id, { x: draft.nodes[id].position.x, z: 480 })
    },
  },
  {
    name: 'two connectors of a shape that stands elsewhere from a later phase on are given a name, and one of them a bend',
    drawing: phasesFixtureMoved,
    recipe: (draft) => {
      for (const id of ['e_build_review', 'e_review_deploy_pipeline']) draft.edges[id].label = 'by hand'
      draft.edges.e_review_deploy_pipeline.waypoints = [{ x: 1, z: 2 }]
    },
  },
  { name: 'three shapes are dragged with the bends between them', drawing: phasesFixture, recipe: dragged(['n_ticket', 'n_build', 'n_review'], ['e_build_review'], { x: 24, z: 240 }) },
  { name: 'three shapes are pulled by the move handle, which lays the bends between them anew', drawing: phasesFixture, recipe: pulled(['n_ticket', 'n_build', 'n_review'], ['e_build_review'], { x: 24, z: 240 }) },
  { name: 'a shape that stands elsewhere from a later phase on is moved one step by an arrow key', drawing: phasesFixtureMoved, recipe: dragged(['n_review'], [], { x: 20, z: 0 }) },
  {
    name: 'three shapes are lined up on one edge, each by its own distance, one of which stands elsewhere from a later phase on',
    drawing: phasesFixtureMoved,
    recipe: (draft) => {
      for (const id of ['n_ticket', 'n_build', 'n_review']) place(draft, id, { x: draft.nodes.n_ticket.position.x, z: draft.nodes[id].position.z })
    },
  },
  { name: 'a shape that stands elsewhere from a later phase on is given one number of its place', drawing: phasesFixtureMoved, recipe: (draft) => void (draft.nodes.n_review.position.x = ELSEWHERE.x) },
  { name: 'a shape of the first phase becomes another ready-made shape', drawing: phasesFixture, recipe: becoming(['n_review'], { concept: 'database' }) },
  { name: 'a shape that is another shape from a later phase on becomes a third', drawing: phasesFixtureTurned, recipe: becoming(['n_review'], { concept: 'queue' }) },
  { name: 'a shape that the last phase says a place of becomes a plain outline', drawing: phasesFixtureScaleSays, recipe: becoming(['n_review'], { kind: 'cylinder' }) },
  {
    name: 'a shape of the first phase and one that comes in with a later phase are given places',
    drawing: phasesFixture,
    recipe: (draft) => {
      place(draft, 'n_review', ELSEWHERE)
      place(draft, 'n_reviewer_agent', { x: -120, z: 480 })
    },
  },
]
