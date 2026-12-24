import { addressLinkedBy } from '../../model/linkedDiagram'
import { openDiagramOf } from '../../scene/diagramTransition'
import { askAboutAddress } from '../../scene/linkFollower'
import { handedToTheStage, stageIsAReaders } from '../../scene/readersStage'
import { useDoc } from '../../store/docStore'

/**
 * A PERSON'S OWN PRESS TO GO INSIDE A SHAPE.
 *
 * A Diagram shape may link to a diagram on the web. The copy that the workspace keeps of it is asked for, and
 * where none is kept the question about downloading it is opened, from here and nowhere else (./kept.ts has
 * what follows the press). So this function is called by the handlers of a
 * person's own press alone: the pointer, the chip in a shape's corner, the command, the inspector, the Story
 * view's "Go inside", the menu of an end inside a shape, the row of a shape's card, the small 3D model
 * that stands over a shape, and a reader's click on a shape of an embedded diagram. Whatever a program, a
 * film, a run or a reload drives calls `openDiagramOf` itself, which opens nothing for such a shape and asks
 * nothing.
 *
 * Every other shape goes on to `openDiagramOf` with what the handler handed over, and with the word that shows
 * the diagram from its start view (`fromStart`): a person who goes inside is shown it as it says it opens.
 *
 * ON THE STAGE OF A READER (the embedded viewer) none of this happens. The press is answered by the way in
 * that was handed to the stage, which holds the diagram inside to the bounds of that stage, makes no diagram
 * and asks about no address, whatever the handler handed over; where no way in was handed it opens nothing.
 * So every handler above is held there by this one line.
 */
export function goInsideByPress(...asked: Parameters<typeof openDiagramOf>): Promise<boolean> {
  if (stageIsAReaders()) return handedToTheStage().goesInside?.(asked[0]) ?? Promise.resolve(false)
  const address = addressLinkedBy(useDoc.getState().doc.nodes[asked[0]])
  if (!address) return openDiagramOf(asked[0], { ...asked[1], fromStart: true })
  askAboutAddress(address, asked[0])
  return Promise.resolve(false)
}
