import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import {
  DATA_IMPORT_DATASET_CATEGORIES,
  type DataImportDatasetCategory,
  type UploadDataImportInput,
} from '../../../shared/data-imports.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  INFRASTRUCTURE_DATA_SOURCES,
  type InfrastructureDataSource,
} from '../../../shared/infrastructure-intelligence.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Dialog, DialogContent, DialogFooter } from '../../components/ui/Dialog.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';
import { TN_DISTRICT_OPTIONS } from '../infrastructure-intelligence/constants.ts';

export interface DataImportWizardModalProps {
  open: boolean;
  locale: SupportedLocale;
  t: Messages;
  onOpenChange: (open: boolean) => void;
  onDownloadTemplate: (category: DataImportDatasetCategory) => Promise<void>;
  onUpload: (input: UploadDataImportInput) => Promise<void>;
}

export function DataImportWizardModal({
  open,
  locale,
  t,
  onOpenChange,
  onDownloadTemplate,
  onUpload,
}: DataImportWizardModalProps) {
  const dt = t.dataImports;
  const [category, setCategory] = useState<DataImportDatasetCategory>('INFRASTRUCTURE_ASSETS');
  const [sourceClassification, setSourceClassification] =
    useState<InfrastructureDataSource>('IMPORTED_UNVERIFIED');
  const [districtCode, setDistrictCode] = useState('');
  const [filename, setFilename] = useState('neerguard_import.csv');
  const [csvContent, setCsvContent] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setError('CSV file exceeds the 1 MB upload limit.');
      return;
    }
    setError(null);
    setFilename(file.name);
    const text = await file.text();
    setCsvContent(text);
  };

  const handleTemplate = async () => {
    setError(null);
    try {
      await onDownloadTemplate(category);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download template.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvContent.trim()) {
      setError('Upload a CSV file or paste CSV content before validating.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onUpload({
        datasetCategory: category,
        originalFilename: filename.trim() || 'upload.csv',
        districtCode: districtCode || undefined,
        sourceClassification,
        csvContent,
        notes: notes.trim() || undefined,
      });
      setCsvContent('');
      setNotes('');
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={dt.wizard.title}
        description={dt.wizard.description}
        closeLabel={dt.actions.close}
        size="lg"
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          {error ? (
            <div
              role="alert"
              className="rounded-sm border border-status-danger-border bg-status-danger-bg px-3 py-2 text-status-danger-fg"
            >
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label={dt.wizard.categoryLabel}
              value={category}
              onValueChange={(v) => setCategory(v as DataImportDatasetCategory)}
              options={DATA_IMPORT_DATASET_CATEGORIES.map((c) => ({
                value: c,
                label: dt.categories[c],
              }))}
            />
            <Select
              label={dt.wizard.sourceLabel}
              value={sourceClassification}
              onValueChange={(v) => setSourceClassification(v as InfrastructureDataSource)}
              options={INFRASTRUCTURE_DATA_SOURCES.map((s) => ({
                value: s,
                label: t.infrastructureIntelligence.dataSources[s],
              }))}
            />
            <Select
              label={dt.wizard.districtLabel}
              value={districtCode}
              onValueChange={setDistrictCode}
              options={[
                { value: '', label: dt.wizard.allDistricts },
                ...TN_DISTRICT_OPTIONS.map((d) => ({
                  value: d.code,
                  label: `${d.code} — ${locale === 'ta' ? d.nameTa : d.nameEn}`,
                })),
              ]}
            />
            <Input
              label={dt.wizard.filenameLabel}
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              required
            />
          </div>

          {sourceClassification === 'SYNTHETIC_DEMO' ? (
            <div className="rounded-sm border border-provenance-border bg-provenance-bg px-3 py-2 text-provenance-ink">
              {dt.wizard.syntheticNote}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border-subtle bg-surface-subtle p-3">
            <label className="space-y-1">
              <span className="block font-medium text-ink-primary">{dt.wizard.fileLabel}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleFileChange(e)}
                className="text-xs text-ink-secondary file:mr-2 file:rounded-sm file:border file:border-border-default file:bg-surface-card file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-civic-navy hover:file:bg-surface-subtle"
              />
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              leadingIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleTemplate()}
            >
              {dt.actions.downloadTemplate}
            </Button>
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-ink-primary" htmlFor="csv-paste-textarea">
              {dt.wizard.csvPasteLabel}
            </label>
            <textarea
              id="csv-paste-textarea"
              rows={7}
              value={csvContent}
              onChange={(e) => setCsvContent(e.target.value)}
              placeholder="assetRef,nameEn,nameTa,category,districtCode,adminJurisdiction,lat,lng..."
              className="w-full rounded-sm border border-border-default bg-surface-card px-3 py-2 font-mono text-[11px] text-ink-primary focus:border-civic-navy focus:outline-none"
            />
          </div>

          <Input
            label={dt.wizard.notesLabel}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Source circular number, survey date, or verification reference..."
          />

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              {dt.actions.cancel}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              {dt.actions.parseAndValidate}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
