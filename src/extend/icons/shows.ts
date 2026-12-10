import { setCounts } from '../../art/check'
import type { IconSetContent } from '../../art/check'
import { hasOfficialPicture } from '../../art/grammar'
import { cfnType } from '../../model/cfn'
import { conceptById } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { diagramsOf } from './diagrams'

/**
 * What a set would show, for an agent's try on a diagram (`try_extension`): how much of the catalogue the set
 * drew by hand and what draws the rest, and what the shapes of this diagram would be drawn with. An agent cannot
 * see its set until the person added it: these lines are what it reads instead.
 */

/** How many concepts a line names before it counts the rest. */
const NAMED = 12

/** "12 of 190 concepts drawn by hand: inbox, developer; the grammar draws 178." */
function drawnSaid(content: IconSetContent): string {
  const { own, rest, all } = setCounts(content)
  const byHand = Object.keys(content.pictures)
  const named = byHand.length === 0 ? '' : `: ${byHand.slice(0, NAMED).join(', ')}${byHand.length > NAMED ? ` and ${byHand.length - NAMED} more` : ''}`
  return `${own} of ${all} concepts drawn by hand${named}; ${content.grammar ? `the grammar draws ${rest}` : `Icon tiles stand in for ${rest}`}.`
}

/** What the shapes of the diagram that are made from a concept would be drawn with, in every diagram of the document. */
function diagramSaid(content: IconSetContent, doc: ArchDocument): string {
  let byHand = 0
  let standIn = 0
  let official = 0
  for (const diagram of diagramsOf(doc)) {
    for (const node of Object.values(diagram.nodes)) {
      const concept = conceptById(node.concept)
      // A zone stays a region in every set, a shape that stays plain its outline, and a shape with a picture of its own keeps it.
      if (!concept || concept.kind === 'zone' || concept.plain || node.artSvg) continue
      // A resource type of CloudFormation is drawn as the concept it wears, and is a plain shape in every set where it wears none.
      const drawnAs = cfnType(concept.id) ? concept.aws?.wears : concept.id
      if (drawnAs === undefined) continue
      if (hasOfficialPicture(drawnAs)) official++
      else if (Object.hasOwn(content.pictures, drawnAs)) byHand++
      else standIn++
    }
  }
  const shapes = byHand + standIn + official
  if (shapes === 0) return 'This diagram has no shape made from a concept: the set would change nothing in it.'
  // "1 of AWS's own icons", "2 of AWS's own icons": one form for every count.
  const maker = official === 0 ? '' : ` and ${official} of AWS's own icons`
  return `Of the ${shapes} concept shapes of this diagram, ${byHand} would show a picture drawn by hand, ${standIn} a picture ${content.grammar ? 'from the grammar' : 'of Icon tiles'}${maker}. The diagram changes only when the person chooses the theme.`
}

export function showsOfSet(content: IconSetContent, doc: ArchDocument): string[] {
  return [drawnSaid(content), diagramSaid(content, doc)]
}
