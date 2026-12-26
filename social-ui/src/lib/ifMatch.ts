/** The `If-Match` value of a record at `version`: a strong ETag, `"3"` (plan § API contracts; crm-ui's `ifMatch`). */
export const ifMatch = (version: number): string => `"${version}"`
