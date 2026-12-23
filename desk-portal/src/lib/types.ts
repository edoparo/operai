/** What projects-api's portal routes answer (plan § API contracts). Grows with the pages that read more of it. */
export type PortalDesk = {
  id: string
  /** The project's name. */
  name: string
  /** False on a closed or cancelled project, without saying which (R-G2). */
  acceptsTickets: boolean
}

export type Me = { email: string; desks: PortalDesk[] }
