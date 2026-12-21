import { RefreshCw } from 'lucide-react';
import type { CommandCentreDistrictOptionDto } from '../../../shared/command-centre.ts';
import { DATA_ORIGINS, type DataOrigin, type SupportedLocale } from '../../../shared/enums.ts';
import { PageHeader } from '../../components/layout/PageHeader.tsx';
import { Button, Select } from '../../components/ui/index.ts';
import type { Messages } from '../../i18n/index.ts';
import { DateRangeSelector } from '../dashboard/DateRangeSelector.tsx';
import { FilterBar } from '../dashboard/FilterBar.tsx';
import type { CommandCentreFilterState } from './useCommandCentre.ts';

export interface CommandCentreHeaderProps {
  filters: CommandCentreFilterState;
  onFiltersChange: (next: CommandCentreFilterState) => void;
  onReset: () => void;
  onRefresh: () => void;
  loading: boolean;
  districts: readonly CommandCentreDistrictOptionDto[];
  locale: SupportedLocale;
  roleLabel: string;
  scopeLabel: string;
  t: Messages;
}

export function CommandCentreHeader({
  filters,
  onFiltersChange,
  onReset,
  onRefresh,
  loading,
  districts,
  locale,
  roleLabel,
  scopeLabel,
  t,
}: CommandCentreHeaderProps) {
  const districtOptions = [
    { value: '__all__', label: t.commandCentre.filters.allDistricts },
    ...districts.map((district) => ({
      value: district.id,
      label: locale === 'ta' ? district.nameTa : district.nameEn,
    })),
  ];

  const originOptions = [
    { value: '__all__', label: t.commandCentre.filters.allOrigins },
    ...DATA_ORIGINS.map((origin) => ({
      value: origin,
      label: t.origins[origin],
    })),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.shell.modules.command_centre}
        subtitle={t.shell.moduleDescriptions.command_centre}
        metadata={[`${t.shell.modulePrefix} 01`, roleLabel, scopeLabel]}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            loading={loading}
            leadingIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {t.commandCentre.actions.refresh}
          </Button>
        }
      />

      <FilterBar
        searchLabel={t.commandCentre.filters.ariaLabel}
        onReset={onReset}
        resetLabel={t.dashboard.reset}
      >
        <DateRangeSelector
          value={{ startDate: filters.startDate, endDate: filters.endDate }}
          onChange={(range) =>
            onFiltersChange({
              ...filters,
              startDate: range.startDate,
              endDate: range.endDate,
            })
          }
          startLabel={t.dashboard.dateFrom}
          endLabel={t.dashboard.dateTo}
          presetsLabel={t.commandCentre.filters.datePresetsLabel}
        />

        <div className="w-full sm:w-52">
          <Select
            label={t.commandCentre.filters.districtLabel}
            value={filters.districtId || '__all__'}
            onValueChange={(value) =>
              onFiltersChange({
                ...filters,
                districtId: value === '__all__' ? '' : value,
              })
            }
            options={districtOptions}
          />
        </div>

        <div className="w-full sm:w-56">
          <Select
            label={t.commandCentre.filters.originLabel}
            value={filters.dataOrigin || '__all__'}
            onValueChange={(value) =>
              onFiltersChange({
                ...filters,
                dataOrigin: value === '__all__' ? '' : (value as DataOrigin),
              })
            }
            options={originOptions}
          />
        </div>
      </FilterBar>
    </div>
  );
}
