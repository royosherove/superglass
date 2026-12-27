/**
 * Says once, for a drawing that comes to the stage, how many of its shapes come from the pack of AWS where this
 * copy of the app does not hold that pack (src/model/awsPackAwaySays.ts). The watch is started where the page
 * starts, with a server and without one, and looks first at the drawing that is open then: an example opened by
 * its address stands before any change is heard. Where the pack brought a shape nothing is heard and nothing is
 * counted.
 */
import { toast } from '../../commands/context'
import { awsPackAwaySays, awsShapesAway } from '../../model/awsPackAwaySays'
import { awsPackLaysShapes } from '../../model/defaults'
import { useDoc } from '../../store/docStore'

/** The drawings the sentence was said for, by their ids. */
const saidFor = new Set<string>()

/** Says the sentence of the open drawing, unless it was said for that drawing. */
function sayOnce(): void {
  const { doc } = useDoc.getState()
  if (saidFor.has(doc.id)) return
  const says = awsPackAwaySays(awsShapesAway(doc))
  if (says === null) return
  saidFor.add(doc.id)
  toast(says)
}

let watching = false

/** Starts the watch, once: the open drawing is looked at, and then every drawing that comes to the stage. */
export function watchAwsShapesAway(): void {
  if (watching || awsPackLaysShapes()) return
  watching = true
  sayOnce()
  let open = useDoc.getState().doc.id
  useDoc.subscribe((state) => {
    if (state.doc.id === open) return
    open = state.doc.id
    sayOnce()
  })
}
