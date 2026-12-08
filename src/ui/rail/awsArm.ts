import { loadOfficialArt } from '../../art'
import { armConcept } from './arm'
import { AWS_SECTION } from './aws'
import { rememberUse } from './lastUsed'
import { armForDoor } from './recent'

/** AWS's later pictures are asked for; a fetch that fails is told by whoever draws them, so nothing is said here. */
export function askForAwsPictures(): void {
  loadOfficialArt().catch(() => undefined)
}

/**
 * Arms an AWS concept picked in the door "AWS", notes it as the one used last there (also one of the catalogue's
 * own, which its family remembers as before), and asks for its picture so that the shape has its sign when it lands.
 * A pick made here is the door's alone to remember: the library's "Recently used" never shows it.
 */
export function armAws(conceptId: string, keep = false): void {
  askForAwsPictures()
  armForDoor(conceptId, () => armConcept(conceptId, keep))
  rememberUse(AWS_SECTION, conceptId)
}
