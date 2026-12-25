# Extend Superglass: packs, views and rules of your own

Read this when the person wants something of their own in the app, not in one diagram. What is added is
data: Superglass runs no code from it. With no terminal, you explain and offer: the person types the commands.

For a shape in ONE diagram no pack is needed: `addShape` with `"artSvg"` or `"parts"` (the operations: `reference.md`).

## What can be added

<!-- ways:start -->
| What | What it is | The person says | Who makes it | The check | The steps |
| --- | --- | --- | --- | --- | --- |
| Pack | New shapes, pictures to place and an icon set, in a folder that you install. | "make me a pack of shapes for ..." | The person's own agent with a terminal, or the person by hand | `superglass pack check <folder>` | `extend.md`, "A pack" |
| View | A tab of your own that shows the numbers of a run your way. | "make me a view that ..." | The chat's agent, or the person's own | `superglass extension try <file>` | `extensions.md`, "The path, every time" |
| Rule | A check of your own: each shape that breaks it is marked on the drawing and listed in Build under “To fix”. | "flag every ... that ..." | The chat's agent, or the person's own | `superglass extension try <file>` | `extensions.md`, "The path, every time" |
<!-- ways:end -->

<!-- examples:start -->
Examples of each: `extend-examples.md`.
<!-- examples:end -->

## Who does what

- **An agent with a terminal**, the person's own, can make all three. It also makes an icon set by itself
  ("make me a set of icons like ..."), with no pack: the steps are those of a view.
- **The agent of the chat inside Superglass** has tools only: no terminal, and it writes no file. If you are
  that agent, you make a view, an icon set and a rule, and offer them. You cannot make a pack: say so, and
  that their own agent or they themselves can, with this page.
- **The person installs and adds.** You never do it for them, also when they ask you to: say that the last
  step is theirs, and give them the line to type or name the button to press.

## A pack

A pack is a folder: one small file that says what the pack is, a `.json` file for each shape, and pictures as
`.svg` files. Write every file inside the folder of the pack and nowhere else. The starter is the pack
`examples/packs/hello`, which comes with Superglass. If the command is not on the PATH: `SKILL.md`.

1. **Make the folder**: `superglass pack new my-pack` writes the starter into a new folder `my-pack`, where
   the person says or in the folder you work in. Never make it inside `packs/` of a workspace: a folder there
   is an installed pack. Its name is the id of the pack: lower-case letters, digits and hyphens, 30 at most.
   Saved diagrams keep it, so pick one that will not change. The steps below change its files.
2. **Change the small file**, `my-pack/superglass-pack.json`. `format`, `version` and `brings` must be there;
   the rest may be left out. `brings` names the folders that are read: `shapes`, `icons`, `iconSet`. For
   shapes alone it is `{ "shapes": { "contract": 1 } }`. `samples` names up to six shapes by id: the pack's
   card shows them. This is the starter's `superglass-pack.json`:

```json
{
  "format": "superglass-pack",
  "version": 1,
  "name": "Hello pack",
  "about": "Three pictures and two shapes to try a pack with.",
  "release": "1.0.0",
  "author": "Superglass",
  "license": "MIT",
  "samples": ["router", "crate"],
  "brings": { "icons": { "contract": 1 }, "shapes": { "contract": 1 } }
}
```

3. **Change or add a shape file**, `my-pack/shapes/<id>.json`. The file's name is the shape's id:
   lower-case letters, digits and hyphens. `name` (40 characters at most), `hint` (one sentence, 120 at
   most), `group` and `kind` must be there; `style`, `size`, `words` and `order` may. For a shape that is only
   drawn and does nothing in a run, add `"run": { "role": "none" }`. This is the starter's
   `shapes/router.json`:

```json
{
  "name": "Router",
  "hint": "Sends each request to the agent that can answer it",
  "group": "Agents",
  "kind": "hexagon",
  "style": { "fill": "#2f7de1" },
  "size": { "width": 120, "depth": 90, "height": 24 },
  "words": "dispatcher switchboard",
  "order": 1
}
```

   `group` is one of `Agents`, `Agent processes`, `People`, `Channels`, `Triggers`, `Workflows`, `Harnesses`,
   `Models`, `Decisions`, `Context`, `Extensions`, `Tools`, `Work and code`, `CI/CD`, `Tests`, `Environments`,
   `Access and safety`, `Flow` and `Architecture`. No fit: `Flow`.
   `kind` is the outline, such as `box`, `roundedBox`, `hexagon`, `cylinder`, `diamond` and `person`. The
   check names every one when a file says another.
4. **Draw a picture for a shape**: `my-pack/shapes/<id>.svg`, beside the `.json`. Without one the `.json`
   is enough: the shape is its outline in its colour, as the starter's `shapes/crate.json`. The root has
   `xmlns` and `viewBox="0 0 W D"`. Inside it: up to 60 of `rect`, `circle`, `ellipse`, `line`, `polyline`,
   `polygon` and `path`, each with `fill` (black if left out), `stroke` or both, as a hex colour or `none`.
   No groups, text, images, gradients, styles or transforms. Draw every picture yourself: copy no icon and
   no logo of a product. This is the starter's `shapes/router.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path d="M23.5 21.5 A12 12 0 0 1 40.5 21.5 L38.4 23.6 A9 9 0 0 0 25.6 23.6 Z" fill="#2f6fde"/>
  <path d="M27.4 25.4 A6.5 6.5 0 0 1 36.6 25.4 L34.5 27.5 A3.5 3.5 0 0 0 29.5 27.5 Z" fill="#2f6fde"/>
  <circle cx="32" cy="30" r="1.8" fill="#2f6fde"/>
  <path d="M12.6 15.6 L15.4 14.4 L22.4 35 L19.6 36 Z" fill="#16335f"/>
  <path d="M51.4 15.6 L48.6 14.4 L41.6 35 L44.4 36 Z" fill="#16335f"/>
  <circle cx="14" cy="14" r="3.5" fill="#ffd23f" stroke="#16335f" stroke-width="2"/>
  <circle cx="50" cy="14" r="3.5" fill="#ffd23f" stroke="#16335f" stroke-width="2"/>
  <rect x="8" y="34" width="48" height="18" rx="4" fill="#2f6fde" stroke="#16335f" stroke-width="2.5"/>
  <circle cx="18" cy="43" r="2.5" fill="#9be28a"/>
  <circle cx="27" cy="43" r="2.5" fill="#9be28a"/>
  <circle cx="36" cy="43" r="2.5" fill="#ffd23f"/>
  <rect x="42" y="41.5" width="8" height="3" rx="1.5" fill="#16335f"/>
</svg>
```

5. **Pictures to place by themselves** go into `my-pack/icons/<name>.svg`, by the same rules, with `icons`
   in `brings`. The starter has three: `icons/crate.svg`, `icons/lighthouse.svg` and `icons/router.svg`.
6. **An icon set** is `my-pack/iconSet/grammar.json`, `iconSet/<concept id>.svg` or both, with `iconSet` in
   `brings`: `superglass extension contract icons` says the rules.
7. **Check the pack**: `superglass pack check my-pack`. It writes nothing. Mend what it says and check again
   until the last line is `Superglass takes this pack.` and no line says `Left out:` or `Fault:`. The exit
   code is then 0. With `--json`: `taken` is `true` and every `left` is empty.
8. **Write the page of the pack**, only after step 7 ends as said:
   `superglass pack check my-pack --page > my-pack/README.md`. The starter's `README.md` is such a page.
9. **Look at the pictures.** `Left out:` names one the app draws nothing of, `To look at:` one the check
   cannot judge. Look at each one if your tools show pictures, and ask the person to look once it is installed.

More that a shape's file may say: `builtin/README.md`, "A pack of shapes".

## Where you stop

Stop when the check takes the folder. Give the person the path of the folder and this one line to type, its
path begun with `./`, `/` or `~`: `superglass pack install ./my-pack`
That line is the person's to type. Never run it yourself.

The command shows them the pack and asks once before it writes. Afterwards the pack is listed under
Settings, Packs. They place a shape with "/" and its name, and a picture with Insert, My shapes.

Once installed, `superglass catalogue --pack <folder>` lists its shapes by id:
`addShape` with one as concept places it as its outline.

## A view, an icon set, a rule

<!-- kinds:start -->
- **View**: read `superglass extension contract view` first, then follow `extensions.md`.
- **Icon set**: read `superglass extension contract icons` first, then follow `extensions.md`.
- **Rule**: read `superglass extension contract rule` first, then follow `extensions.md`.
<!-- kinds:end -->

The person presses "Add to my app". An offer adds nothing by itself. Draw every picture of an icon set
yourself: copy no icon and no logo of a product.

## What cannot be added

- **Code that runs.** No plugin, script or program of a stranger runs inside Superglass.
- **A button, a command or a key of its own.** A view shows a diagram and its run. It changes neither.
- **A view or a rule inside a pack.** A pack brings shapes, pictures and an icon set.
- **A change to a shape that comes with Superglass.** A pack adds shapes. It replaces none.

Asked for one, say so and make the nearest thing that can.

## A program of your own

A UI or a tool of your own is a program outside the app. It drives Superglass as an agent does: by the
HTTP API, the command line and the MCP server (`reference.md` says each; `connect.md` is for a diagram that is open).
