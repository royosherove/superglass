# Superglass extra shapes

Packs of extra shapes for [Superglass](https://github.com/royosherove/superglass), the diagram editor that runs
on your own computer. Install a pack, or use this repository as a template to publish your own.

| Pack | Folder | What you draw with it |
| --- | --- | --- |
| [BPMN](bpmn/README.md) | `bpmn` | Business processes that you can run: events, tasks, gateways, pools and lanes |
| [Entity relationship](er/README.md) | `er` | Data models: entities, attributes, relationships and tables |
| [Kitchen line](kitchen/README.md) | `kitchen` | A restaurant kitchen that you can run: order tickets, stations, the pass and tables |
| [Starter](starter/README.md) | `starter` | A small pack to copy when you make your own |
| [UML](uml/README.md) | `uml` | Classes, use cases, components, states and sequences |

## Install a pack

Superglass makes the folder `superglass-diagrams/packs` in your home folder the first time it starts.
Copy a pack's folder into it:

```bash
git clone https://github.com/royosherove/superglass-extra-shapes.git
cp -r superglass-extra-shapes/er ~/superglass-diagrams/packs/
```

Reload Superglass in your browser. **Settings > Icon packs** lists the pack under "Your packs", below the
path of your `packs` folder. An older Superglass (0.2.0) notes there that it ignored `author`, `license` and
`samples`. That is fine: the pack works.

## Use a pack

In a diagram, press `/` and type a shape's name. Its row also says the pack's name. Each pack's README lists
its shapes. A pack's icons are in **Insert > My shapes**. You place shapes and icons in the app: the
command line and the MCP server do not place them.

## Make your own packs

Steps 5 and 6 use `superglass pack check`, which is in Superglass 0.3.0 and newer. To type `superglass` in any
folder, install it with `npm install -g @inceptionstack/superglass`, or run `npm link` in a copy
[installed from source](https://github.com/royosherove/superglass#install-from-source).
An agent can do every step from a terminal. "Check a pack" says how `--json` tells it that a pack is ready.

1. Above the list of files, click **Use this template**, then **Create a new repository**.
   From a terminal: `gh repo create my-shapes --template royosherove/superglass-extra-shapes --public --clone`.
   No GitHub account? **Code > Download ZIP** gives you the same files.
2. Copy the folder `starter` and name the copy for your pack, such as `my-pack`: lower-case letters, digits
   and hyphens, 30 at most. Saved diagrams keep the folder's name, so pick one you will not change. Then
   delete `starter` and the packs you do not want.
3. In `my-pack/superglass-pack.json`, change every text to yours and name your own shapes in `samples`.
4. In `my-pack/shapes/`, replace the starter's files with yours: a `.json` file for each shape, and a `.svg`
   file with the same name if the shape has its own picture. Put your icons in `my-pack/icons/` in place of
   `star.svg`, or delete `icons` and its entry in `brings`.
5. Check the pack: `superglass pack check my-pack`. Fix what it reports until the last line is
   `Superglass takes this pack.` and no line says `Left out:`.
6. Write the pack's README: `superglass pack check my-pack --page > my-pack/README.md`
7. Make the top `README.md` yours: change the title, the first two sentences, the table, the two commands
   under "Install a pack" and the "License" section. Replace "Make your own packs" and "Pack format" with a
   link to the README of `royosherove/superglass-extra-shapes`. In `LICENSE`, add a copyright line with your
   name above the first one.
8. Commit and push. People install your pack the way they install one from here.

## Pack format

A pack is a folder of data. Superglass runs nothing from it.

```
my-pack/                 the pack's id: lower-case letters, digits and hyphens (not first), 30 at most
  superglass-pack.json   what the pack is
  shapes/<id>.json       a shape; <id> is written like the pack's id, 80 at most
  shapes/<id>.svg        optional: that shape's own picture
  icons/<name>.svg       optional: an icon to place by itself; <name> is what people see, 80 at most
  README.md              optional: written by `pack check --page`
```

A saved diagram keeps a shape as `x-<folder>.<id>`, such as `x-my-pack.flag`. A pack holds up to 200 shapes
and 2,000 icons. A `.svg` file is 200,000 bytes at most, a shape's `.json` file 8,000. Each text is one line.
A text over its limit is cut, and the check says so only for `words`.

### superglass-pack.json

```json
{ "format": "superglass-pack", "version": 1, "name": "Starter",
  "about": "A small pack to copy: one shape with a picture, one plain shape and one icon.",
  "use": "When you start a pack of your own: copy this folder and change every file.",
  "together": "A flag marks a place. A step is one thing to do on the way there.",
  "release": "1.0.0", "author": "Superglass", "license": "MIT", "samples": ["flag", "step"],
  "brings": { "shapes": { "contract": 1 }, "icons": { "contract": 1 } } }
```

| Field | Required | Value |
| --- | --- | --- |
| `format`, `version` | yes | `"superglass-pack"` and `1` |
| `brings` | yes | `"shapes": { "contract": 1 }` for the folder `shapes`, `"icons": { "contract": 1 }` for the folder `icons`. A folder that is not named here is not read, and nothing says so |
| `name`, `about`, `use`, `together` | no | The pack's name (40 characters at most), what it is (120), when to use it (160), how its shapes go together (240) |
| `release`, `author`, `license` | no | Your version of the pack (20), who made it (60), its license, such as `MIT` (40) |
| `samples` | no | Up to 6 ids of the pack's shapes: the ones the check lists as `Samples` |

### A shape: shapes/flag.json

```json
{ "name": "Flag", "hint": "Marks a place to reach", "group": "Flow", "kind": "box",
  "style": { "fill": "#e4572e" }, "size": { "width": 80, "depth": 80, "height": 16 },
  "words": "starter marker pin goal", "run": { "role": "none" }, "order": 10 }
```

| Field | Required | Value |
| --- | --- | --- |
| `name` | yes | What the shape is called, 40 characters at most |
| `hint` | yes | What it is for, in one sentence, 120 at most |
| `group` | yes | One of the Library's groups, listed under this table. No fit? Use `Flow` |
| `kind` | yes | Its outline, drawn while the shape has no picture or its picture is not read: `roundedBox`, `box`, `diamond`, `ellipse`, `hexagon`, `parallelogram`, `cloud`, `cylinder`, `pipe`, `person`, `actor`, `note`, `text` or `zone` |
| `label` | no | The text on a new shape, when it is not `name`, 40 at most |
| `style` | no | `fill`: a colour as `#rgb` or `#rrggbb`. Also `opacity` (0 to 1), `strokeWidth` (0 to 100), `fontSize` (1 to 1000), `bold` (true or false) |
| `size` | no | `width` and `depth`: the shape's size on the page, from 1. `height`: how tall it stands in 3D, above 0. Each 100,000 at most |
| `words` | no | More words people may type to find it, 120 characters at most |
| `order` | no | A number from 0 to 100,000. The pack's README lists the smaller number first |
| `run` | no | What the shape does when a diagram runs (**AI factory** in the app). `{ "role": "none" }`: nothing. Write that for a shape that is only drawn |

Groups: `Agents`, `Agent processes`, `People`, `Channels`, `Triggers`, `Workflows`, `Harnesses`, `Models`,
`Decisions`, `Context`, `Extensions`, `Tools`, `Work and code`, `CI/CD`, `Tests`, `Environments`,
`Access and safety`, `Flow`, `Architecture`.

A field Superglass does not know is ignored. A wrong value leaves the shape out. The check reports both.
More that a file can say: [A pack of shapes](https://github.com/royosherove/superglass/blob/main/builtin/README.md#a-pack-of-shapes).

### A picture: shapes/flag.svg

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" data-height="16">
  <rect x="18" y="10" width="6" height="62" fill="#9aa3ad"/>
  <polygon points="24,12 66,26 24,40" fill="#e4572e" data-role="body"/>
</svg>
```

- The root has `xmlns` and `viewBox="0 0 W D"`, W and D from 8 to 2000. It may have `data-height` (how tall the
  shape stands in 3D, 1 to 400) and `data-label="face"` (the name goes on the shape, not under it).
- Inside, back to front, up to 60 of `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon` and `path`.
  No groups, text, images, gradients, styles or transforms.
- Each may have `fill` and `stroke` (a hex colour or `none`), `stroke-width`, `stroke-linecap`,
  `stroke-linejoin`, `fill-rule`, `opacity`, `data-role="body"` (the part that takes the shape's colour) and
  `data-raise` (0 to 5: how high the part stands in 3D).
- Write the picture's W, D, `data-height` and body colour as `size` and `style.fill` in the `.json` file too:
  Superglass draws the shape from them until it has read the picture.
- A file in another form, such as an export from a drawing tool, is redrawn to fit this one: its text and
  images are dropped, and line art is put on a plate that takes the shape's colour. A picture of lines alone
  with no `data-` attribute is also put on a plate. Icons follow the same rules. The check does not open
  `.svg` files: to see a picture, install the pack and place the shape.

### Check a pack

- `superglass pack check my-pack` ends with exit code 0 when Superglass takes the pack. 1: the pack has a
  fault, and a line `Fault:` says why. 2: the command was typed wrong. 3: the folder is not there.
- A line `Left out:` names a file or a field that was skipped: a pack is ready at exit code 0 with no such
  line. A long list ends with `and 3 more.`: fix and check again.
- `--json` prints the same as JSON: `taken`, `said` (notes about the folder) and `packs`, each with `id`,
  `name`, `shapes` and `icons` (how many), `samples`, `left`, `notes`, `faults` and `taken`. Ready is
  `taken: true` at the top with every `left` empty.
- `superglass pack check .` checks every pack of the repository, 20 at most. Every top folder whose name does
  not start with a dot is read as a pack: keep other folders out.

## License

[MIT](LICENSE). Every drawing here was made for this repository.
UML and BPMN are trademarks of the Object Management Group, which has no part in these packs.
