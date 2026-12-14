import { FILES_A_MESSAGE } from '../../api/chatFiles'
import './files.css'
import { wentWithFiles } from './words'

/**
 * The files a message went with, in a row above its words and under its pictures: the name of each as text, in
 * the look of a chip that waits, without its x. Names alone: where a file lies is shown nowhere here. A screen
 * reader hears them in one phrase before the words of the message. NOTHING for a message that went with no file.
 */
export function SaidFiles({ names = [] }: { names?: readonly string[] }) {
  if (names.length === 0) return null
  const shown = names.slice(0, FILES_A_MESSAGE)
  return (
    <div className="agent__said-files">
      <span className="agent__sr">{wentWithFiles(shown)}</span>
      {shown.map((name, at) => (
        <span key={at} className="agent__said-file" aria-hidden="true">
          {name}
        </span>
      ))}
    </div>
  )
}
