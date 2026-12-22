import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Paperclip, X } from 'lucide-react';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  COMPLAINT_CATEGORIES,
  MAX_ATTACHMENT_SIZE_BYTES,
  type CitizenComplaintDto,
  type CitizenPortalPersistenceMode,
  type ComplaintCategory,
  type CreateCitizenComplaintInput,
  type PublicDistrictWaterDto,
} from '../../../shared/citizen-portal.ts';
import type { SupportedLocale } from '../../../shared/enums.ts';
import {
  TN_ADMIN_DISTRICTS,
  getAllAdminDistricts,
  getLocalBodiesByDistrict,
  type UrbanRuralClassification,
} from '../../../shared/tn-admin-directory.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Input } from '../../components/ui/Input.tsx';
import { Select } from '../../components/ui/Select.tsx';
import type { Messages } from '../../i18n/index.ts';

export interface ReportProblemViewProps {
  districts: readonly PublicDistrictWaterDto[];
  persistenceMode?: CitizenPortalPersistenceMode;
  locale: SupportedLocale;
  t: Messages;
  onSubmit: (input: CreateCitizenComplaintInput) => Promise<CitizenComplaintDto>;
  onTrackReference: (reference: string) => void;
}

const NONE_LOCAL_BODY_VALUE = '__NONE__';

export function ReportProblemView({
  districts,
  persistenceMode,
  locale,
  t,
  onSubmit,
  onTrackReference,
}: ReportProblemViewProps) {
  const pt = t.portal;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isDbUnavailable = persistenceMode === 'UNCONFIGURED';

  const initialDistrictCode = useMemo(() => {
    const firstPublic = districts[0]?.code;
    if (firstPublic && TN_ADMIN_DISTRICTS.some((d) => d.code === firstPublic)) {
      return firstPublic;
    }
    return 'TN-CHE';
  }, [districts]);

  const [category, setCategory] = useState<ComplaintCategory | ''>('WATER_LEAKAGE');
  const [districtSearch, setDistrictSearch] = useState('');
  const [districtCode, setDistrictCode] = useState<string>(initialDistrictCode);
  const [areaTypeFilter, setAreaTypeFilter] = useState<'ALL' | UrbanRuralClassification>('ALL');
  const [localBodySearch, setLocalBodySearch] = useState('');
  const [localBodyId, setLocalBodyId] = useState<string>(NONE_LOCAL_BODY_VALUE);
  const [wardLabel, setWardLabel] = useState('');
  const [manualLocality, setManualLocality] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType: (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];
    sizeBytes: number;
    previewUrl: string | null;
  } | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<CitizenComplaintDto | null>(null);
  const [copied, setCopied] = useState(false);

  // Full 38 Tamil Nadu revenue districts with bilingual search (never hardcoded 4-district fallback)
  const filteredDistricts = useMemo(() => {
    const matches = getAllAdminDistricts(districtSearch);
    const selected = TN_ADMIN_DISTRICTS.find((d) => d.code === districtCode);
    if (selected && !matches.some((d) => d.code === selected.code)) {
      return [selected, ...matches];
    }
    return matches;
  }, [districtSearch, districtCode]);

  const availableLocalBodies = useMemo(
    () =>
      getLocalBodiesByDistrict(districtCode, {
        urbanRural: areaTypeFilter === 'ALL' ? undefined : areaTypeFilter,
        search: localBodySearch,
      }),
    [districtCode, areaTypeFilter, localBodySearch],
  );

  const handleDistrictChange = (nextCode: string) => {
    setDistrictCode(nextCode);
    setLocalBodyId(NONE_LOCAL_BODY_VALUE);
    setLocalBodySearch('');
    setWardLabel('');
  };

  const handleAreaTypeChange = (nextType: 'ALL' | UrbanRuralClassification) => {
    setAreaTypeFilter(nextType);
    setLocalBodyId(NONE_LOCAL_BODY_VALUE);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setAttachmentError(null);
    if (!file) {
      setAttachment(null);
      return;
    }

    const allowed = (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(file.type);
    if (!allowed || file.size <= 0 || file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      setAttachmentError(pt.report.attachmentError);
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        name: file.name,
        mimeType: file.type as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number],
        sizeBytes: file.size,
        previewUrl: typeof reader.result === 'string' ? reader.result : null,
      });
    };
    reader.readAsDataURL(file);
  };

  const clearAttachment = () => {
    setAttachment(null);
    setAttachmentError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (isDbUnavailable) {
      setFormError(pt.report.dbUnavailableBannerBody);
      return;
    }

    if (
      !category ||
      !districtCode ||
      location.trim().length < 3 ||
      description.trim().length < 10
    ) {
      setFormError(pt.report.validationError);
      return;
    }

    const selectedLocalBody =
      localBodyId !== NONE_LOCAL_BODY_VALUE
        ? availableLocalBodies.find((lb) => lb.id === localBodyId)
        : undefined;

    setSubmitting(true);
    try {
      const payload: CreateCitizenComplaintInput = {
        category,
        districtCode,
        location: location.trim(),
        description: description.trim(),
        ...(selectedLocalBody
          ? {
              localBodyId: selectedLocalBody.id,
              localBodyType: selectedLocalBody.localBodyType,
              urbanRural: selectedLocalBody.urbanRural,
            }
          : areaTypeFilter !== 'ALL'
            ? { urbanRural: areaTypeFilter }
            : {}),
        ...(wardLabel.trim() ? { wardLabel: wardLabel.trim() } : {}),
        ...(manualLocality.trim() ? { manualLocality: manualLocality.trim() } : {}),
        ...(attachment
          ? {
              attachmentName: attachment.name,
              attachmentMimeType: attachment.mimeType,
              attachmentSizeBytes: attachment.sizeBytes,
            }
          : {}),
      };
      const created = await onSubmit(payload);
      setSubmitted(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : pt.report.validationError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts; keep reference clearly selectable.
    }
  };

  const resetForm = () => {
    setSubmitted(null);
    setLocalBodyId(NONE_LOCAL_BODY_VALUE);
    setWardLabel('');
    setManualLocality('');
    setLocation('');
    setDescription('');
    clearAttachment();
    setFormError(null);
  };

  if (submitted) {
    return (
      <section className="mx-auto max-w-2xl rounded-md border border-border-subtle bg-surface-card p-8 space-y-6">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-status-success-fg" aria-hidden="true" />
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-civic-navy">{pt.report.confirmTitle}</h1>
            <p className="text-sm text-ink-secondary">{pt.report.confirmBody}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border-subtle py-5">
          <div>
            <p className="text-xs text-ink-muted">{pt.report.referenceLabel}</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-civic-navy tabular-nums select-all">
              {submitted.referenceNumber}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleCopy(submitted.referenceNumber)}
            leadingIcon={
              copied ? (
                <Check className="h-3.5 w-3.5 text-status-success-fg" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
          >
            {copied ? pt.report.copied : pt.report.copyReference}
          </Button>
        </div>

        <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-ink-muted">{pt.track.labelCategory}</dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {pt.categories[submitted.category]}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">{pt.track.labelDistrict}</dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {locale === 'ta' ? submitted.districtNameTa : submitted.districtNameEn}
              {submitted.localBodyNameEn
                ? ` · ${locale === 'ta' ? submitted.localBodyNameTa : submitted.localBodyNameEn}`
                : ''}
              {' · '}
              {submitted.location}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">{pt.track.labelDepartment}</dt>
            <dd className="mt-1 font-medium text-ink-primary">
              {locale === 'ta'
                ? submitted.assignedDepartmentTa
                : submitted.assignedDepartmentEn}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">{pt.track.labelOrigin}</dt>
            <dd className="mt-1 font-mono text-ink-primary">{submitted.dataOrigin}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button variant="primary" onClick={() => onTrackReference(submitted.referenceNumber)}>
            {pt.report.trackNow}
          </Button>
          <Button variant="outline" onClick={resetForm}>
            {pt.report.submitAnother}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-2 border-b border-border-subtle pb-6">
        <h1 className="text-2xl font-semibold text-civic-navy">{pt.report.title}</h1>
        <p className="text-sm leading-relaxed text-ink-secondary">{pt.report.subtitle}</p>
      </div>

      {isDbUnavailable ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-status-warning-border bg-status-warning-bg px-5 py-4 text-sm text-status-warning-fg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">{pt.report.dbUnavailableBannerTitle}</p>
            <p className="text-xs leading-relaxed">{pt.report.dbUnavailableBannerBody}</p>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-6 rounded-md border border-border-subtle bg-surface-card p-6 sm:p-8"
        noValidate
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Select
            label={pt.report.categoryLabel}
            value={category}
            onValueChange={(value) => setCategory(value as ComplaintCategory)}
            placeholder={pt.report.categoryPlaceholder}
            disabled={isDbUnavailable}
            options={COMPLAINT_CATEGORIES.map((cat) => ({
              value: cat,
              label: pt.categories[cat],
            }))}
          />

          <div className="space-y-2">
            <Input
              label={pt.report.districtSearchPlaceholder}
              value={districtSearch}
              onChange={(e) => setDistrictSearch(e.target.value)}
              placeholder={pt.report.districtSearchPlaceholder}
              disabled={isDbUnavailable}
            />
            <Select
              label={pt.report.districtLabel}
              value={districtCode}
              onValueChange={handleDistrictChange}
              placeholder={pt.report.districtPlaceholder}
              disabled={isDbUnavailable}
              options={filteredDistricts.map((d) => ({
                value: d.code,
                label: `${locale === 'ta' ? d.nameTa : d.nameEn} (${d.code})`,
              }))}
            />
          </div>
        </div>

        {/* Cascading Urban / Rural & Local Body Selection */}
        <div className="space-y-4 rounded-sm border border-border-subtle bg-surface-subtle/60 p-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label={pt.report.areaTypeLabel}
              value={areaTypeFilter}
              onValueChange={(v) => handleAreaTypeChange(v as 'ALL' | UrbanRuralClassification)}
              disabled={isDbUnavailable}
              options={[
                { value: 'ALL', label: pt.report.areaTypeAll },
                { value: 'URBAN', label: pt.report.areaTypeUrban },
                { value: 'RURAL', label: pt.report.areaTypeRural },
              ]}
            />

            <div className="space-y-2">
              <Select
                label={pt.report.localBodyLabel}
                value={localBodyId}
                onValueChange={setLocalBodyId}
                placeholder={pt.report.localBodyPlaceholder}
                disabled={isDbUnavailable}
                options={[
                  { value: NONE_LOCAL_BODY_VALUE, label: pt.report.localBodyNoneOption },
                  ...availableLocalBodies.map((lb) => ({
                    value: lb.id,
                    label: `${locale === 'ta' ? lb.nameTa : lb.nameEn} — ${pt.report.localBodyTypeLabels[lb.localBodyType]}`,
                  })),
                ]}
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">
            {pt.report.localBodyCoverageNote}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label={pt.report.manualLocalityLabel}
              value={manualLocality}
              onChange={(e) => setManualLocality(e.target.value)}
              placeholder={pt.report.manualLocalityPlaceholder}
              maxLength={160}
              disabled={isDbUnavailable}
            />
            <Input
              label={pt.report.wardLabel}
              value={wardLabel}
              onChange={(e) => setWardLabel(e.target.value)}
              placeholder={pt.report.wardPlaceholder}
              maxLength={60}
              disabled={isDbUnavailable}
            />
          </div>
        </div>

        <Input
          label={pt.report.locationLabel}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder={pt.report.locationPlaceholder}
          required
          maxLength={200}
          disabled={isDbUnavailable}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="complaint-description"
            className="block text-xs font-medium text-ink-secondary"
          >
            {pt.report.descriptionLabel}
          </label>
          <textarea
            id="complaint-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={pt.report.descriptionPlaceholder}
            rows={4}
            required
            maxLength={1500}
            disabled={isDbUnavailable}
            className="w-full rounded-sm border border-border-default bg-surface-card px-3 py-2 text-sm text-ink-primary placeholder:text-ink-disabled focus:border-water-teal focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled"
          />
        </div>

        {/* Optional Local Image Attachment */}
        <div className="space-y-2 border-t border-border-subtle pt-5">
          <label
            htmlFor="complaint-attachment"
            className="flex items-center gap-2 text-xs font-medium text-ink-secondary"
          >
            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
            {pt.report.attachmentLabel}
          </label>
          <input
            ref={fileInputRef}
            id="complaint-attachment"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            disabled={isDbUnavailable}
            className="block w-full text-xs text-ink-secondary file:mr-4 file:rounded-sm file:border file:border-border-default file:bg-surface-subtle file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-civic-navy hover:file:bg-surface-hover cursor-pointer disabled:cursor-not-allowed"
          />
          <p className="text-xs text-ink-muted">{pt.report.attachmentHint}</p>
          {attachmentError ? (
            <p className="text-xs font-medium text-status-danger-fg" role="alert">
              {attachmentError}
            </p>
          ) : null}
          {attachment ? (
            <div className="flex items-center justify-between gap-3 rounded-sm border border-border-subtle bg-surface-subtle p-3">
              <div className="flex items-center gap-3 min-w-0">
                {attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={attachment.name}
                    className="h-12 w-12 shrink-0 rounded-sm object-cover border border-border-default"
                  />
                ) : null}
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium text-ink-primary">{attachment.name}</p>
                  <p className="text-ink-muted tabular-nums">
                    {(attachment.sizeBytes / 1024).toFixed(0)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearAttachment}
                className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs text-ink-muted hover:text-status-danger-fg cursor-pointer whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {pt.report.attachmentRemove}
              </button>
            </div>
          ) : null}
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-sm border border-status-danger-border bg-status-danger-bg px-4 py-3 text-xs text-status-danger-fg"
          >
            {formError}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle pt-5">
          <p className="max-w-md text-xs leading-relaxed text-ink-muted">
            {pt.report.privacyNote}
          </p>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={isDbUnavailable}
          >
            {isDbUnavailable
              ? pt.report.submitDisabledDb
              : submitting
                ? pt.report.submitting
                : pt.report.submit}
          </Button>
        </div>
      </form>
    </div>
  );
}
