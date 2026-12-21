import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type { LossCauseCategory } from '../../../shared/enums.ts';
import type { CauseAssessmentDto } from '../../../shared/leakage-intelligence.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Input } from '../../components/ui/Input.tsx';
import type { Messages } from '../../i18n/index.ts';

interface EditableWeight {
  causeCategory: LossCauseCategory;
  estimatedCauseWeightPct: string;
  evidenceSummary: string;
}

export interface AssessmentEditorProps {
  assessments: readonly CauseAssessmentDto[];
  locked: boolean;
  canEdit: boolean;
  t: Messages;
  onSave: (
    items: { causeCategory: LossCauseCategory; estimatedCauseWeightPct: number; evidenceSummary: string }[],
  ) => Promise<void>;
}

export function AssessmentEditor({
  assessments,
  locked,
  canEdit,
  t,
  onSave,
}: AssessmentEditorProps) {
  const [rows, setRows] = useState<EditableWeight[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(
      assessments.map((a) => ({
        causeCategory: a.causeCategory,
        estimatedCauseWeightPct: String(a.estimatedCauseWeightPct),
        evidenceSummary: a.evidenceSummary,
      })),
    );
  }, [assessments]);

  const total = rows.reduce((sum, r) => sum + (Number.parseFloat(r.estimatedCauseWeightPct) || 0), 0);
  const sumValid = Math.abs(total - 100) <= 0.01;
  const editable = canEdit && !locked && rows.length > 0;
  const weightMethod = assessments[0]?.weightMethod ?? 'HEURISTIC_RULE_V1';

  const handleSave = async () => {
    setError(null);
    if (!sumValid) {
      setError(
        t.leakageIntelligence.messages.weightSumError.replace('{total}', total.toFixed(2)),
      );
      return;
    }
    setSaving(true);
    try {
      await onSave(
        rows.map((r) => ({
          causeCategory: r.causeCategory,
          estimatedCauseWeightPct: Number.parseFloat(r.estimatedCauseWeightPct) || 0,
          evidenceSummary: r.evidenceSummary.trim(),
        })),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.leakageIntelligence.messages.saveWeightsFailed,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-sm border border-border-default bg-surface-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-civic-navy">
          {t.leakageIntelligence.dossier.assessmentsTitle}
        </h4>
        <div className="flex items-center gap-2">
          <Badge tone="provenance">
            {t.leakageIntelligence.dossier.weightMethod}:{' '}
            {t.leakageIntelligence.weightMethods[weightMethod]}
          </Badge>
          {locked ? (
            <Badge tone="warning" icon={<Lock className="h-3 w-3" />}>
              {t.leakageIntelligence.dossier.assessmentsLocked}
            </Badge>
          ) : null}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-ink-muted">—</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const causeLabel = t.leakageIntelligence.causeCategories[row.causeCategory];
            return (
              <div
                key={row.causeCategory}
                className="grid grid-cols-1 gap-2 rounded-sm border border-border-subtle p-2.5 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-4">
                  <div className="text-xs font-medium text-ink-primary">{causeLabel}</div>
                </div>
                <div className="sm:col-span-2">
                  {editable ? (
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      aria-label={t.leakageIntelligence.fields.weightAriaLabel.replace(
                        '{cause}',
                        causeLabel,
                      )}
                      value={row.estimatedCauseWeightPct}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...next[idx], estimatedCauseWeightPct: e.target.value };
                        setRows(next);
                      }}
                    />
                  ) : (
                    <span className="text-xs font-semibold text-civic-navy">
                      {Number.parseFloat(row.estimatedCauseWeightPct).toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="sm:col-span-6">
                  {editable ? (
                    <Input
                      aria-label={t.leakageIntelligence.fields.evidenceAriaLabel.replace(
                        '{cause}',
                        causeLabel,
                      )}
                      value={row.evidenceSummary}
                      onChange={(e) => {
                        const next = [...rows];
                        next[idx] = { ...next[idx], evidenceSummary: e.target.value };
                        setRows(next);
                      }}
                    />
                  ) : (
                    <span className="text-xs text-ink-secondary">{row.evidenceSummary}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error ? (
        <p role="alert" className="text-xs text-status-danger-fg">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-between pt-1">
        <span className={`text-xs font-medium ${sumValid ? 'text-status-success-fg' : 'text-status-danger-fg'}`}>
          {t.leakageIntelligence.dossier.weightSum}: {total.toFixed(2)}%
        </span>
        {editable ? (
          <Button size="sm" variant="secondary" loading={saving} disabled={!sumValid} onClick={handleSave}>
            {t.leakageIntelligence.actions.saveAssessments}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
