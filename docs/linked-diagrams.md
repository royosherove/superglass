# Linked diagrams

A Diagram shape links to another diagram: one in your workspace, or one at a web address that starts with
`https://`. Under its name it shows the name of that diagram, or the host of the address.

## Link a shape

Add the shape "Diagram", right-click it and choose "Options…". The tab "Linked diagram" has two fields:

- "Links to": pick a diagram from your workspace. An agent can do this too ([`addShape`](api.md#addshape)).
- "Its file in the workspace, or a web address": type a file name, such as `billing.superglass.json`, or an
  address such as `https://diagrams.example.com/billing.superglass.json`.
  [SECURITY.md](../SECURITY.md#what-it-calls-outside-your-computer) says which web addresses are allowed.

## Open the linked diagram

Select the shape and press Ctrl+Enter (Cmd+Enter on a Mac), the key of "Open the diagram inside". Or
right-click it and choose "Open the linked diagram", or press "Open it in a tab" in its options. A diagram
from your workspace opens in a tab.

## A copy instead of a link

A copy lies in your drawing, and so in every picture and file of it. Right-click a shape, choose "Put a copy
of a diagram here…" and pick a diagram of your workspace. A shape that has a diagram is asked about first.

A copy remembers its original. With the shape selected, "Diagram inside" in the panel says what it is a copy
of and how much you changed in it. "Bring up to date…" shows what is new in the original and changes nothing
until you press "Bring up to date". Your own changes stay, unless you choose "Take the original".
Tick "Keep it up to date by itself from now on" there, and a change of the original comes a few seconds later;
one Undo takes it back. A copy that you changed is left alone until you bring it up to date yourself. An agent
does it all with [`insertDiagram`](api.md#insertdiagram) and
[`updateFromOriginal`](api.md#updatefromoriginal).

## A diagram on the web

The first time you open one, the app asks "Download a linked diagram?" and shows the host and the address.

- "Not now" is the default, so Enter and Esc download nothing.
- "Download": the server on your computer gets the file from the host, saves a copy in the workspace and
  opens the copy in a new tab. A linked diagram can be up to 10 MB, and the host has 20 seconds to send it.

After that, the saved copy opens right away and the app asks nothing. Only your own click asks or downloads:
reloading the page, or a program that drives the app, opens nothing for such a shape.

## When the host points to another address

A host may answer that the diagram is at another address. The app does not go there by itself: the question
shows the host of the new address and one button, "Link this shape to that address". Press it and the link
of the shape changes (one Undo step), then the app asks again before it downloads. From then on the app
checks the new address for this shape and no longer asks the old one.

## A button that waits

A button that downloads or links can appear right under your pointer. A click there is ignored, and the
question says why: move the pointer and click again, or use the keyboard. The button "Update the linked
diagram" of a message waits in the same way but says nothing: move the pointer and click again.

## Check for changes

When you open a linked diagram, the app asks the host whether it has changed: once a day at the most, and
first a day after the download. Only the browser where you pressed "Download" checks, or one where you
switched the check on. A drawing that just stays open, and a shape that nobody opens, are never checked.

Select the shape and open the list of commands, Ctrl+K (Cmd+K on a Mac), or right-click the shape. The rows
there name the host, such as "Check diagrams.example.com for changes".

- "Check the linked diagram when I go inside" switches the check off for that address, and on again.
- "Check the linked diagram for changes" asks the host now.

## Update, and go back

A changed diagram is downloaded and saved next to your copy, which stays as it is. A message says "Changed
online." and has the button "Update the linked diagram": it opens the changed diagram in a new tab. "Use the
previous copy of the linked diagram" brings back the copy from before the update.

## Where the copies are

The copies are in the folder `.linked` of the workspace: up to 200 addresses and 500 MB.
[running.md](running.md#what-is-kept-where) lists the files. When the folder is full, nothing more is
downloaded until you forget a copy. A saved file that a backup tool gave a second name (a hard link) does
not count as a copy: opening the shape asks before it downloads again, and the list of kept copies leaves
it out.

## The list of kept copies, and Forget

"Kept copies of linked diagrams…" in the list of commands shows every copy in the workspace, each with the
button "Forget". "Forget the copy of the linked diagram" forgets the copy of the selected shape. Both ask
first, with "Keep it" and "Forget it". Forgetting deletes the copy, the copy before it and an update that
was waiting, and cannot be undone. The shape and its link stay: opening the shape asks before it downloads
again, and the app no longer checks that address by itself.

A script reads the list with `superglass list --linked` ([cli.md](cli.md)), an agent with the tool
`list_diagrams` ([mcp.md](mcp.md)); [api.md](api.md#linked-diagrams) has the requests.
