import { useCallback } from 'react'
import { Link, useParams } from '@tanstack/react-router'
import { Banner, Icon } from '@operai/ui'
import { LoadFailure, Loading } from '../components/LoadState'
import WizardTemplateEditor from '../components/templateEditor/WizardTemplateEditor'
import { getWizardTemplate } from '../lib/crmApi'
import { ENTITIES } from '../lib/types'
import type { Entity, OfferTemplateRow } from '../lib/types'
import { useResource } from '../hooks/useResource'
import { strings } from '../strings'

const BackLink = () => (
  <Link to="/settings" className="link" data-testid="crm-template-back">
    <Icon name="arrow-left" /> {strings.templates.editor.back}
  </Link>
)

/** A template of either format, as `GET /offer-templates/{id}` answers (`format` says which editor opens it). */
const getTemplateRow = (id: string, init?: { signal?: AbortSignal }): Promise<OfferTemplateRow> =>
  getWizardTemplate(id, init)

/**
 * `/settings/templates/$templateId` — loads the template, then edits it in the wizard editor. A classic template is no
 * longer edited (specs/20261115-crm-offer-wizard AC-9.2, amended 2026-12-18): the page says so and links back.
 */
export function TemplateEditPage() {
  const { templateId } = useParams({ strict: false }) as { templateId: string }
  const load = useCallback((signal: AbortSignal) => getTemplateRow(templateId, { signal }), [templateId])
  const resource = useResource(load)
  if (resource.status === 'loading')
    return (
      <div data-testid="crm-template-page">
        <Loading label={strings.templates.editor.loading} rows={5} />
      </div>
    )
  if (resource.status === 'error') return <LoadFailure error={resource.error} onRetry={resource.retry} />
  const row = resource.data!
  if (row.format === 'wizard')
    return (
      <WizardTemplateEditor
        key={row.id}
        entity={row.entity}
        template={row}
        onSaved={(next) => resource.replace(next)}
        onReload={resource.retry}
      />
    )
  // A classic template (specs/20261102-crm-offer-document) is no longer edited or used (specs/20261115-crm-offer-wizard AC-9.2,
  // amended 2026-12-18): an old link to one says so and leads back.
  return (
    <section className="flex flex-col gap-4" data-testid="crm-template-page">
      <BackLink />
      <Banner tone="info" data-testid="crm-template-classic-gone">
        {strings.templates.editor.classicGone}
      </Banner>
    </section>
  )
}

/** `/settings/templates/new/$entity` — a blank wizard template of the entity in the path (new templates are always wizard ones, DD-9). */
export function TemplateNewPage() {
  const { entity } = useParams({ strict: false }) as { entity: string }
  if (!(ENTITIES as readonly string[]).includes(entity))
    return <Banner tone="warning">{strings.templates.editor.unknownEntity}</Banner>
  return (
    <WizardTemplateEditor
      entity={entity as Entity}
      template={null}
      onSaved={() => undefined}
      onReload={() => undefined}
    />
  )
}
