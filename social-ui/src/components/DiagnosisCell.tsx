import { StatusBadge } from '@operai/ui'
import { notMeasuredSentence } from '../lib/rowFormat'
import type { Diagnosis } from '../lib/types'
import { strings } from '../strings'

const t = strings.diag

/**
 * DiagnosisCell — the "What is missing" cell of a media row (design S3; AC-7.6, AC-7.7, AC-5.4). It draws the server's
 * `diagnosis` and nothing else: the browser never decides which kind a media has, and no note ever replaces it (R-D19). Each kind
 * has a badge of its own; a media that is `not_measured` reads "Not measured" with the sentence of its reason, and a reason this build
 * does not know still reads "Not measured" (never "Awaiting the first measurement", R-D21), with a generic sentence.
 */
export default function DiagnosisCell({ diagnosis }: { diagnosis: Diagnosis }) {
  switch (diagnosis.kind) {
    case 'flagged': {
      const known = Object.hasOwn(t.label, diagnosis.rule)
      return (
        <div className="flex flex-col items-start gap-1" data-testid="social-diagnosis-flagged">
          <StatusBadge status="attention">
            {known ? t.label[diagnosis.rule as keyof typeof t.label] : t.flaggedUnknown}
          </StatusBadge>
          {known && <p className="text-xs text-soft">{t.advice[diagnosis.rule as keyof typeof t.advice]}</p>}
        </div>
      )
    }
    case 'in_line':
      return (
        <StatusBadge status="active" data-testid="social-diagnosis-in-line">
          {t.inLine}
        </StatusBadge>
      )
    case 'too_few_peers':
      return (
        <p className="text-xs text-soft" data-testid="social-diagnosis-too-few">
          {t.tooFew}
        </p>
      )
    case 'awaiting':
      return (
        <StatusBadge status="pending" data-testid="social-diagnosis-awaiting">
          {t.awaiting}
        </StatusBadge>
      )
    case 'not_measured':
      return (
        <div className="flex flex-col items-start gap-1" data-testid="social-diagnosis-not-measured">
          <StatusBadge status="voided">{strings.common.notMeasured}</StatusBadge>
          <p className="text-xs text-soft">{notMeasuredSentence(diagnosis.reason)}</p>
        </div>
      )
  }
}
