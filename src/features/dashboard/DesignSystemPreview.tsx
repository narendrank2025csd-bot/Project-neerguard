import { AlertTriangle, ChevronDown, Info } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '../../components/layout/PageHeader.tsx';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  Input,
  Select,
  SkeletonText,
  Tooltip,
} from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';
import { ChartContainer } from './ChartContainer.tsx';
import { DataTable, type DataTableColumn } from './DataTable.tsx';
import { DateRangeSelector, type DateRangeValue } from './DateRangeSelector.tsx';
import { FilterBar } from './FilterBar.tsx';
import { MetricCard } from './MetricCard.tsx';
import { SectionHeader } from './SectionHeader.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface TokenSwatch {
  name: string;
  hex: string;
  surfaceClass: string;
}

const COLOUR_SWATCHES: readonly TokenSwatch[] = [
  { name: 'Civic Navy', hex: '#0F2942', surfaceClass: 'bg-civic-navy' },
  { name: 'Civic Slate', hex: '#163A5C', surfaceClass: 'bg-civic-slate' },
  { name: 'Water Teal', hex: '#0B6E75', surfaceClass: 'bg-water-teal' },
  { name: 'Surface Canvas', hex: '#F4F6F8', surfaceClass: 'bg-surface-canvas border border-border-default' },
  { name: 'Surface Card', hex: '#FFFFFF', surfaceClass: 'bg-surface-card border border-border-default' },
  { name: 'Border Subtle', hex: '#D6DFE6', surfaceClass: 'bg-border-subtle' },
];

type PreviewTableMode = 'empty' | 'loading' | 'error';

interface EmptySchemaRow {
  id: string;
  code: string;
  name: string;
  status: string;
}

export function DesignSystemPreview({ t }: { t: Messages }) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [tableMode, setTableMode] = useState<PreviewTableMode>('empty');
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: '2026-01-01',
    endDate: '2026-01-31',
  });
  const [inputValue, setInputValue] = useState('');

  const columns: readonly DataTableColumn<EmptySchemaRow>[] = [
    {
      key: 'code',
      header: t.designSystem.table.code,
      sortable: true,
      sortValue: (row) => row.code,
      render: (row) => <span className="font-mono text-xs">{row.code}</span>,
    },
    {
      key: 'name',
      header: t.designSystem.table.name,
      sortable: true,
      sortValue: (row) => row.name,
      render: (row) => row.name,
    },
    {
      key: 'status',
      header: t.designSystem.table.status,
      align: 'right',
      render: (row) => row.status,
    },
  ];

  const handleResetFilters = () => {
    setSearch('');
    setCategory('all');
  };

  return (
    <div className="space-y-8">
      <div
        role="note"
        className="flex items-start gap-3 rounded-md border border-provenance-border bg-provenance-bg px-4 py-3 text-provenance-ink"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="text-xs leading-relaxed">
          <p className="font-semibold">{t.designSystem.bannerTitle}</p>
          <p className="mt-0.5">{t.designSystem.bannerBody}</p>
        </div>
      </div>

      <PageHeader
        title={t.designSystem.title}
        subtitle={t.designSystem.subtitle}
        metadata={[t.designSystem.versionTag, t.dashboard.noOperationalData]}
      />

      {/* Colour Tokens */}
      <section className="space-y-3">
        <SectionHeader
          title={t.designSystem.sections.colors}
          description={t.designSystem.sections.colorsDesc}
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {COLOUR_SWATCHES.map((swatch) => (
            <Card key={swatch.name} className="overflow-hidden">
              <div className={`h-14 w-full ${swatch.surfaceClass}`} />
              <div className="p-3">
                <p className="text-xs font-semibold text-ink-primary">{swatch.name}</p>
                <p className="mt-0.5 font-mono text-xs text-ink-muted">{swatch.hex}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Buttons & Interactive Primitives */}
      <section className="space-y-3">
        <SectionHeader
          title={t.designSystem.sections.controls}
          description={t.designSystem.sections.controlsDesc}
        />
        <Card>
          <CardHeader>
            <CardTitle>{t.designSystem.controls.buttons}</CardTitle>
            <CardDescription>{t.designSystem.controls.buttonsDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary">{t.designSystem.controls.primary}</Button>
              <Button variant="secondary">{t.designSystem.controls.secondary}</Button>
              <Button variant="outline">{t.designSystem.controls.outline}</Button>
              <Button variant="ghost">{t.designSystem.controls.ghost}</Button>
              <Button variant="danger">{t.designSystem.controls.danger}</Button>
              <Button variant="primary" disabled>
                {t.designSystem.controls.disabled}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-border-subtle pt-5">
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline" size="sm">
                    {t.designSystem.controls.openDialog}
                  </Button>
                </DialogTrigger>
                <DialogContent
                  title={t.designSystem.controls.dialogTitle}
                  description={t.designSystem.controls.dialogBody}
                  closeLabel={t.designSystem.controls.close}
                >
                  <p className="text-sm leading-relaxed text-ink-secondary">
                    {t.designSystem.controls.dialogDetail}
                  </p>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline" size="sm">
                        {t.designSystem.controls.close}
                      </Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    trailingIcon={<ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    {t.designSystem.controls.openMenu}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuLabel>{t.designSystem.controls.menuHeading}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setTableMode('empty')}>
                    {t.designSystem.tableModes.empty}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setTableMode('loading')}>
                    {t.designSystem.tableModes.loading}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setTableMode('error')}>
                    {t.designSystem.tableModes.error}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Tooltip content={t.designSystem.controls.tooltipText}>
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t.designSystem.controls.tooltipTrigger}
                </Button>
              </Tooltip>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Form Inputs & Status Indicators */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t.designSystem.sections.forms}</CardTitle>
            <CardDescription>{t.designSystem.sections.formsDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label={t.designSystem.forms.textLabel}
              placeholder={t.designSystem.forms.textPlaceholder}
              helperText={t.designSystem.forms.textHelper}
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
            />
            <Input
              label={t.designSystem.forms.errorLabel}
              defaultValue=""
              placeholder={t.designSystem.forms.textPlaceholder}
              errorText={t.designSystem.forms.errorMessage}
            />
            <Select
              label={t.designSystem.forms.selectLabel}
              placeholder={t.designSystem.forms.selectPlaceholder}
              value={category}
              onValueChange={setCategory}
              options={[
                { value: 'all', label: t.designSystem.forms.optionAll },
                { value: 'water_balance', label: t.shell.modules.water_intelligence },
                { value: 'leakage', label: t.shell.modules.leakage_intelligence },
                { value: 'maintenance', label: t.shell.modules.maintenance },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.designSystem.sections.statuses}</CardTitle>
            <CardDescription>{t.designSystem.sections.statusesDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <StatusBadge status="COMPLETED" label={t.stages.COMPLETED} />
              <StatusBadge status="IN_PROGRESS" label={t.stages.IN_PROGRESS} />
              <StatusBadge status="PLANNED" label={t.stages.PLANNED} />
              <StatusBadge status="PENDING_APPROVAL" label={t.designSystem.statuses.pending} />
              <StatusBadge status="REJECTED" label={t.designSystem.statuses.rejected} />
              <StatusBadge status="SYNTHETIC_DEMO" label={t.designSystem.statuses.synthetic} />
            </div>
            <div className="border-t border-border-subtle pt-4">
              <p className="mb-2 text-xs font-semibold text-ink-secondary">
                {t.designSystem.sections.skeleton}
              </p>
              <SkeletonText lines={3} />
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Dashboard Workspace Foundation Components */}
      <section className="space-y-4">
        <SectionHeader
          title={t.designSystem.sections.workspace}
          description={t.designSystem.sections.workspaceDesc}
          actions={
            <div
              className="inline-flex items-center gap-1 rounded-sm border border-border-default bg-surface-subtle p-0.5"
              role="group"
              aria-label={t.designSystem.tableModes.label}
            >
              {(['empty', 'loading', 'error'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={tableMode === mode}
                  onClick={() => setTableMode(mode)}
                  className={`rounded-xs px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                    tableMode === mode
                      ? 'bg-surface-card text-civic-navy shadow-card'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {t.designSystem.tableModes[mode]}
                </button>
              ))}
            </div>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label={t.dashboard.placeholders.slotOne}
            basisLabel={t.dashboard.awaitingIntegration}
            loading={tableMode === 'loading'}
          />
          <MetricCard
            label={t.dashboard.placeholders.slotTwo}
            basisLabel={t.dashboard.awaitingIntegration}
            loading={tableMode === 'loading'}
          />
          <MetricCard
            label={t.dashboard.placeholders.slotThree}
            basisLabel={t.dashboard.awaitingIntegration}
            loading={tableMode === 'loading'}
          />
          <MetricCard
            label={t.dashboard.placeholders.slotFour}
            basisLabel={t.dashboard.awaitingIntegration}
            loading={tableMode === 'loading'}
          />
        </div>

        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t.dashboard.filterPlaceholder}
          searchLabel={t.dashboard.filterLabel}
          onReset={handleResetFilters}
          resetLabel={t.dashboard.reset}
        >
          <DateRangeSelector
            value={dateRange}
            onChange={setDateRange}
            startLabel={t.dashboard.dateFrom}
            endLabel={t.dashboard.dateTo}
          />
        </FilterBar>

        <DataTable
          caption={t.designSystem.table.caption}
          columns={columns}
          rows={[]}
          rowKey={(row) => row.id}
          loading={tableMode === 'loading'}
          error={tableMode === 'error' ? t.designSystem.table.errorSample : null}
          retryLabel={t.states.retry}
          onRetry={() => setTableMode('empty')}
          emptyTitle={t.designSystem.table.emptyTitle}
          emptyDescription={t.designSystem.table.emptyDescription}
        />

        <ChartContainer
          title={t.designSystem.chart.title}
          subtitle={t.designSystem.chart.subtitle}
          originLabel={t.dashboard.noOperationalData}
          loading={tableMode === 'loading'}
          error={tableMode === 'error' ? t.designSystem.table.errorSample : null}
          retryLabel={t.states.retry}
          onRetry={() => setTableMode('empty')}
          emptyTitle={t.designSystem.chart.emptyTitle}
          emptyDescription={t.designSystem.chart.emptyDescription}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <EmptyState
            title={t.designSystem.states.emptyTitle}
            description={t.designSystem.states.emptyBody}
          />
          <ErrorState
            title={t.designSystem.states.errorTitle}
            description={t.designSystem.states.errorBody}
            retryLabel={t.states.retry}
            onRetry={() => setTableMode('empty')}
          />
        </div>
      </section>
    </div>
  );
}
