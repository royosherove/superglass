import { hasGlyph } from '../../glyphs'
import { CONCEPT_GROUPS, conceptById, KINDS } from '../../model/defaults'
import type { ConceptGroup } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { isCopiedShapeId } from '../../packs/id'
import type { ShapeLists } from '../../packs/shape'

/**
 * What a shape's file of a copied pack takes its words from: the model's own lists, which a file cannot add to,
 * and the shapes of the catalogue, one of which it may say it is like. No category of AWS: a copied pack's shape
 * is never one of AWS's. The server reads a pack's files with these lists, and so does the page: there the
 * model also knows the copied shapes that are laid, so `shipped` answers none of them, and what a file is taken
 * for does not hang on which pack was laid first.
 */
export const COPIED_SHAPE_LISTS: ShapeLists<ShapeKind, ConceptGroup> = { kinds: Object.keys(KINDS) as ShapeKind[], groups: CONCEPT_GROUPS, hasGlyph, shipped: (id) => (isCopiedShapeId(id) ? undefined : conceptById(id)) }
