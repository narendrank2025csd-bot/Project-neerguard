import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  INCIDENT_LINK_TYPES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
  type IncidentLinkType,
  type InfrastructureAssetDto,
  type InfrastructureDataSource,
  type InfrastructureHealthStatus,
  type InfrastructureMaintenanceStatus,
  type InfrastructureOperationalStatus,
  type LinkIncidentAssetInput,
  type RecordInfrastructureInspectionInput,
  type RecordInfrastructureMaintenanceInput,
  type UpdateInfrastructureAssetInput,
  type UpdateInfrastructureStatusInput,
} from '../../../shared/infrastructure-intelligence.ts';
import {
  METRIC_UNIT_RULES,
  WATER_MEASUREMENT_TYPES,
  type RecordWaterMeasurementInput,
  type ToggleResourceActiveInput,
  type WaterMeasurementType,
  type WaterResourceObservationDto,
} from '../../../shared/water-resources.ts';
import { OBSERVATION_METHODS, type ObservationMethod } from '../../../shared/enums.ts';
import { Badge } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent } from '../../components/ui/Dialog.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { ApiClientError } from '../../lib/api-client.ts';
import {
  conditionBadgeTone,
  dataSourceBadgeTone,
  formatInfraDate,
  formatInfraDateTime,
  maintenanceBadgeTone,
  operationalBadgeTone,
  publicationBadgeTone,
  verificationBadgeTone,
} from './constants.ts';

type DrawerTab = 'overview' | 'measurements' | 'status' | 'inspections' | 'maintenance' | 'links';

export interface InfrastructureAssetDrawerProps {
  asset: InfrastructureAssetDto | null;
  open: boolean;
  canWrite: boolean;
  canInspect: boolean;
  canLink: boolean;
  locale: SupportedLocale;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onUpdated: (updated: InfrastructureAssetDto) => void;
  onUpdateAsset: (
    assetRef: string,
    input: UpdateInfrastructureAssetInput,
  ) => Promise<InfrastructureAssetDto>;
  onUpdateStatus: (
    assetRef: string,
    input: UpdateInfrastructureStatusInput,
  ) => Promise<InfrastructureAssetDto>;
  onRecordInspection: (
    assetRef: string,
    input: RecordInfrastructureInspectionInput,
  ) => Promise<InfrastructureAssetDto>;
  onRecordMaintenance: (
    assetRef: string,
    input: RecordInfrastructureMaintenanceInput,
  ) => Promise<InfrastructureAssetDto>;
  onLinkIncident: (
    assetRef: string,
    input: LinkIncidentAssetInput,
  ) => Promise<InfrastructureAssetDto>;
  onUnlinkIncident: (assetRef: string, linkId: string) => Promise<InfrastructureAssetDto>;
  onSetActive?: (
    assetRef: string,
    input: ToggleResourceActiveInput,
  ) => Promise<InfrastructureAssetDto>;
  onRecordWaterObservation?: (
    assetRef: string,
    input: RecordWaterMeasurementInput,
  ) => Promise<{ asset: InfrastructureAssetDto; observation: WaterResourceObservationDto }>;
}

export function InfrastructureAssetDrawer({
  asset,
  open,
  canWrite,
  canInspect,
  canLink,
  locale,
  t,
  onOpenChange,
  onUpdated,
  onUpdateAsset,
  onUpdateStatus,
  onRecordInspection,
  onRecordMaintenance,
  onLinkIncident,
  onUnlinkIncident,
  onSetActive,
  onRecordWaterObservation,
}: InfrastructureAssetDrawerProps) {
  const it = t.infrastructureIntelligence;
  const [tab, setTab] = useState<DrawerTab>('overview');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Edit metadata state
  const [adminJurisdiction, setAdminJurisdiction] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');

  // Status update state
  const [operationalStatus, setOperationalStatus] =
    useState<InfrastructureOperationalStatus>('OPERATIONAL');
  const [conditionStatus, setConditionStatus] = useState<InfrastructureHealthStatus>('GOOD');
  const [maintenanceStatus, setMaintenanceStatus] =
    useState<InfrastructureMaintenanceStatus>('UP_TO_DATE');
  const [statusReason, setStatusReason] = useState('');

  // Inspection form
  const [inspectionDate, setInspectionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [conditionObserved, setConditionObserved] = useState<InfrastructureHealthStatus>('GOOD');
  const [findings, setFindings] = useState('');
  const [recommendedAction, setRecommendedAction] = useState('');
  const [inspSource, setInspSource] = useState<InfrastructureDataSource>('MANUAL_ENTRY');

  // Maintenance form
  const [maintType, setMaintType] = useState<
    'PREVENTIVE' | 'CORRECTIVE' | 'EMERGENCY' | 'CALIBRATION' | 'REHABILITATION'
  >('PREVENTIVE');
  const [maintStatus, setMaintStatus] = useState<InfrastructureMaintenanceStatus>('SCHEDULED');
  const [maintDesc, setMaintDesc] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');

  // Incident link form
  const [incidentType, setIncidentType] = useState<IncidentLinkType>('COMPLAINT');
  const [incidentRef, setIncidentRef] = useState('');
  const [linkNote, setLinkNote] = useState('');

  // Phase 5 active toggle & measurement form
  const [activeReason, setActiveReason] = useState('');
  const [measurementType, setMeasurementType] = useState<WaterMeasurementType>('WATER_LEVEL');
  const [measurementValue, setMeasurementValue] = useState('');
  const [measurementUnit, setMeasurementUnit] = useState<string>(
    METRIC_UNIT_RULES.WATER_LEVEL.defaultUnit,
  );
  const [observedAt, setObservedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [obsOrigin, setObsOrigin] = useState<InfrastructureDataSource>('MANUAL_ENTRY');
  const [obsMethod, setObsMethod] = useState<ObservationMethod>('MANUAL_ENTRY');
  const [obsProvider, setObsProvider] = useState('');
  const [obsSourceRef, setObsSourceRef] = useState('');
  const [supersedesId, setSupersedesId] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  useEffect(() => {
    if (!asset) return;
    setAdminJurisdiction(asset.adminJurisdiction);
    setLat(asset.lat != null ? String(asset.lat) : '');
    setLng(asset.lng != null ? String(asset.lng) : '');
    setOperationalStatus(asset.operationalStatus);
    setConditionStatus(asset.conditionStatus);
    setMaintenanceStatus(asset.maintenanceStatus);
    setConditionObserved(asset.conditionStatus);
    setFeedback(null);
  }, [asset?.assetRef, asset?.rowVersion]);

  if (!asset) return null;

  const runAction = async (fn: () => Promise<InfrastructureAssetDto>, successText: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await fn();
      onUpdated(updated);
      setFeedback({ kind: 'ok', text: successText });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'VERSION_CONFLICT') {
        setFeedback({
          kind: 'err',
          text: 'This asset was updated concurrently. Refresh and retry your change.',
        });
      } else {
        setFeedback({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Unable to save update.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMetadata = async (e: FormEvent) => {
    e.preventDefault();
    const hasLat = lat.trim().length > 0;
    const hasLng = lng.trim().length > 0;
    if (hasLat !== hasLng) {
      setFeedback({ kind: 'err', text: 'Latitude and longitude must both be provided or blank.' });
      return;
    }
    await runAction(
      () =>
        onUpdateAsset(asset.assetRef, {
          adminJurisdiction: adminJurisdiction.trim(),
          lat: hasLat ? Number(lat) : null,
          lng: hasLng ? Number(lng) : null,
          expectedVersion: asset.rowVersion,
        }),
      'Asset metadata updated.',
    );
  };

  const handleUpdateStatus = async (e: FormEvent) => {
    e.preventDefault();
    await runAction(
      () =>
        onUpdateStatus(asset.assetRef, {
          operationalStatus,
          conditionStatus,
          maintenanceStatus,
          reason: statusReason.trim(),
          expectedVersion: asset.rowVersion,
        }),
      'Asset status updated and recorded in audit history.',
    );
    setStatusReason('');
  };

  const handleRecordInspection = async (e: FormEvent) => {
    e.preventDefault();
    await runAction(
      () =>
        onRecordInspection(asset.assetRef, {
          inspectionDate,
          conditionObserved,
          findings: findings.trim(),
          recommendedAction: recommendedAction.trim(),
          dataSource: inspSource,
        }),
      'Inspection recorded.',
    );
    setFindings('');
    setRecommendedAction('');
  };

  const handleRecordMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    await runAction(
      () =>
        onRecordMaintenance(asset.assetRef, {
          maintenanceType: maintType,
          description: maintDesc.trim(),
          maintenanceStatus: maintStatus,
          scheduledDate,
          remarks: remarks.trim() || null,
        }),
      'Maintenance record logged.',
    );
    setMaintDesc('');
    setRemarks('');
  };

  const handleLinkIncident = async (e: FormEvent) => {
    e.preventDefault();
    await runAction(
      () =>
        onLinkIncident(asset.assetRef, {
          incidentType,
          incidentRef: incidentRef.trim(),
          note: linkNote.trim() || null,
        }),
      'Incident linked to asset.',
    );
    setIncidentRef('');
    setLinkNote('');
  };

  const handleToggleActive = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSetActive) return;
    const nextActive = !(asset.isActive ?? true);
    await runAction(
      () =>
        onSetActive(asset.assetRef, {
          isActive: nextActive,
          reason: activeReason.trim(),
          expectedVersion: asset.rowVersion,
        }),
      nextActive ? 'Resource activated.' : 'Resource deactivated.',
    );
    setActiveReason('');
  };

  const handleRecordMeasurement = async (e: FormEvent) => {
    e.preventDefault();
    if (!onRecordWaterObservation) return;
    const numVal = Number(measurementValue);
    if (!Number.isFinite(numVal)) {
      setFeedback({ kind: 'err', text: 'Enter a valid numeric measurement value.' });
      return;
    }
    await runAction(async () => {
      const result = await onRecordWaterObservation(asset.assetRef, {
        measurementType,
        value: numVal,
        unit: measurementUnit,
        observedAt: new Date(observedAt).toISOString(),
        dataOrigin: obsOrigin,
        collectionMethod: obsMethod,
        sourceProvider: obsProvider.trim() || null,
        sourceReference: obsSourceRef.trim() || null,
        supersedesObservationId: supersedesId || null,
        correctionReason: supersedesId ? correctionReason.trim() || null : null,
      });
      return result.asset;
    }, 'Measurement submitted to verification queue (Stage A).');
    setMeasurementValue('');
    setSupersedesId('');
    setCorrectionReason('');
  };

  const allowedUnits = METRIC_UNIT_RULES[measurementType].allowedUnits;
  const waterObsCount = (asset.waterObservations ?? []).length;

  const tabs: Array<{ id: DrawerTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'measurements', label: `${it.waterWorkflow.measurementsTab} (${waterObsCount})` },
    { id: 'status', label: `Status (${asset.statusHistory.length})` },
    { id: 'inspections', label: `Inspections (${asset.inspections.length})` },
    { id: 'maintenance', label: `Maintenance (${asset.maintenanceRecords.length})` },
    { id: 'links', label: `Incidents (${asset.incidentLinks.length})` },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`${asset.assetRef} — ${locale === 'ta' ? asset.nameTa : asset.nameEn}`}
        description={`${it.categories[asset.category]} · ${locale === 'ta' ? asset.districtNameTa : asset.districtNameEn} · v${asset.rowVersion}`}
        closeLabel={it.actions.close}
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={conditionBadgeTone(asset.conditionStatus)}>
              {it.conditions[asset.conditionStatus]}
            </Badge>
            <Badge tone={operationalBadgeTone(asset.operationalStatus)}>
              {it.operational[asset.operationalStatus]}
            </Badge>
            <Badge tone={maintenanceBadgeTone(asset.maintenanceStatus)}>
              {it.maintenance[asset.maintenanceStatus]}
            </Badge>
            <Badge tone={dataSourceBadgeTone(asset.dataSource)}>
              {it.dataSources[asset.dataSource]}
            </Badge>
            <Badge tone={asset.coordinateStatus === 'MAPPED' ? 'info' : 'warning'}>
              {asset.coordinateStatus}
            </Badge>
            <Badge tone={verificationBadgeTone(asset.verificationStatus ?? 'UNVERIFIED')}>
              {it.verificationStatuses[asset.verificationStatus ?? 'UNVERIFIED']}
            </Badge>
            <Badge tone={publicationBadgeTone(asset.publicationStatus ?? 'DRAFT')}>
              {it.publicationStatuses[asset.publicationStatus ?? 'DRAFT']}
            </Badge>
            {(asset.isActive ?? true) === false ? (
              <Badge tone="danger">{it.waterWorkflow.inactiveBadge}</Badge>
            ) : null}
          </div>

          <div className="flex overflow-x-auto border-b border-border-subtle">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setFeedback(null);
                }}
                className={`whitespace-nowrap border-b-2 px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                  tab === item.id
                    ? 'border-water-teal text-civic-navy'
                    : 'border-transparent text-ink-muted hover:text-ink-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {feedback ? (
            <div
              role="alert"
              className={`rounded-sm border px-3 py-2 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-status-success-border bg-status-success-bg text-status-success-fg'
                  : 'border-status-danger-border bg-status-danger-bg text-status-danger-fg'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          {tab === 'overview' ? (
            <div className="space-y-4 text-xs">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <dt className="text-ink-muted">Jurisdiction</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">{asset.adminJurisdiction}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Capacity</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary tabular-nums">
                    {asset.capacityValue != null && asset.capacityUnit
                      ? `${asset.capacityValue} ${asset.capacityUnit}`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Coordinates</dt>
                  <dd className="mt-0.5 font-mono text-ink-primary">
                    {asset.lat != null && asset.lng != null
                      ? `${asset.lat.toFixed(4)}, ${asset.lng.toFixed(4)}`
                      : 'UNMAPPED'}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Installed</dt>
                  <dd className="mt-0.5 text-ink-primary tabular-nums">
                    {formatInfraDate(asset.installationDate, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Last Inspection</dt>
                  <dd className="mt-0.5 text-ink-primary tabular-nums">
                    {formatInfraDate(asset.lastInspectionAt, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Updated</dt>
                  <dd className="mt-0.5 text-ink-primary tabular-nums">
                    {formatInfraDateTime(asset.updatedAt, locale)}
                  </dd>
                </div>
              </dl>

              {canWrite ? (
                <form
                  onSubmit={(e) => void handleSaveMetadata(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <h4 className="font-semibold text-civic-navy">Edit Jurisdiction & Coordinates</h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      label="Administrative Jurisdiction"
                      value={adminJurisdiction}
                      onChange={(e) => setAdminJurisdiction(e.target.value)}
                      required
                    />
                    <Input
                      type="number"
                      step="0.0001"
                      label="Latitude"
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      placeholder="blank = unmapped"
                    />
                    <Input
                      type="number"
                      step="0.0001"
                      label="Longitude"
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      placeholder="blank = unmapped"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.save}
                  </Button>
                </form>
              ) : null}

              {asset.completeness ? (
                <div className="rounded-sm border border-border-subtle bg-surface-subtle p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-civic-navy">
                      {it.waterWorkflow.completenessLabel}: {asset.completeness.scorePct}%
                    </span>
                    <Badge tone={asset.completeness.isComplete ? 'success' : 'warning'}>
                      {asset.completeness.isComplete ? 'Complete' : it.waterWorkflow.incompleteBadge}
                    </Badge>
                  </div>
                  {asset.completeness.missingFields.length > 0 ? (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Missing: {asset.completeness.missingFields.join(', ')}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {canWrite && onSetActive ? (
                <form
                  onSubmit={(e) => void handleToggleActive(e)}
                  className="flex flex-col gap-2 rounded-sm border border-border-subtle p-3 sm:flex-row sm:items-end"
                >
                  <div className="flex-1">
                    <Input
                      label={`${(asset.isActive ?? true) ? it.actions.deactivate : it.actions.activate} Resource (Reason)`}
                      value={activeReason}
                      onChange={(e) => setActiveReason(e.target.value)}
                      placeholder={it.waterWorkflow.reasonPlaceholder}
                      required
                    />
                  </div>
                  <Button type="submit" variant="outline" size="sm" loading={busy}>
                    {(asset.isActive ?? true) ? it.actions.deactivate : it.actions.activate}
                  </Button>
                </form>
              ) : null}
            </div>
          ) : null}

          {tab === 'measurements' ? (
            <div className="space-y-4 text-xs">
              {canInspect && onRecordWaterObservation ? (
                <form
                  onSubmit={(e) => void handleRecordMeasurement(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <h4 className="font-semibold text-civic-navy">
                    Submit Measurement (Stage A — Append-Only)
                  </h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Select
                      label="Measurement Type"
                      value={measurementType}
                      onValueChange={(v) => {
                        const next = v as WaterMeasurementType;
                        setMeasurementType(next);
                        setMeasurementUnit(METRIC_UNIT_RULES[next].defaultUnit);
                      }}
                      options={WATER_MEASUREMENT_TYPES.map((m) => ({
                        value: m,
                        label: locale === 'ta' ? METRIC_UNIT_RULES[m].labelTa : METRIC_UNIT_RULES[m].labelEn,
                      }))}
                    />
                    <Input
                      type="number"
                      step="0.001"
                      label="Value"
                      value={measurementValue}
                      onChange={(e) => setMeasurementValue(e.target.value)}
                      required
                    />
                    <Select
                      label="Unit (Compatible Only)"
                      value={measurementUnit}
                      onValueChange={setMeasurementUnit}
                      options={allowedUnits.map((u) => ({ value: u, label: u }))}
                    />
                    <Input
                      type="datetime-local"
                      label="Observation Date & Time"
                      value={observedAt}
                      onChange={(e) => setObservedAt(e.target.value)}
                      required
                    />
                    <Select
                      label="Data Origin"
                      value={obsOrigin}
                      onValueChange={(v) => setObsOrigin(v as InfrastructureDataSource)}
                      options={INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                        value: s,
                        label: it.dataSources[s],
                      }))}
                    />
                    <Select
                      label="Collection Method"
                      value={obsMethod}
                      onValueChange={(v) => setObsMethod(v as ObservationMethod)}
                      options={OBSERVATION_METHODS.map((m) => ({ value: m, label: m }))}
                    />
                    <Input
                      label="Source Provider (optional)"
                      value={obsProvider}
                      onChange={(e) => setObsProvider(e.target.value)}
                      placeholder="e.g., TN WRD"
                    />
                    <Input
                      label="Source Reference (optional)"
                      value={obsSourceRef}
                      onChange={(e) => setObsSourceRef(e.target.value)}
                      placeholder="e.g., Gauge log #42"
                    />
                    <Select
                      label="Correction Of (optional)"
                      value={supersedesId}
                      onValueChange={setSupersedesId}
                      options={[
                        { value: '', label: 'New Observation' },
                        ...(asset.waterObservations ?? []).map((o) => ({
                          value: o.id,
                          label: `${o.measurementType}: ${o.value} ${o.unit} (${o.observedAt.slice(0, 10)})`,
                        })),
                      ]}
                    />
                  </div>
                  {supersedesId ? (
                    <Input
                      label="Correction Reason (required)"
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                      placeholder="Explain why the earlier observation is being superseded..."
                      required
                    />
                  ) : null}
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.recordMeasurement}
                  </Button>
                </form>
              ) : null}

              {(asset.waterObservations ?? []).length === 0 ? (
                <p className="text-ink-muted">No append-only water measurements recorded yet.</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {(asset.waterObservations ?? []).map((o) => (
                    <li key={o.id} className="space-y-1 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-civic-navy tabular-nums">
                          {o.measurementType}: {o.value} {o.unit}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone={dataSourceBadgeTone(o.dataOrigin)}>
                            {it.dataSources[o.dataOrigin]}
                          </Badge>
                          <Badge tone={verificationBadgeTone(o.verificationStatus)}>
                            {it.verificationStatuses[o.verificationStatus]}
                          </Badge>
                          <Badge tone={publicationBadgeTone(o.publicationStatus)}>
                            {it.publicationStatuses[o.publicationStatus]}
                          </Badge>
                        </div>
                      </div>
                      <div className="text-[11px] text-ink-muted tabular-nums">
                        Observed: {formatInfraDateTime(o.observedAt, locale)} · Method: {o.collectionMethod}
                        {o.sourceProvider ? ` · ${o.sourceProvider}` : ''}
                        {o.sourceReference ? ` (${o.sourceReference})` : ''}
                      </div>
                      {o.supersedesObservationId ? (
                        <div className="text-[11px] text-ink-secondary">
                          Correction: {o.correctionReason ?? 'Supersedes prior observation'}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          {tab === 'status' ? (
            <div className="space-y-4 text-xs">
              {canWrite ? (
                <form
                  onSubmit={(e) => void handleUpdateStatus(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Select
                      label="Operational Status"
                      value={operationalStatus}
                      onValueChange={(v) =>
                        setOperationalStatus(v as InfrastructureOperationalStatus)
                      }
                      options={INFRASTRUCTURE_OPERATIONAL_STATUSES.map((s) => ({
                        value: s,
                        label: it.operational[s],
                      }))}
                    />
                    <Select
                      label="Health Condition"
                      value={conditionStatus}
                      onValueChange={(v) => setConditionStatus(v as InfrastructureHealthStatus)}
                      options={INFRASTRUCTURE_HEALTH_STATUSES.map((s) => ({
                        value: s,
                        label: it.conditions[s],
                      }))}
                    />
                    <Select
                      label="Maintenance Status"
                      value={maintenanceStatus}
                      onValueChange={(v) =>
                        setMaintenanceStatus(v as InfrastructureMaintenanceStatus)
                      }
                      options={INFRASTRUCTURE_MAINTENANCE_STATUSES.map((s) => ({
                        value: s,
                        label: it.maintenance[s],
                      }))}
                    />
                  </div>
                  <Input
                    label="Change Reason (Audit Logged)"
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Explain the operational or condition change..."
                    required
                  />
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.updateStatus}
                  </Button>
                </form>
              ) : null}

              <div className="space-y-2">
                <h4 className="font-semibold text-civic-navy">Immutable Status History</h4>
                {asset.statusHistory.length === 0 ? (
                  <p className="text-ink-muted">No status transitions recorded.</p>
                ) : (
                  <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                    {asset.statusHistory.map((h) => (
                      <li key={h.id} className="space-y-0.5 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-civic-navy">
                            {h.previousConditionStatus ?? '—'} → {h.newConditionStatus} ({h.newOperationalStatus})
                          </span>
                          <span className="text-[11px] text-ink-muted tabular-nums">
                            {h.actorRole} · {formatInfraDateTime(h.changedAt, locale)}
                          </span>
                        </div>
                        <p className="text-ink-secondary">{h.reason}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          ) : null}

          {tab === 'inspections' ? (
            <div className="space-y-4 text-xs">
              {canInspect ? (
                <form
                  onSubmit={(e) => void handleRecordInspection(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      type="date"
                      label="Inspection Date"
                      value={inspectionDate}
                      onChange={(e) => setInspectionDate(e.target.value)}
                      required
                    />
                    <Select
                      label="Condition Observed"
                      value={conditionObserved}
                      onValueChange={(v) => setConditionObserved(v as InfrastructureHealthStatus)}
                      options={INFRASTRUCTURE_HEALTH_STATUSES.map((s) => ({
                        value: s,
                        label: it.conditions[s],
                      }))}
                    />
                    <Select
                      label="Data Source"
                      value={inspSource}
                      onValueChange={(v) => setInspSource(v as InfrastructureDataSource)}
                      options={INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                        value: s,
                        label: it.dataSources[s],
                      }))}
                    />
                  </div>
                  <Input
                    label="Findings"
                    value={findings}
                    onChange={(e) => setFindings(e.target.value)}
                    placeholder="Record observed condition, leaks, or defects (min 10 chars)..."
                    required
                  />
                  <Input
                    label="Recommended Action"
                    value={recommendedAction}
                    onChange={(e) => setRecommendedAction(e.target.value)}
                    placeholder="Specify follow-up maintenance or monitoring..."
                    required
                  />
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.recordInspection}
                  </Button>
                </form>
              ) : null}

              {asset.inspections.length === 0 ? (
                <p className="text-ink-muted">No inspections recorded yet.</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {asset.inspections.map((insp) => (
                    <li key={insp.id} className="space-y-1 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-civic-navy tabular-nums">
                          {insp.inspectionDate} · {it.conditions[insp.conditionObserved]}
                        </span>
                        <Badge tone={dataSourceBadgeTone(insp.dataSource)}>
                          {it.dataSources[insp.dataSource]}
                        </Badge>
                      </div>
                      <p className="text-ink-primary">{insp.findings}</p>
                      <p className="text-ink-secondary">{insp.recommendedAction}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          {tab === 'maintenance' ? (
            <div className="space-y-4 text-xs">
              {canInspect ? (
                <form
                  onSubmit={(e) => void handleRecordMaintenance(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Select
                      label="Type"
                      value={maintType}
                      onValueChange={(v) =>
                        setMaintType(
                          v as
                            | 'PREVENTIVE'
                            | 'CORRECTIVE'
                            | 'EMERGENCY'
                            | 'CALIBRATION'
                            | 'REHABILITATION',
                        )
                      }
                      options={[
                        { value: 'PREVENTIVE', label: 'Preventive' },
                        { value: 'CORRECTIVE', label: 'Corrective' },
                        { value: 'EMERGENCY', label: 'Emergency' },
                        { value: 'CALIBRATION', label: 'Calibration' },
                        { value: 'REHABILITATION', label: 'Rehabilitation' },
                      ]}
                    />
                    <Select
                      label="Status"
                      value={maintStatus}
                      onValueChange={(v) => setMaintStatus(v as InfrastructureMaintenanceStatus)}
                      options={INFRASTRUCTURE_MAINTENANCE_STATUSES.map((s) => ({
                        value: s,
                        label: it.maintenance[s],
                      }))}
                    />
                    <Input
                      type="date"
                      label="Scheduled Date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="Description"
                    value={maintDesc}
                    onChange={(e) => setMaintDesc(e.target.value)}
                    placeholder="Describe maintenance scope..."
                    required
                  />
                  <Input
                    label="Remarks (optional)"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.recordMaintenance}
                  </Button>
                </form>
              ) : null}

              {asset.maintenanceRecords.length === 0 ? (
                <p className="text-ink-muted">No maintenance records logged yet.</p>
              ) : (
                <ol className="divide-y divide-border-subtle border-y border-border-subtle">
                  {asset.maintenanceRecords.map((m) => (
                    <li key={m.id} className="space-y-1 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-civic-navy">
                          {m.maintenanceType} · {m.scheduledDate}
                        </span>
                        <Badge tone={maintenanceBadgeTone(m.maintenanceStatus)}>
                          {it.maintenance[m.maintenanceStatus]}
                        </Badge>
                      </div>
                      <p className="text-ink-primary">{m.description}</p>
                      {m.remarks ? <p className="text-ink-muted">{m.remarks}</p> : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : null}

          {tab === 'links' ? (
            <div className="space-y-4 text-xs">
              {canLink ? (
                <form
                  onSubmit={(e) => void handleLinkIncident(e)}
                  className="space-y-3 rounded-sm border border-border-subtle bg-surface-subtle p-3"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Select
                      label="Incident Type"
                      value={incidentType}
                      onValueChange={(v) => setIncidentType(v as IncidentLinkType)}
                      options={INCIDENT_LINK_TYPES.map((type) => ({
                        value: type,
                        label: type === 'COMPLAINT' ? 'Citizen Complaint' : 'Leakage Anomaly',
                      }))}
                    />
                    <Input
                      label="Reference ID"
                      value={incidentRef}
                      onChange={(e) => setIncidentRef(e.target.value)}
                      placeholder={incidentType === 'COMPLAINT' ? 'NG-TN-2026-1001' : 'ANM-CHE-Z05-001'}
                      required
                    />
                    <Input
                      label="Note (optional)"
                      value={linkNote}
                      onChange={(e) => setLinkNote(e.target.value)}
                      placeholder="Short linkage rationale"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" loading={busy}>
                    {it.actions.linkIncident}
                  </Button>
                </form>
              ) : null}

              {asset.incidentLinks.length === 0 ? (
                <p className="text-ink-muted">No linked complaints or leakage anomalies.</p>
              ) : (
                <ul className="divide-y divide-border-subtle border-y border-border-subtle">
                  {asset.incidentLinks.map((lnk) => (
                    <li key={lnk.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge tone={lnk.incidentType === 'COMPLAINT' ? 'info' : 'warning'}>
                            {lnk.incidentType}
                          </Badge>
                          <span className="font-mono font-semibold text-civic-navy">
                            {lnk.incidentRef}
                          </span>
                        </div>
                        {lnk.note ? <p className="text-ink-secondary">{lnk.note}</p> : null}
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          {lnk.linkedByRole} · {formatInfraDateTime(lnk.linkedAt, locale)}
                        </p>
                      </div>
                      {canLink ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => onUnlinkIncident(asset.assetRef, lnk.id),
                              'Incident link removed.',
                            )
                          }
                          aria-label={it.actions.unlink}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
