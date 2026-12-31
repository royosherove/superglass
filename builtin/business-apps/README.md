# Business apps

The apps where a company keeps its data: a general shape for each kind, and well-known products by name.

**When to use it.** When a drawing shows where the data of a company comes from: its customers, orders, books and people. For the tables they end in, see Data
platforms.

**How the shapes go together.** A general shape says what kind of app it is; a named one, such as Salesforce or Zendesk, says which product. A Data connector
copies their records into a Data warehouse; an Ingestion job is one you wrote. An AI agent reads them.

- Pack `business-apps`: 30 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Business apps.
- In the advanced UI: the Library, under Business apps.
- From a terminal: `superglass catalogue --pack business-apps` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept business-apps-crm`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"business-apps-crm"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "business-apps"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md), [Everyday things](../everyday/README.md),
  [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: rounded box.

- **CRM** (`business-apps-crm`): Keeps a company's customers and its sales, from the first talk to the signed deal.
  - Also found by: deals leads contacts opportunities prospects data database pipeline.
- **ERP system** (`business-apps-erp`): Runs a company's orders, buying, making and finance from one shared set of records.
  - Also found by: purchasing purchase procurement.
- **Help desk** (`business-apps-help-desk`): Keeps customers' questions as tickets until each one is answered.
  - Also found by: helpdesk freshdesk support ticketing service.
- **Accounting system** (`business-apps-accounting-app`): Keeps a company's books: invoices, bills and what is left over.
  - Also found by: bookkeeping ledger xero invoicing expenses.
- **HR system** (`business-apps-hr-system`): Keeps who works at a company: their job, pay, time off, first and last day.
  - Also found by: payroll hiring personnel recruiting human resources.
- **Marketing app** (`business-apps-marketing-app`): Sends mailings to lists of people and records who opened, clicked and signed up.
  - Also found by: newsletter mailchimp email.
- **Online shop** (`business-apps-web-shop`): A shop on the web: its products, baskets and orders.
  - Also found by: ecommerce webshop storefront webstore.
- **Web analytics** (`business-apps-web-analytics`): Counts the visits to a website: where people came from and what they did there.
  - Also found by: pageviews traffic visitors.
- **Spreadsheet** (`business-apps-spreadsheet`): Rows and columns that people fill in and share, often used as a small database.
  - Also found by: excel workbook.
- **Data connector** (`business-apps-data-connector`): A ready product that copies data out of apps on a schedule and loads it into a warehouse.
  - Also found by: fivetran airbyte.
- **Ads account** (`business-apps-ads-account`): Where a company buys its adverts and sees what each one cost and brought in.
  - Also found by: advertising facebook linkedin tiktok social media.
- **Salesforce** (`business-apps-salesforce`): A CRM: customers, sales and service cases of a company.
- **HubSpot** (`business-apps-hubspot`): A CRM with tools for marketing, sales and customer service.
  - Also found by: email.
- **Dynamics 365** (`business-apps-dynamics-365`): Microsoft's business apps: CRM and ERP, sold as separate apps.
- **Zoho CRM** (`business-apps-zoho-crm`): A CRM for sales teams, one of the many Zoho apps.
- **Pipedrive** (`business-apps-pipedrive`): A CRM for smaller companies, built round the stages of a deal.
- **Zendesk** (`business-apps-zendesk`): A help desk: customer questions as tickets, answered by people and agents.
  - Also found by: helpdesk support ticketing.
- **ServiceNow** (`business-apps-servicenow`): Runs requests, incidents and other work inside large companies.
  - Also found by: itsm desk.
- **SAP** (`business-apps-sap`): ERP for large companies: finance, buying and production.
  - Also found by: s4hana.
- **Stripe** (`business-apps-stripe`): Takes payments online and runs subscriptions, invoices and payouts.
  - Also found by: provider.
- **Shopify** (`business-apps-shopify`): Runs online shops: products, orders, payments and shipping.
- **Intercom** (`business-apps-intercom`): A help desk with live chat and an AI agent named Fin.
  - Also found by: helpdesk.
- **NetSuite** (`business-apps-netsuite`): A cloud ERP by Oracle: accounts, orders and customers in one system.
- **Workday** (`business-apps-workday`): HR, pay and finance for large companies.
- **QuickBooks** (`business-apps-quickbooks`): Accounting for small and medium companies, made by Intuit.
- **Google Analytics** (`business-apps-google-analytics`): Counts visits to websites and apps and shows what people do there.
  - Also found by: ga4 traffic visitors.
- **Marketo** (`business-apps-marketo`): Marketing automation by Adobe: mailings to people who may buy, and a score for each.
  - Also found by: email.
- **Google Sheets** (`business-apps-google-sheets`): A spreadsheet in the browser that several people edit at once.
- **Airtable** (`business-apps-airtable`): Shared tables that work as a small database, with apps built on top.
- **Google Ads** (`business-apps-google-ads`): Adverts on Google search and other sites, paid for by the click.
  - Also found by: adwords.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
