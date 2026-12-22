import { useCallback, useId, useMemo, useState } from 'react'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Banner, Button, Field, PageHeader, StatePanel } from '@operai/ui'
import CompanyPicker from '../components/CompanyPicker'
import type { CompanyChoice } from '../components/CompanyPicker'
import DealFormDialog from '../components/DealFormDialog'
import { LoadFailure, Loading, Saved, StaleWriteBanner } from '../components/LoadState'
import MoveStageDialog from '../components/MoveStageDialog'
import PipelineBoard from '../components/PipelineBoard'
import ReassignDealsDialog from '../components/ReassignDealsDialog'
import { isStaleWrite } from '../lib/api'
import { getPipeline, listDealOwners, listDeals, moveDealStage } from '../lib/crmApi'
import { codeOf, errorMessage } from '../lib/errors'
import { personName } from '../lib/people'
import { DEAL_CATEGORIES, ENTITIES, type DealCategory, type DealKind, type DealStage, type DealSummary, type Entity } from '../lib/types'
import { useCrmCapabilities } from '../hooks/scopeContext'
import { useCurrentUserId } from '../hooks/useCurrentUserId'
import { useResource } from '../hooks/useResource'
import { pipelineSearch } from '../router'
import type { PipelineSearch } from '../router'
import { strings } from '../strings'

/** The board asks for every deal it shows in one page (plan.md: pageSize ≤ 200 for the board, D-16). */
const BOARD_PAGE_SIZE = 200

/**
 * PipelinePage — the pipeline (AC-3.3, AC-3.4, D-25): the figures per stage
 * from `GET /pipeline` (never re-summed here) and the deals they count, open
 * ones and this year's won and lost, on a drag-and-drop board. Dropping a
 * deal moves it with the deal's version as If-Match; dropping on Lost first
 * asks for the optional reason. The deal shows in its new column at once and
 * the board reloads with the server's figures; a stale move shows the reload
 * banner. The entity, company and owner filters narrow both the figures and the board, server-side.
 * The owner filter offers "Mine" and everyone who owns a deal (`GET /deals/owners`); if that list
 * fails to load, it offers "Mine" only. It starts on "Mine" for a person who manages deals.
 * The type filter (2026-11-24) shows tenders only, or every deal but tenders, in the figures and the board alike.
 * The category filter (2026-12-22) shows one category's deals (consulting, fixed price, SLA, training, licences), figures and board alike.
 * Every filter lives in the address (`?entity=&company=&owner=&kind=&category=&year=`, 2026-12-15), so the browser's back
 * from a deal shows the board filtered as it was; a filter change replaces the address instead of adding one.
 */
export default function PipelinePage() {
  const t = strings.deals.pipeline
  const titleId = useId()
  const navigate = useNavigate()
  const currentUserId = useCurrentUserId()
  const { canManageDeals, canManageDealsOf } = useCrmCapabilities()
  // The filters live in the address (`PipelineSearch`): back from a deal, a reload or a shared link shows the same board.
  // Checked again here: a non-strict read also carries the root route's raw search, values the route's check dropped included.
  const search = pipelineSearch(useSearch({ strict: false }) as Record<string, unknown>)
  const filter = (patch: Partial<Record<keyof PipelineSearch, string | number | undefined>>) =>
    void navigate({
      to: '/pipeline',
      search: Object.fromEntries(
        Object.entries({ ...search, ...patch }).filter(([, value]) => value !== undefined && value !== ''),
      ) as PipelineSearch,
      // A filter change replaces the address: back leaves the board, it does not undo filters one by one.
      replace: true,
    })
  const entity: Entity | '' = search.entity ?? ''
  /** One company's deals only; null = every company. */
  const company: CompanyChoice | null = useMemo(
    () => (search.company ? { id: search.company, name: search.companyName ?? search.company } : null),
    [search.company, search.companyName],
  )
  const companyId = company?.id
  /**
   * One owner's deals only; '' = everyone's (`owner=all`); null = not chosen yet. Not chosen, a person who manages deals sees their
   * own (owner request 2026-11-23); someone who cannot own one (crm-technical) sees everyone's rather than an empty board.
   */
  const ownerChoice: string | null = search.owner === undefined ? null : search.owner === 'all' ? '' : search.owner
  const ownerId = ownerChoice ?? (canManageDeals && currentUserId ? currentUserId : '')
  /** Tenders only, or every other deal; '' = both. */
  const kind: DealKind | '' = search.kind ?? ''
  /** One category's deals; '' = every category. */
  const category: DealCategory | '' = search.category ?? ''
  /** The calendar year whose won and lost deals show (AC-3.6); null = this year, the server's. */
  const year: number | null = search.year ?? null
  const [creating, setCreating] = useState(false)
  /** The bulk reassignment of the filtered owner's deals (2026-12-22). */
  const [reassigning, setReassigning] = useState(false)
  /** A move in flight: the deal is drawn in its target column until the board reloads. */
  const [moving, setMoving] = useState<{ id: string; stage: DealStage } | null>(null)
  /** A drop on Lost waiting for the reason dialog. */
  const [losing, setLosing] = useState<DealSummary | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  /** A move the estimate gate refused: the deal and the server's explanation (specs/20261101-crm-sales-flow AC-3.4). */
  const [gate, setGate] = useState<{ deal: DealSummary; detail: string } | null>(null)
  const [stale, setStale] = useState(false)

  const load = useCallback(
    (signal: AbortSignal) =>
      Promise.all([
        getPipeline(entity, { signal }, year ?? undefined, companyId, ownerId || undefined, kind || undefined, category || undefined),
        listDeals(
          {
            board: true,
            entity,
            ...(year !== null ? { year } : {}),
            ...(companyId ? { companyId } : {}),
            ...(ownerId ? { ownerId } : {}),
            ...(kind ? { kind } : {}),
            ...(category ? { category } : {}),
            pageSize: BOARD_PAGE_SIZE,
          },
          { signal },
        ),
      ]),
    [entity, year, companyId, ownerId, kind, category],
  )
  const board = useResource(load, {
    cacheKey: `pipeline:${JSON.stringify([entity, year, companyId ?? null, ownerId, kind, category])}`,
  })
  const loadOwners = useCallback((signal: AbortSignal) => listDealOwners({ signal }), [])
  const owners = useResource(loadOwners, { cacheKey: 'deal-owners' })
  const otherOwners = (owners.data?.items ?? []).filter((person) => person.id !== currentUserId)
  /** Another owner the board is filtered by, as the filter names them (their deals can be reassigned); null = everyone or Mine. */
  const filteredOwner: { id: string; label: string } | null =
    ownerId === '' || ownerId === currentUserId
      ? null
      : {
          id: ownerId,
          label: personName(otherOwners.find((person) => person.id === ownerId) ?? { id: ownerId, name: null, status: 'unknown' }),
        }
  const shownYear = board.data?.[0].year ?? year ?? new Date().getFullYear()
  const years = board.data?.[0].years ?? [shownYear]

  const moved = (stage: DealStage) => {
    setMoving(null)
    setNotice(strings.deals.detail.moved(strings.badges.dealStage[stage]))
    board.retry()
  }

  const move = (deal: DealSummary, stage: DealStage) => {
    setNotice(null)
    setFailure(null)
    setGate(null)
    setStale(false)
    if (stage === 'lost') {
      setLosing(deal)
      return
    }
    setMoving({ id: deal.id, stage })
    moveDealStage(deal.id, deal.version, stage).then(
      () => moved(stage),
      (error: unknown) => {
        setMoving(null)
        if (isStaleWrite(error)) setStale(true)
        else if (codeOf(error) === 'estimate_not_ready') setGate({ deal, detail: errorMessage(error) })
        else setFailure(errorMessage(error))
      },
    )
  }

  let content
  if (board.status === 'loading') content = <Loading label={t.loading} rows={4} />
  else if (board.status === 'error') content = <LoadFailure error={board.error} onRetry={board.retry} />
  else {
    const [pipeline, deals] = board.data!
    const shown = moving
      ? deals.items.map((deal) => (deal.id === moving.id ? { ...deal, stage: moving.stage } : deal))
      : deals.items
    content = (
      <div className="flex flex-col gap-4">
        {deals.total > deals.items.length && (
          <Banner tone="info">{t.truncated(deals.items.length, deals.total)}</Banner>
        )}
        {stale && (
          <StaleWriteBanner
            onReload={() => {
              setStale(false)
              board.retry()
            }}
          />
        )}
        {gate && (
          <Banner
            tone="danger"
            title={strings.estimate.gate.title(gate.deal.title)}
            onDismiss={() => setGate(null)}
            dismissLabel={strings.common.dismiss}
            data-testid="crm-pipeline-gate"
          >
            {gate.detail}{' '}
            <Link to="/deals/$id" params={{ id: gate.deal.id }} className="link" data-testid="crm-pipeline-gate-link">
              {strings.estimate.gate.openDeal}
            </Link>
          </Banner>
        )}
        {failure && (
          <Banner tone="danger" data-testid="crm-pipeline-move-failed">
            {failure}
          </Banner>
        )}
        {notice && <Saved message={notice} onDismiss={() => setNotice(null)} />}
        {deals.total === 0 ? (
          <StatePanel title={t.emptyTitle}>{t.emptyBody}</StatePanel>
        ) : (
          <PipelineBoard
            pipeline={pipeline}
            deals={shown}
            currentUserId={currentUserId}
            canMove={(deal) => moving === null && canManageDealsOf(deal.entity)}
            onMove={move}
          />
        )}
      </div>
    )
  }

  return (
    <section aria-labelledby={titleId} data-testid="crm-pipeline-page">
      <PageHeader
        title={t.heading}
        titleId={titleId}
        description={t.description}
        actions={
          canManageDeals && (
            <>
              {filteredOwner && (
                <Button onClick={() => setReassigning(true)} aria-haspopup="dialog" data-testid="crm-pipeline-reassign">
                  {t.reassign.open}
                </Button>
              )}
              <Button
                variant="primary"
                onClick={() => setCreating(true)}
                aria-haspopup="dialog"
                data-testid="crm-pipeline-new"
              >
                {t.newDeal}
              </Button>
            </>
          )
        }
      />
      <div className="flex flex-col gap-4">
        <div className="grid max-w-6xl grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <Field label={t.entityFilter} testId="crm-pipeline-entity">
            {(control) => (
              <select {...control} value={entity} onChange={(event) => filter({ entity: event.target.value })}>
                <option value="">{t.allEntities}</option>
                {ENTITIES.map((option) => (
                  <option key={option} value={option}>
                    {strings.badges.entity[option]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <CompanyPicker
            label={t.companyFilter}
            hint={t.companyHint}
            value={company}
            onChange={(choice) => filter({ company: choice?.id, companyName: choice?.name })}
            testId="crm-pipeline-company"
          />
          <Field label={t.ownerFilter} testId="crm-pipeline-owner">
            {(control) => (
              <select {...control} value={ownerId} onChange={(event) => filter({ owner: event.target.value === '' ? 'all' : event.target.value })}>
                <option value="">{t.allOwners}</option>
                {currentUserId && <option value={currentUserId}>{t.mine}</option>}
                {otherOwners.map((person) => (
                  <option key={person.id} value={person.id}>
                    {personName(person)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t.kindFilter} testId="crm-pipeline-kind">
            {(control) => (
              <select {...control} value={kind} onChange={(event) => filter({ kind: event.target.value })}>
                <option value="">{t.allKinds}</option>
                <option value="tender">{t.tenders}</option>
                <option value="standard">{t.otherDeals}</option>
              </select>
            )}
          </Field>
          <Field label={t.categoryFilter} testId="crm-pipeline-category">
            {(control) => (
              <select {...control} value={category} onChange={(event) => filter({ category: event.target.value })}>
                <option value="">{t.allCategories}</option>
                {DEAL_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {strings.badges.dealCategory[value]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t.yearFilter} hint={t.yearHint} testId="crm-pipeline-year">
            {(control) => (
              <select
                {...control}
                value={shownYear}
                onChange={(event) => filter({ year: Number(event.target.value) })}
              >
                {(years.includes(shownYear) ? years : [shownYear, ...years]).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {content}
      </div>
      {losing && (
        <MoveStageDialog
          deal={losing}
          initialStage="lost"
          probabilities={board.data?.[0].probabilities ?? null}
          onCancel={() => setLosing(null)}
          onStale={() => {
            setLosing(null)
            setStale(true)
          }}
          onMoved={() => {
            setLosing(null)
            moved('lost')
          }}
        />
      )}
      {reassigning && filteredOwner && (
        <ReassignDealsDialog
          from={filteredOwner}
          onCancel={() => setReassigning(false)}
          onDone={(result, to) => {
            setReassigning(false)
            setFailure(null)
            setNotice(
              t.reassign.done(result.reassigned, to.label) + (result.outOfScope > 0 ? t.reassign.outOfScope(result.outOfScope) : ''),
            )
            owners.retry()
            // The board follows the deals: it now shows the new owner's.
            filter({ owner: to.id })
          }}
        />
      )}
      {creating && (
        <DealFormDialog
          onCancel={() => setCreating(false)}
          // A create has no precondition, so it cannot be stale.
          onStale={() => setCreating(false)}
          onSaved={(deal) => {
            setCreating(false)
            void navigate({ to: '/deals/$id', params: { id: deal.id } })
          }}
        />
      )}
    </section>
  )
}
