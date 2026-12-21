import type { SupportedLocale } from '../../../shared/enums.ts';
import { Badge, type BadgeTone } from '../../components/ui/Badge.tsx';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent, DialogFooter } from '../../components/ui/Dialog.tsx';
import type { Messages } from '../../i18n/index.ts';
import type { SelectedGeoFeature } from './useGeographicIntelligence.ts';

export interface GeographicAssetDrawerProps {
  selected: SelectedGeoFeature | null;
  locale: SupportedLocale;
  t: Messages;
  onClose: () => void;
}

function DetailRow({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border-subtle py-2 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-[11px] font-medium text-ink-muted">{label}</dt>
      <dd className="text-xs font-medium text-ink-primary tabular-nums">
        {value === null || value === undefined || value === '' ? '—' : String(value)}
      </dd>
    </div>
  );
}

function severityTone(band: string | null): BadgeTone {
  if (band === 'CRITICAL') return 'danger';
  if (band === 'HIGH') return 'warning';
  if (band === 'MEDIUM') return 'info';
  return 'neutral';
}

export function GeographicAssetDrawer({
  selected,
  locale,
  t,
  onClose,
}: GeographicAssetDrawerProps) {
  const gt = t.geographicIntelligence;

  const getTitle = () => {
    if (!selected) return '';
    switch (selected.kind) {
      case 'district':
        return gt.drawer.titleDistrict;
      case 'zone':
        return gt.drawer.titleZone;
      case 'pipeline':
        return gt.drawer.titlePipeline;
      case 'asset':
        return gt.drawer.titleAsset;
      case 'meter':
        return gt.drawer.titleMeter;
      case 'hotspot':
        return gt.drawer.titleHotspot;
    }
  };

  return (
    <Dialog open={selected !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={getTitle()}
        description={gt.drawer.readOnlyNote}
        closeLabel={gt.actions.close}
        size="md"
      >
        {selected ? (
          <div className="space-y-4">
            {selected.kind === 'district' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  <Badge
                    tone={
                      selected.data.geometrySource === 'CENTER_POINT_FALLBACK'
                        ? 'warning'
                        : 'success'
                    }
                  >
                    {selected.data.geometrySource === 'CENTER_POINT_FALLBACK'
                      ? gt.drawer.centerPointTag
                      : selected.data.isSchematicBoundary
                        ? gt.drawer.schematicTag
                        : gt.drawer.surveyedTag}
                  </Badge>
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">
                  {locale === 'ta' ? selected.data.nameTa : selected.data.nameEn}
                </h3>
                <dl>
                  <DetailRow label={gt.drawer.code} value={selected.data.code} />
                  <DetailRow label={gt.drawer.utility} value={selected.data.primaryUtilityCode} />
                  <DetailRow label={gt.drawer.population} value={selected.data.populationEst} />
                  <DetailRow label={gt.kpis.zones} value={selected.data.zoneCount} />
                  <DetailRow
                    label={gt.drawer.coordinates}
                    value={`${selected.data.centerLat.toFixed(4)}, ${selected.data.centerLng.toFixed(4)}`}
                  />
                  <DetailRow
                    label={gt.drawer.postgisColumn}
                    value={
                      selected.data.hasPostgisGeom
                        ? gt.drawer.populated
                        : gt.drawer.notPopulated
                    }
                  />
                </dl>
              </>
            ) : null}

            {selected.kind === 'zone' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  <Badge tone={selected.data.isSchematicBoundary ? 'warning' : 'success'}>
                    {selected.data.isSchematicBoundary
                      ? gt.drawer.schematicTag
                      : gt.drawer.surveyedTag}
                  </Badge>
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">
                  {locale === 'ta' ? selected.data.nameTa : selected.data.nameEn}
                </h3>
                <dl>
                  <DetailRow label={gt.drawer.code} value={selected.data.code} />
                  <DetailRow
                    label={gt.drawer.district}
                    value={`${locale === 'ta' ? selected.data.districtNameTa : selected.data.districtNameEn} (${selected.data.districtCode})`}
                  />
                  <DetailRow label={gt.drawer.areaSqkm} value={selected.data.areaSqkm} />
                  <DetailRow label={gt.drawer.population} value={selected.data.estimatedPopulation} />
                  <DetailRow
                    label={gt.drawer.connections}
                    value={selected.data.estimatedConnections}
                  />
                  <DetailRow
                    label={gt.drawer.meteredConnections}
                    value={selected.data.meteredConnections}
                  />
                  <DetailRow
                    label={gt.drawer.targetSupply}
                    value={selected.data.targetSupplyMld}
                  />
                  <DetailRow
                    label={gt.drawer.coordinates}
                    value={`${selected.data.centerLat.toFixed(4)}, ${selected.data.centerLng.toFixed(4)}`}
                  />
                  <DetailRow
                    label={gt.drawer.postgisColumn}
                    value={
                      selected.data.hasPostgisGeom
                        ? gt.drawer.populated
                        : gt.drawer.notPopulated
                    }
                  />
                </dl>
              </>
            ) : null}

            {selected.kind === 'pipeline' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  {selected.data.isSchematicBoundary ? (
                    <Badge tone="warning">{gt.drawer.schematicTag}</Badge>
                  ) : null}
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">
                  {locale === 'ta' ? selected.data.nameTa : selected.data.nameEn}
                </h3>
                <dl>
                  <DetailRow label={gt.drawer.code} value={selected.data.segmentCode} />
                  <DetailRow label={gt.drawer.zone} value={selected.data.zoneCode} />
                  <DetailRow label={gt.drawer.material} value={selected.data.material} />
                  <DetailRow label={gt.drawer.diameter} value={selected.data.diameterMm} />
                  <DetailRow label={gt.drawer.length} value={selected.data.lengthM} />
                  <DetailRow label={gt.drawer.installedYear} value={selected.data.installedYear} />
                  <DetailRow
                    label={gt.drawer.pressure}
                    value={selected.data.nominalPressureBar}
                  />
                  <DetailRow
                    label={gt.drawer.conditionScore}
                    value={selected.data.conditionScore}
                  />
                  <DetailRow
                    label={gt.drawer.postgisColumn}
                    value={
                      selected.data.hasPostgisGeom
                        ? gt.drawer.populated
                        : gt.drawer.notPopulated
                    }
                  />
                </dl>
              </>
            ) : null}

            {selected.kind === 'asset' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  <Badge tone="info">{gt.assetTypes[selected.data.assetType]}</Badge>
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">
                  {locale === 'ta' ? selected.data.nameTa : selected.data.nameEn}
                </h3>
                <dl>
                  <DetailRow label={gt.drawer.code} value={selected.data.assetCode} />
                  <DetailRow label={gt.drawer.zone} value={selected.data.zoneCode} />
                  <DetailRow
                    label={gt.drawer.assetType}
                    value={gt.assetTypes[selected.data.assetType]}
                  />
                  <DetailRow label={gt.drawer.capacity} value={selected.data.capacityKl} />
                  <DetailRow
                    label={gt.drawer.commissionedYear}
                    value={selected.data.commissionedYear}
                  />
                  <DetailRow
                    label={gt.drawer.operationalStatus}
                    value={selected.data.operationalStatus}
                  />
                  <DetailRow
                    label={gt.drawer.coordinates}
                    value={`${selected.data.lat.toFixed(5)}, ${selected.data.lng.toFixed(5)}`}
                  />
                  <DetailRow
                    label={gt.drawer.postgisColumn}
                    value={
                      selected.data.hasPostgisGeom
                        ? gt.drawer.populated
                        : gt.drawer.notPopulated
                    }
                  />
                </dl>
              </>
            ) : null}

            {selected.kind === 'meter' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  <Badge
                    tone={
                      selected.data.status === 'ACTIVE'
                        ? 'success'
                        : selected.data.status === 'FAULTY'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {gt.meterStatuses[selected.data.status]}
                  </Badge>
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">{selected.data.meterCode}</h3>
                <dl>
                  <DetailRow label={gt.drawer.zone} value={selected.data.zoneCode} />
                  <DetailRow
                    label={gt.drawer.meterType}
                    value={gt.meterTypes[selected.data.meterType]}
                  />
                  <DetailRow
                    label={gt.drawer.meterStatus}
                    value={gt.meterStatuses[selected.data.status]}
                  />
                  <DetailRow
                    label={gt.drawer.uncertainty}
                    value={`${selected.data.uncertaintyPct.toFixed(1)}%`}
                  />
                  <DetailRow
                    label={gt.drawer.lastCalibrated}
                    value={selected.data.lastCalibratedAt?.slice(0, 10) ?? null}
                  />
                  <DetailRow
                    label={gt.drawer.coordinates}
                    value={`${selected.data.lat.toFixed(5)}, ${selected.data.lng.toFixed(5)}`}
                  />
                  <DetailRow
                    label={gt.drawer.postgisColumn}
                    value={
                      selected.data.hasPostgisGeom
                        ? gt.drawer.populated
                        : gt.drawer.notPopulated
                    }
                  />
                </dl>
              </>
            ) : null}

            {selected.kind === 'hotspot' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="provenance">{selected.data.dataOrigin}</Badge>
                  <Badge tone={selected.data.isConfirmedLeak ? 'danger' : 'warning'}>
                    {gt.anomalyStatuses[selected.data.status]}
                  </Badge>
                  <Badge tone={severityTone(selected.data.priorityBand ?? selected.data.severity)}>
                    {gt.severityBands[selected.data.priorityBand ?? selected.data.severity]}
                  </Badge>
                  <Badge
                    tone={
                      selected.data.locationPrecision === 'ZONE_CENTROID' ? 'warning' : 'info'
                    }
                  >
                    {gt.locationPrecisions[selected.data.locationPrecision]}
                  </Badge>
                </div>
                <h3 className="text-sm font-semibold text-civic-navy">
                  {gt.anomalyTypes[selected.data.anomalyType]} —{' '}
                  {locale === 'ta' ? selected.data.zoneNameTa : selected.data.zoneNameEn}
                </h3>
                <dl>
                  <DetailRow
                    label={gt.drawer.zone}
                    value={`${selected.data.zoneCode} (${selected.data.districtCode})`}
                  />
                  <DetailRow
                    label={gt.drawer.anchorPrecision}
                    value={gt.locationPrecisions[selected.data.locationPrecision]}
                  />
                  <DetailRow
                    label={gt.drawer.priorityScore}
                    value={
                      selected.data.priorityScore !== null
                        ? `${selected.data.priorityScore.toFixed(1)} (${gt.severityBands[selected.data.priorityBand ?? selected.data.severity]})`
                        : null
                    }
                  />
                  <DetailRow
                    label={gt.drawer.confidenceScore}
                    value={
                      selected.data.confidenceScore !== null
                        ? `${selected.data.confidenceScore.toFixed(1)} (${selected.data.confidenceBand ?? '—'})`
                        : null
                    }
                  />
                  <DetailRow
                    label={gt.drawer.estimatedExcess}
                    value={selected.data.estimatedExcessKl}
                  />
                  <DetailRow
                    label={gt.drawer.calculationBasis}
                    value={gt.calculationBases[selected.data.estimatedExcessCalculationBasis]}
                  />
                  <DetailRow
                    label={gt.drawer.topCause}
                    value={
                      selected.data.topCauseCategory
                        ? `${gt.causeCategories[selected.data.topCauseCategory]}${
                            selected.data.topCauseWeightPct !== null
                              ? ` (${selected.data.topCauseWeightPct.toFixed(0)}%)`
                              : ''
                          }`
                        : null
                    }
                  />
                  <DetailRow
                    label={gt.drawer.conflictStatus}
                    value={
                      selected.data.hasUnresolvedConflict
                        ? `${selected.data.unresolvedConflictCount} ${gt.drawer.conflictsOpen}`
                        : gt.drawer.noConflicts
                    }
                  />
                  <DetailRow
                    label={gt.drawer.linkedInspection}
                    value={
                      selected.data.activeInspectionCode
                        ? `${selected.data.activeInspectionCode} (${selected.data.activeInspectionStatus ?? '—'})`
                        : gt.drawer.none
                    }
                  />
                  <DetailRow
                    label={gt.drawer.detectedAt}
                    value={selected.data.detectedAt.slice(0, 19).replace('T', ' ')}
                  />
                  <DetailRow
                    label={gt.drawer.coordinates}
                    value={`${selected.data.anchorPoint[1].toFixed(5)}, ${selected.data.anchorPoint[0].toFixed(5)}`}
                  />
                </dl>
              </>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            {gt.actions.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
