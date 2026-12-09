import { commandHint } from '../../commands/meta'
import { asSentence } from '../../model/shapeWords'

/** What the button of a command says at a rest of the pointer: the command's own title and its second line, as its row of the list of commands has them, each ended as a sentence is. */
export const saysOf = (id: string, title: string | undefined): string => [title, commandHint(id)].flatMap((part) => (part ? [asSentence(part)] : [])).join(' ')
