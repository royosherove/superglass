# A diagram live in a web page

Use this when the person wants a diagram to show live in a web page of their own, such as a report or a page of
documentation. A reader of that page can move the diagram, zoom, switch between flat and 3D, turn the 3D view
by a cube in its corner, play the data flow, and go into a shape that holds a diagram by a click on it. They cannot change it, and a scenario is not run there. For a still picture, export one: `SKILL.md`, "Exports".

What goes into the page is a block of two lines of HTML: the element that holds the diagram, then the script
line that loads the viewer. Write the block into the page as it comes and change no letter of it. A page with
several diagrams takes one element for each diagram and the script line once.

## With the tools

`embed_diagram {id?, ids?, offline?, title?, view?, play?, screen?, names?, height?}` with `id` answers with what to know of the block, then the block, then its facts as JSON. With `ids` (a list, or "all") or `offline: true` it writes one page into `exports/` and answers its path: every diagram live, and with `offline` no internet needed.

- `view` takes 2d or 3d: what the diagram shows first. `play` takes auto: the
  data flow starts as the diagram opens, and the bar with its Stop stays in sight. `screen` takes phone or computer: the
  diagram is framed close, with the names of its layers whole. For a page that only phones show, from the front in an
  upright frame and with no cube; for a computer, from the corner and clear of the cube. `names` takes off: no layer has its name
  beside its sheet. `height` takes a whole number of pixels from 100 to 4000. Leave all five out unless the person asks.
- A block of more than 40,000 letters is not in the answer. It is written as a whole web page into the folder
  `exports` of the workspace, and the answer says the path and the two lines of that file where the block
  stands. Copy those two lines into the person's page.
- A drawing that keeps the files of a factory folder gets no block from the tool. The person copies it in the
  Export window of the app: Embed in HTML, Copy the block.
- The chat inside the app does not have the tool.

## With the command

`superglass embed` needs a diagram and nothing else: a diagram file alone is enough.

```
superglass embed checkout >> report.html                 # the whole block, added to a page
superglass embed --head >> report.html                   # two diagrams in one page: the script line once,
superglass embed checkout --body >> report.html          # then the element of each
superglass embed payments --body --view 3d --play auto --names off --height 480 >> report.html
superglass embed payments --body --screen phone >> phone.html   # for a page that phones show
superglass embed checkout -o look.html                   # one small page to look at
superglass embed --all -o gallery.html                   # one page with every diagram live
superglass embed checkout --json                         # the block and its facts as data
```

`--view`, `--play` and `--height` take what `view`, `play` and `height` of the tool take. `--offline` goes with `-o`: it also
writes the viewer and its licences beside the page, once for all pages of that folder, never over a file that is
there. It alone needs the built viewer of this copy of Superglass. A page of your own needs `<meta name="viewport" content="width=device-width, initial-scale=1">` in its head for `--screen phone`; a page that `-o` writes has it.

For a page of several diagrams, name them or give `--all`, with `-o`; `--offline` goes with it too. `--title` is its title. The answer names what
is on the page: read that list, for `--all` takes every diagram of the workspace.

## What to tell the person

Say these before the page goes out, each in a sentence:

- The block holds the whole diagram, also what the page does not show at first (hidden layers, notes, decisions,
  kept runs and the files of a factory folder it was made from): whoever can read the page can read all of it.
- A page with the block needs the internet when it opens: it loads the viewer. A page that `-o` wrote with
  `--offline` does not: the viewer stands beside it, so the page and the two files beside it go out together.
- A page with a `Content-Security-Policy` has to allow in `script-src` the site of the script line and `'unsafe-inline'`, and `img-src data:` for pictures. A hash in place of `'unsafe-inline'` changes when the viewer is published anew: such a page keeps its own viewer, with `--offline`.
- Pictures and 3D models whose bytes a workspace stores outside the diagram are not in the block.
- A block holds 2.1 MB at the most. A heavier diagram is refused, and the refusal names a picture as the lighter way.
