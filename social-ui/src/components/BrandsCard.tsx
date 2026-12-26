import { Button, Card, DataTable, StatePanel, StatusBadge, VisuallyHidden } from '@operai/ui'
import type { DataTableColumn } from '@operai/ui'
import type { ResourceState } from '../hooks/useLoadedResource'
import type { BrandView } from '../lib/types'
import { strings } from '../strings'
import { LoadFailure, Loading, PermissionDenied } from './LoadState'

const t = strings.brands

/**
 * BrandsCard — the brands of the Accounts page (design F2, S1; AC-1.1, AC-1.2, plan R-D20). A `DataTable` in the SERVER's order
 * (active first, then by name ignoring case; never re-sorted here). An `account:manage` holder gets **Rename** and **Archive** on
 * ACTIVE brands only: an archived row says "Archived" and has no action at all (nothing is left to rename or archive in v1), with a
 * visually hidden "No actions available" so its cell is not empty to a screen reader. Everyone else reads the table and has no
 * actions column. A brands load that failed shows its warning with Retry inside this card only: the account cards are unaffected.
 */
export default function BrandsCard({
  state,
  canManage,
  showNew,
  onNew,
  onRename,
  onArchive,
  onRetry,
}: {
  state: ResourceState<BrandView[]>
  canManage: boolean
  /** The card carries its own **New brand** (secondary); false when the page's primary action already is New brand. */
  showNew: boolean
  onNew: () => void
  onRename: (brand: BrandView) => void
  onArchive: (brand: BrandView) => void
  onRetry: () => void
}) {
  const columns: DataTableColumn<BrandView>[] = [
    { id: 'name', header: t.name, rowHeader: true, render: (brand) => brand.name },
    {
      id: 'status',
      header: t.status,
      render: (brand) =>
        brand.archived ? (
          <StatusBadge status="voided">{t.archived}</StatusBadge>
        ) : (
          <StatusBadge status="active">{t.active}</StatusBadge>
        ),
    },
  ]
  if (canManage) {
    columns.push({
      id: 'actions',
      // `relative`: the hidden text is absolutely positioned; its containing block must be inside the table's scroll region, or a
      // wide table lets `main` scroll sideways into blank space at 360 px (QE D6, as D2).
      header: (
        <span className="relative">
          <VisuallyHidden>{t.actions}</VisuallyHidden>
        </span>
      ),
      render: (brand) =>
        brand.archived ? (
          <span className="relative">
            <VisuallyHidden>{t.noActions}</VisuallyHidden>
          </span>
        ) : (
          <span className="flex flex-wrap gap-2">
            <Button
              size="sm"
              aria-label={t.renameAria(brand.name)}
              onClick={() => onRename(brand)}
              data-testid={`social-brand-rename-${brand.id}`}
            >
              {t.rename}
            </Button>
            <Button
              size="sm"
              aria-label={t.archiveAria(brand.name)}
              onClick={() => onArchive(brand)}
              data-testid={`social-brand-archive-${brand.id}`}
            >
              {t.archive}
            </Button>
          </span>
        ),
    })
  }

  let body
  if (state.status === 'loading') body = <Loading label={t.loading} rows={3} />
  else if (state.status === 'forbidden') body = <PermissionDenied />
  else if (state.status === 'error') body = <LoadFailure error={state.error} onRetry={onRetry} message={t.loadError} />
  else if (state.data.length === 0) body = <StatePanel title={t.none} testId="social-brands-empty" />
  else
    body = (
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={state.data}
        getRowKey={(brand) => brand.id}
        testId="social-brands-table"
        rowTestIdPrefix="social-brand-row"
      />
    )

  return (
    <Card
      title={t.title}
      data-testid="social-brands-card"
      action={
        canManage && showNew && state.status === 'loaded' ? (
          <Button size="sm" onClick={onNew} data-testid="social-brand-new">
            {t.new}
          </Button>
        ) : undefined
      }
    >
      {body}
    </Card>
  )
}
