import { GraduationCap } from 'lucide-react'
import { runCommand } from '../../../commands/registry'
import { doorOf } from '../../../tutorials/doors'
import { useRunning } from '../../../tutorials/running'
import { Button } from '../../kit'
import { useShellCommand } from '../useShellCommand'

/** The tutorial in which a person builds a story: its row of the table of tutorials, and the command that starts it. */
const LESSON = 'storyBuild'
const START = `help.tutorial.${LESSON}`

/**
 * One quiet line under the other ways to a story: it starts the tutorial that builds one, named by the title
 * its row of the table of tutorials has. Not drawn while a tutorial runs (its card is on the stage, and the line
 * would start another), nor where the tutorial is not offered.
 */
export function ShowMeHow() {
  const command = useShellCommand(START)
  const inTutorial = useRunning()
  const title = doorOf(LESSON)?.title
  if (inTutorial || !command.registered || !command.enabled || title === undefined) return null
  return (
    <Button size="sm" variant="ghost" className="story-doors__lesson" icon={<GraduationCap />} data-command={START} onClick={() => runCommand(START)}>
      Show me how: the tutorial “{title}”
    </Button>
  )
}
