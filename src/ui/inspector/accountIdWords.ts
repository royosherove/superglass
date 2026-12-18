/** The words of the row "Account id" of an account zone in the properties panel: each is said here once. */

/** What the row is called. */
export const ACCOUNT_ID_ROW = 'Account id'

/** The grey of the empty field of a zone that keeps no id. Typed into the field it is an id as any other: an emptied field alone takes an id off. */
export const NO_ACCOUNT_ID = 'None'

/** The grey of the empty field of AWS's account zones: the form of an id of AWS. It is a hint: any id is kept. */
export const AWS_ACCOUNT_ID_FORM = '12 digits'

/** Said under the row once the field holds as much as an account id can be: `most` characters. */
export const accountIdFull = (most: number): string => `That is as long as an account id can be: ${most} characters.`
