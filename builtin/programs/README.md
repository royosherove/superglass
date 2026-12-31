# Files and programs

The programs of one computer as shapes, from a script to a process and a timer, with the files they read and write.

**When to use it.** When a drawing shows what runs on one machine and which files it reads and writes. For services across machines, see Architecture; for
devices, Network.

**How the shapes go together.** A Timer or a System service starts a Script. A Script runs CLI tools, each a Process while it runs. A Process reads a Config
file and Environment variables, works on Data files and writes a Log file. A person types in a Terminal session.

- Pack `programs`: 10 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Files and programs.
- In the advanced UI: the Library, under Files and programs.
- From a terminal: `superglass catalogue --pack programs` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept programs-script`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"programs-script"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "programs"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **Script** (`programs-script`): Commands that run one after another, from a file or as typed.
  - Outline: rounded box. Also found by: bash zsh.
- **System service** (`programs-system-service`): A program that the system starts and keeps running in the background.
  - Outline: hexagon. Also found by: daemon systemd.
- **Config file** (`programs-config-file`): Settings that a program reads when it starts.
  - Outline: sticky note. Takes no part when a diagram runs. Also found by: yaml toml.
- **Data file** (`programs-data-file`): A file of records that programs read and write.
  - Outline: sticky note. Takes no part when a diagram runs. Also found by: csv.
- **Log file** (`programs-log-file`): Lines that a program writes as things happen, to be read later.
  - Outline: sticky note. Takes no part when a diagram runs.
- **Terminal session** (`programs-terminal-session`): An open terminal where commands are typed and their output is read.
  - Outline: box. Also found by: tmux.
- **CLI tool** (`programs-cli-tool`): A program that is run by typing its name and options.
  - Outline: rounded box.
- **Process** (`programs-process`): One program while it is running.
  - Outline: box. Also found by: pid.
- **Timer** (`programs-timer`): Starts a program when a set time has passed, once or again and again.
  - Outline: ellipse.
- **Environment variable** (`programs-environment-variable`): A named value that a program reads from where it runs.
  - Outline: box. Takes no part when a diagram runs. Also found by: env.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
