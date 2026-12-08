import { useDoc } from '../../store/docStore'
import { cameThrough, openCrumbWords } from './through'

/**
 * What the open diagram's name in the breadcrumb says on pointing. Where several shapes open the diagram it
 * names the shape the person came through first ("Inside an agent, through Coding agent. Rename this
 * diagram"): the ways in and out that the inside shows are that shape's. For a diagram one shape alone opens
 * the words are what they were.
 */
export function OpenCrumbWords({ name }: { name: string }) {
  const through = useDoc((s) => cameThrough(s.doc))
  return <>{openCrumbWords(name, through)}</>
}
