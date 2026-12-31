# Everyday things

Shops, goods, vehicles and money as shapes: a shop, a parcel, a van, a letter, a till and what stands beside them.

**When to use it.** To draw a business that people know from the street: who sells, what is sent, who brings it and how it is paid. For software, see
Architecture.

**How the shapes go together.** A Shop or a Market stall sells, a Workshop makes, a Warehouse keeps. A Van, a Truck or a Bicycle courier brings a Parcel or a
Letter to a Home. A Till or a Card terminal takes the money and gives a Receipt.

- Pack `everyday`: 16 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Everyday things.
- In the advanced UI: the Library, under Everyday things.
- From a terminal: `superglass catalogue --pack everyday` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept everyday-shop`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"everyday-shop"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "everyday"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- In every [icon set](../README.md#an-icon-set) these 16 are the pack's own pictures.
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: its own picture.

- **Shop** (`everyday-shop`): Where people come in to buy something.
  - Also found by: store shopfront boutique retail.
- **Market stall** (`everyday-market-stall`): A stand in the street or on a market that sells goods.
  - Also found by: kiosk booth stand vendor.
- **Workshop** (`everyday-workshop`): Where people make or mend things by hand.
  - Also found by: atelier studio repair craft.
- **Warehouse** (`everyday-warehouse`): Where goods stand until they are sent on.
  - Also found by: depot stockroom distribution fulfilment.
- **Parcel** (`everyday-parcel`): A box of goods on its way to someone.
  - Also found by: package box shipment delivery.
- **Letter** (`everyday-letter`): A sheet of paper in an envelope, sent by post.
  - Also found by: post envelope stamp postal.
- **Shopping basket** (`everyday-shopping-basket`): What a customer means to buy, before they pay.
  - Also found by: cart trolley bag.
- **Van** (`everyday-van`): Brings a delivery to people in a town.
  - Also found by: car vehicle transporter delivery.
- **Truck** (`everyday-truck`): Carries many goods over a long way.
  - Also found by: lorry freight haulage cargo.
- **Bicycle courier** (`everyday-bicycle-courier`): Rides a bike to bring small things fast.
  - Also found by: bike cyclist messenger rider delivery.
- **Card terminal** (`everyday-card-terminal`): Takes a payment by card.
  - Also found by: reader payment contactless pos.
- **Till** (`everyday-till`): Where a sale is rung up and the money is kept.
  - Also found by: register cashier checkout pos.
- **Coin** (`everyday-coin`): A piece of money.
  - Takes no part when a diagram runs. Also found by: cash penny.
- **Receipt** (`everyday-receipt`): Says what was bought and what was paid.
  - Takes no part when a diagram runs. Also found by: bill proof purchase.
- **Home** (`everyday-home`): Where a person lives and goods are brought.
  - Also found by: house household doorstep.
- **Door key** (`everyday-door-key`): Opens a door or a lock.
  - Takes no part when a diagram runs. Also found by: house lock unlock.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
