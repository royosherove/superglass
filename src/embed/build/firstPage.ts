import { VIEWER_FILE } from '../block/blockAddress.mjs'
import { makeBlock } from '../block/makeBlock'

/**
 * The first page that shows a diagram without the app: a short report with one block, written beside a copy
 * of the viewer's file. Opened by a double click it needs nothing but the two files.
 */

/**
 * The folder of the build that holds the first page and its copy of the file. It stands beside dist/ and not
 * in it: the package and the server of the app hand out what dist/ holds, and the page is for neither.
 */
export const FIRST_PAGE_FOLDER = 'dist-first-page'

/** The name of the first page in its folder. */
export const FIRST_PAGE_FILE = 'report.html'

/** The script line of a page that has the viewer's file beside it: the line of every block, with the file's name alone as its address. */
export const SCRIPT_LINE_BESIDE = `<script async src="${VIEWER_FILE}"></script>`

const STYLE = 'body{font:17px/1.55 system-ui,sans-serif;max-width:46rem;margin:2.5rem auto;padding:0 1.25rem;color:#1b1f24;background:#fff}h1{font-size:1.7rem;margin-bottom:.25rem}.note{color:#57606a;font-size:.9rem}'

/** The page of a diagram. It throws where the diagram is too long for a block. */
export function firstPage(diagram: object): string {
  const made = makeBlock(diagram)
  if ('refused' in made) throw new Error('The diagram of the first page is too long for a block.')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Morning at the bakery</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Morning at the bakery</h1>
<p>How a loaf gets from the flour store to the shop counter and the delivery van. The diagram below is part of this page: the page is a file on your disk, and it asks no server for anything.</p>
${made.div}
${SCRIPT_LINE_BESIDE}
<p>Drag the diagram to move it. Nothing you do here changes it.</p>
<p class="note">Not built yet: a switch between 2D and 3D, zooming with the mouse wheel, and use on a phone.</p>
</body>
</html>
`
}
