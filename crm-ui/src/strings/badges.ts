/** Labels of every badge: statuses, stages, entities, activity types. */
import type { ActivityType, CompanyKind, CompanyStatus, DealCategory, DealStage, Entity, EstimateState } from '../lib/types'
import type { TaskState } from '../lib/statusMeanings'

const en = {
  companyStatus: { prospect: 'Prospect', customer: 'Customer', former: 'Former client' } as Record<CompanyStatus, string>,
  dealStage: {
    lead: 'Lead',
    qualified: 'Qualified',
    proposal: 'Offer in preparation',
    negotiation: 'Offer sent',
    won: 'Won',
    lost: 'Lost',
  } as Record<DealStage, string>,
  entity: { welld_ch: 'wellD CH', welld_it: 'wellD IT' } as Record<Entity, string>,
  activityType: { note: 'Note', call: 'Call', meeting: 'Meeting', email: 'Email', task: 'Task' } as Record<
    ActivityType,
    string
  >,
  taskState: { open: 'Open', in_progress: 'In progress', overdue: 'Overdue', blocked: 'Blocked', done: 'Done' } as Record<TaskState, string>,
  estimateState: { requested: 'Requested', ready: 'Ready' } as Record<EstimateState, string>,
  archived: 'Archived',
  tender: 'Tender',
  dealCategory: {
    consulting: 'Consulting',
    fixed_price: 'Fixed price',
    sla: 'SLA',
    training: 'Training',
    licence: 'Licences',
  } as Record<DealCategory, string>,
  companyKind: { client: 'Client', funding_body: 'Funding body' } as Record<CompanyKind, string>,
}

const it: typeof en = {
  companyStatus: { prospect: 'Potenziale', customer: 'Cliente', former: 'Ex cliente' },
  dealStage: {
    lead: 'Contatto',
    qualified: 'Qualificata',
    proposal: 'Offerta in preparazione',
    negotiation: 'Offerta inviata',
    won: 'Vinta',
    lost: 'Persa',
  },
  entity: { welld_ch: 'wellD CH', welld_it: 'wellD IT' },
  activityType: { note: 'Nota', call: 'Telefonata', meeting: 'Riunione', email: 'Email', task: 'Attività' },
  taskState: { open: 'Aperta', in_progress: 'In corso', overdue: 'Scaduta', blocked: 'Bloccata', done: 'Completata' },
  estimateState: { requested: 'Richiesta', ready: 'Pronta' },
  archived: 'Archiviato',
  tender: 'Bando',
  dealCategory: { consulting: 'Consulenza', fixed_price: 'Fixed price', sla: 'SLA', training: 'Formazione', licence: 'Licenze' },
  companyKind: { client: 'Cliente', funding_body: 'Ente finanziatore' },
}

export const badges = { en, it }
