import { useEffect, useState, type FormEvent } from 'react';
import type { UserRole } from '../../../shared/enums.ts';
import type {
  IncidentLinkType,
  InfrastructureAssetDto,
} from '../../../shared/infrastructure-intelligence.ts';
import { hasPermission, PERMISSIONS } from '../../../shared/permissions.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { apiRequest } from '../../lib/api-client.ts';
import { useOptionalAuth } from '../auth/auth-context.tsx';

export interface IncidentAssetLinkPanelProps {
  incidentType: IncidentLinkType;
  incidentRef: string;
  actorRole: UserRole | null;
  t: Messages;
}

/**
 * Reusable cross-module panel allowing authorized officers to associate a citizen complaint
 * or leakage anomaly with a registered water infrastructure asset.
 */
export function IncidentAssetLinkPanel({
  incidentType,
  incidentRef,
  actorRole,
  t,
}: IncidentAssetLinkPanelProps) {
  const auth = useOptionalAuth();
  const firebaseUser = auth?.firebaseUser ?? null;
  const [assets, setAssets] = useState<readonly InfrastructureAssetDto[]>([]);
  const [selectedAssetRef, setSelectedAssetRef] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const canRead = hasPermission(actorRole, PERMISSIONS.GIS_READ);
  const canLink =
    canRead &&
    (hasPermission(actorRole, PERMISSIONS.WATER_BALANCE_WRITE) ||
      hasPermission(actorRole, PERMISSIONS.INSPECTIONS_ASSIGN) ||
      hasPermission(actorRole, PERMISSIONS.INSPECTIONS_CLOSE) ||
      hasPermission(actorRole, PERMISSIONS.LEAKAGE_TRIAGE));

  useEffect(() => {
    let active = true;
    async function load() {
      if (!canRead || !firebaseUser) return;
      try {
        const idToken = await firebaseUser.getIdToken();
        const list = await apiRequest<InfrastructureAssetDto[]>('/api/v1/infrastructure/assets', {
          method: 'GET',
          idToken,
        });
        if (!active) return;
        setAssets(list.data);
        setSelectedAssetRef((prev) => prev || list.data[0]?.assetRef || '');
      } catch {
        // Non-blocking in cross-module drawers/panels
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [canRead, firebaseUser, incidentRef]);

  if (!canRead || assets.length === 0) return null;

  const ct = t.infrastructureIntelligence.complaintLink;
  const linkedAssets = assets.filter((a) =>
    a.incidentLinks.some((l) => l.incidentType === incidentType && l.incidentRef === incidentRef),
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedAssetRef) return;
    setBusy(true);
    setFeedback(null);
    try {
      const idToken = await firebaseUser.getIdToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(selectedAssetRef)}/links`,
        {
          method: 'POST',
          idToken,
          body: {
            incidentType,
            incidentRef,
            note: note.trim() || null,
          },
        },
      );
      setAssets((prev) =>
        prev.map((a) => (a.assetRef === updated.data.assetRef ? updated.data : a)),
      );
      setNote('');
      setFeedback({ kind: 'ok', text: ct.linkedOk });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to link asset.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-border-subtle pt-4 text-xs">
      <h3 className="text-sm font-semibold text-civic-navy">{ct.sectionTitle}</h3>

      {linkedAssets.length > 0 ? (
        <ul className="space-y-1.5">
          {linkedAssets.map((a) => (
            <li
              key={a.assetRef}
              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border-subtle bg-surface-subtle px-3 py-1.5"
            >
              <span className="font-mono font-semibold text-civic-navy">{a.assetRef}</span>
              <span className="text-ink-secondary">{a.nameEn}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted">{ct.emptyHint}</p>
      )}

      {canLink ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
          {feedback ? (
            <div
              role="alert"
              className={`rounded-sm border px-3 py-1.5 ${
                feedback.kind === 'ok'
                  ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
                  : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
            <Select
              label={ct.assetLabel}
              value={selectedAssetRef}
              onValueChange={setSelectedAssetRef}
              options={assets.map((a) => ({
                value: a.assetRef,
                label: `${a.assetRef} — ${a.nameEn}`,
              }))}
            />
            <Input
              label="Note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={ct.notePlaceholder}
            />
            <Button type="submit" variant="outline" size="sm" loading={busy}>
              {ct.linkButton}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
