import { useState, type FormEvent } from 'react';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  CAPACITY_UNITS,
  defaultCapacityUnitForCategory,
  INFRASTRUCTURE_CATEGORIES,
  INFRASTRUCTURE_DATA_SOURCES,
  INFRASTRUCTURE_HEALTH_STATUSES,
  INFRASTRUCTURE_MAINTENANCE_STATUSES,
  INFRASTRUCTURE_OPERATIONAL_STATUSES,
  type CapacityUnit,
  type CreateInfrastructureAssetInput,
  type InfrastructureCategory,
  type InfrastructureDataSource,
  type InfrastructureHealthStatus,
  type InfrastructureMaintenanceStatus,
  type InfrastructureOperationalStatus,
  type InfrastructureTechnicalSpecs,
} from '../../../shared/infrastructure-intelligence.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent, DialogFooter } from '../../components/ui/Dialog.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { TN_DISTRICT_OPTIONS } from './constants.ts';

export interface AssetRegistrationModalProps {
  open: boolean;
  locale: SupportedLocale;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: CreateInfrastructureAssetInput) => Promise<void>;
}

export function AssetRegistrationModal({
  open,
  locale,
  t,
  onOpenChange,
  onCreate,
}: AssetRegistrationModalProps) {
  const it = t.infrastructureIntelligence;
  const [assetRef, setAssetRef] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [category, setCategory] = useState<InfrastructureCategory>('RESERVOIR');
  const [districtCode, setDistrictCode] = useState('TN-CHE');
  const [adminJurisdiction, setAdminJurisdiction] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [capacityValue, setCapacityValue] = useState('');
  const [capacityUnit, setCapacityUnit] = useState<CapacityUnit | ''>('MCM');
  const [operationalStatus, setOperationalStatus] =
    useState<InfrastructureOperationalStatus>('OPERATIONAL');
  const [conditionStatus, setConditionStatus] = useState<InfrastructureHealthStatus>('GOOD');
  const [maintenanceStatus, setMaintenanceStatus] =
    useState<InfrastructureMaintenanceStatus>('UP_TO_DATE');
  const [dataSource, setDataSource] = useState<InfrastructureDataSource>('MANUAL_ENTRY');
  const [sourceProvider, setSourceProvider] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [installationDate, setInstallationDate] = useState('');

  // Category-specific optional specs
  const [treatmentProcess, setTreatmentProcess] = useState('');
  const [pumpCountTotal, setPumpCountTotal] = useState('');
  const [pumpCountAvailable, setPumpCountAvailable] = useState('');
  const [material, setMaterial] = useState('');
  const [diameterMm, setDiameterMm] = useState('');
  const [lengthM, setLengthM] = useState('');
  const [sensorType, setSensorType] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCategoryChange = (next: InfrastructureCategory) => {
    setCategory(next);
    setCapacityUnit(defaultCapacityUnitForCategory(next) ?? '');
  };

  const resetForm = () => {
    setAssetRef('');
    setNameEn('');
    setNameTa('');
    setAdminJurisdiction('');
    setLat('');
    setLng('');
    setCapacityValue('');
    setInstallationDate('');
    setTreatmentProcess('');
    setPumpCountTotal('');
    setPumpCountAvailable('');
    setMaterial('');
    setDiameterMm('');
    setLengthM('');
    setSensorType('');
    setSourceProvider('');
    setSourceReference('');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const hasLat = lat.trim().length > 0;
    const hasLng = lng.trim().length > 0;
    if (hasLat !== hasLng) {
      setError('Provide both latitude and longitude, or leave both blank for UNMAPPED status.');
      return;
    }

    const specs: InfrastructureTechnicalSpecs = {};
    if (category === 'TREATMENT_PLANT' && treatmentProcess.trim()) {
      specs.treatmentProcess = treatmentProcess.trim();
    }
    if (category === 'PUMPING_STATION') {
      if (pumpCountTotal.trim()) specs.pumpCountTotal = Number(pumpCountTotal);
      if (pumpCountAvailable.trim()) specs.pumpCountAvailable = Number(pumpCountAvailable);
    }
    if (category === 'PIPELINE') {
      if (material.trim()) specs.material = material.trim();
      if (diameterMm.trim()) specs.diameterMm = Number(diameterMm);
      if (lengthM.trim()) specs.lengthM = Number(lengthM);
    }
    if (category === 'MONITORING_STATION' && sensorType.trim()) {
      specs.sensorType = sensorType.trim();
    }

    setBusy(true);
    try {
      await onCreate({
        assetRef: assetRef.trim().toUpperCase(),
        nameEn: nameEn.trim(),
        nameTa: nameTa.trim(),
        category,
        districtCode,
        adminJurisdiction: adminJurisdiction.trim(),
        lat: hasLat ? Number(lat) : null,
        lng: hasLng ? Number(lng) : null,
        capacityValue: capacityValue.trim() ? Number(capacityValue) : null,
        capacityUnit: capacityValue.trim() && capacityUnit ? capacityUnit : null,
        operationalStatus,
        conditionStatus,
        maintenanceStatus,
        dataSource,
        sourceProvider: sourceProvider.trim() || null,
        sourceReference: sourceReference.trim() || null,
        installationDate: installationDate.trim() || null,
        technicalSpecs: Object.keys(specs).length > 0 ? specs : undefined,
      });
      resetForm();
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register asset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={it.actions.register}
        description="Register a Tamil Nadu water infrastructure asset with explicit source provenance and optional coordinates."
        closeLabel={it.actions.close}
        size="lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-fg"
            >
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Asset Reference"
              value={assetRef}
              onChange={(e) => setAssetRef(e.target.value)}
              placeholder="e.g., TN-CHE-OHT-09"
              required
            />
            <Select
              label="Asset Category"
              value={category}
              onValueChange={(v) => handleCategoryChange(v as InfrastructureCategory)}
              options={INFRASTRUCTURE_CATEGORIES.map((c) => ({
                value: c,
                label: it.categories[c],
              }))}
            />
            <Input
              label="Name (English)"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g., Anna Nagar Overhead Tank"
              required
            />
            <Input
              label="Name (Tamil)"
              value={nameTa}
              onChange={(e) => setNameTa(e.target.value)}
              placeholder="e.g., அண்ணா நகர் மேல்நிலைத் தொட்டி"
              required
            />
            <Select
              label="District"
              value={districtCode}
              onValueChange={setDistrictCode}
              options={TN_DISTRICT_OPTIONS.map((d) => ({
                value: d.code,
                label: `${d.code} — ${locale === 'ta' ? d.nameTa : d.nameEn}`,
              }))}
            />
            <Input
              label="Administrative Jurisdiction"
              value={adminJurisdiction}
              onChange={(e) => setAdminJurisdiction(e.target.value)}
              placeholder="e.g., CMWSSB Zone 8"
              required
            />
            <Input
              type="number"
              step="0.0001"
              label="Latitude (optional)"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              placeholder="7.5 to 14.0"
            />
            <Input
              type="number"
              step="0.0001"
              label="Longitude (optional)"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder="76.0 to 81.0"
            />
            <Input
              type="number"
              step="0.01"
              min="0"
              label="Capacity Value (optional)"
              value={capacityValue}
              onChange={(e) => setCapacityValue(e.target.value)}
              placeholder="e.g., 2.5"
            />
            <Select
              label="Capacity Unit"
              value={capacityUnit}
              onValueChange={(v) => setCapacityUnit(v as CapacityUnit | '')}
              options={[
                { value: '', label: 'None' },
                ...CAPACITY_UNITS.map((u) => ({ value: u, label: u })),
              ]}
            />
            <Select
              label="Operational Status"
              value={operationalStatus}
              onValueChange={(v) => setOperationalStatus(v as InfrastructureOperationalStatus)}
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
              onValueChange={(v) => setMaintenanceStatus(v as InfrastructureMaintenanceStatus)}
              options={INFRASTRUCTURE_MAINTENANCE_STATUSES.map((s) => ({
                value: s,
                label: it.maintenance[s],
              }))}
            />
            <Select
              label="Data Source"
              value={dataSource}
              onValueChange={(v) => setDataSource(v as InfrastructureDataSource)}
              options={INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                value: s,
                label: it.dataSources[s],
              }))}
            />
            <Input
              type="date"
              label="Installation Date (optional)"
              value={installationDate}
              onChange={(e) => setInstallationDate(e.target.value)}
            />
            <Input
              label="Source Provider (optional)"
              value={sourceProvider}
              onChange={(e) => setSourceProvider(e.target.value)}
              placeholder="e.g., TN WRD / CGWB / CMWSSB"
            />
            <Input
              label="Source Reference (optional)"
              value={sourceReference}
              onChange={(e) => setSourceReference(e.target.value)}
              placeholder="e.g., Official register or station code"
            />
          </div>

          {category === 'TREATMENT_PLANT' ? (
            <div className="border-t border-border-subtle pt-3">
              <Input
                label="Treatment Process"
                value={treatmentProcess}
                onChange={(e) => setTreatmentProcess(e.target.value)}
                placeholder="e.g., Rapid Sand Filtration & Chlorination"
              />
            </div>
          ) : null}

          {category === 'PUMPING_STATION' ? (
            <div className="grid grid-cols-1 gap-3 border-t border-border-subtle pt-3 sm:grid-cols-2">
              <Input
                type="number"
                min="1"
                label="Total Installed Pumps"
                value={pumpCountTotal}
                onChange={(e) => setPumpCountTotal(e.target.value)}
              />
              <Input
                type="number"
                min="0"
                label="Available Pumps"
                value={pumpCountAvailable}
                onChange={(e) => setPumpCountAvailable(e.target.value)}
              />
            </div>
          ) : null}

          {category === 'PIPELINE' ? (
            <div className="grid grid-cols-1 gap-3 border-t border-border-subtle pt-3 sm:grid-cols-3">
              <Input
                label="Material"
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="e.g., DI / HDPE"
              />
              <Input
                type="number"
                min="15"
                label="Diameter (mm)"
                value={diameterMm}
                onChange={(e) => setDiameterMm(e.target.value)}
              />
              <Input
                type="number"
                min="1"
                label="Length (m)"
                value={lengthM}
                onChange={(e) => setLengthM(e.target.value)}
              />
            </div>
          ) : null}

          {category === 'MONITORING_STATION' ? (
            <div className="border-t border-border-subtle pt-3">
              <Input
                label="Sensor Type"
                value={sensorType}
                onChange={(e) => setSensorType(e.target.value)}
                placeholder="e.g., Electromagnetic Flow / Pressure Node"
              />
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              {it.actions.cancel}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              {it.actions.register}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
