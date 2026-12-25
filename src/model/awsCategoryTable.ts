/*
 * This file imports nothing: the table of AWS's rows is read against it (./awsRowsRead.ts) before aws.ts and
 * awsResources.ts, which load each other, are made.
 */

/** AWS's categories in the order they are listed, Artificial Intelligence first, each with AWS's colour of it. */
export const AWS_CATEGORY_TABLE: ReadonlyArray<readonly [name: string, colour: string]> = [
  ['Artificial Intelligence', '#01a88d'],
  ['Analytics', '#8c4fff'],
  ['Application Integration', '#e7157b'],
  ['Blockchain', '#ed7100'],
  ['Business Applications', '#dd344c'],
  ['Cloud Financial Management', '#7aa116'],
  ['Compute', '#ed7100'],
  ['Containers', '#ed7100'],
  ['Customer Enablement', '#c925d1'],
  ['Databases', '#c925d1'],
  ['Developer Tools', '#c925d1'],
  ['End User Computing', '#01a88d'],
  ['Front-End Web & Mobile', '#dd344c'],
  ['Games', '#8c4fff'],
  ['Internet of Things', '#7aa116'],
  ['Management Tools', '#e7157b'],
  ['Media Services', '#ed7100'],
  ['Migration & Modernization', '#01a88d'],
  ['Networking & Content Delivery', '#8c4fff'],
  ['Quantum Technologies', '#ed7100'],
  ['Satellite', '#c925d1'],
  ['Security & Identity', '#dd344c'],
  ['Storage', '#7aa116'],
  ['General Icons', '#232f3e'],
]
