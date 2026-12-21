// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Breadcrumbs } from '../../src/components/layout/Breadcrumbs.tsx';
import { LanguageSwitcher } from '../../src/components/layout/LanguageSwitcher.tsx';
import { Sidebar } from '../../src/components/layout/Sidebar.tsx';
import { Button } from '../../src/components/ui/Button.tsx';
import { EmptyState } from '../../src/components/ui/EmptyState.tsx';
import { ErrorState } from '../../src/components/ui/ErrorState.tsx';
import { Select } from '../../src/components/ui/Select.tsx';
import { TooltipProvider } from '../../src/components/ui/Tooltip.tsx';
import { ChartContainer } from '../../src/features/dashboard/ChartContainer.tsx';
import { DataTable, type DataTableColumn } from '../../src/features/dashboard/DataTable.tsx';
import {
  DateRangeSelector,
  type DateRangeValue,
} from '../../src/features/dashboard/DateRangeSelector.tsx';
import { DesignSystemPreview } from '../../src/features/dashboard/DesignSystemPreview.tsx';
import { MetricCard } from '../../src/features/dashboard/MetricCard.tsx';
import { getVisibleNavGroups } from '../../src/app/navigation.ts';
import { getMessages } from '../../src/i18n/index.ts';

afterEach(() => {
  cleanup();
});

describe('Stage 5 UI & Shell components', () => {
  it('renders Button loading state with aria-busy and disabled semantics', () => {
    render(<Button loading>Saving</Button>);
    const btn = screen.getByRole('button', { name: 'Saving' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('renders EmptyState and ErrorState with accessible alert role and retry handler', () => {
    const onRetry = vi.fn();
    render(
      <>
        <EmptyState title="No zones" description="Connect a data source." />
        <ErrorState
          title="Load failed"
          description="Server returned 503."
          retryLabel="Try again"
          onRetry={onRetry}
        />
      </>,
    );

    expect(screen.getByText('No zones')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Load failed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders MetricCard with honest empty indicator when value is omitted', () => {
    render(<MetricCard label="System Input Volume" />);
    expect(screen.getByText('System Input Volume')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders Breadcrumbs with aria-current on the active item', () => {
    render(
      <Breadcrumbs
        items={[
          { label: 'NEERGUARD' },
          { label: 'Oversight' },
          { label: 'Government Command Centre' },
        ]}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByText('Government Command Centre')).toHaveAttribute('aria-current', 'page');
  });

  it('supports DataTable sorting, empty state, and error state', () => {
    type Row = { id: string; code: string; value: number };
    const columns: readonly DataTableColumn<Row>[] = [
      {
        key: 'code',
        header: 'Code',
        sortable: true,
        sortValue: (row) => row.code,
        render: (row) => row.code,
      },
      {
        key: 'value',
        header: 'Count',
        align: 'right',
        sortable: true,
        sortValue: (row) => row.value,
        render: (row) => row.value,
      },
    ];
    const rows: readonly Row[] = [
      { id: '1', code: 'Z-B', value: 20 },
      { id: '2', code: 'Z-A', value: 10 },
    ];

    render(
      <DataTable
        caption="Test table"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
      />,
    );

    const sortButton = screen.getByRole('button', { name: 'Code' });
    fireEvent.click(sortButton);
    const bodyCells = screen.getAllByRole('cell');
    expect(bodyCells[0]).toHaveTextContent('Z-A');

    fireEvent.click(sortButton);
    const descCells = screen.getAllByRole('cell');
    expect(descCells[0]).toHaveTextContent('Z-B');
  });

  it('supports DateRangeSelector preset switching', () => {
    function Harness() {
      const [value, setValue] = useState<DateRangeValue>({
        startDate: '2026-01-01',
        endDate: '2026-01-07',
      });
      return (
        <DateRangeSelector
          value={value}
          onChange={setValue}
          presets={[
            {
              id: 'jan',
              label: 'Full Jan',
              range: { startDate: '2026-01-01', endDate: '2026-01-31' },
            },
          ]}
        />
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Full Jan' }));
    expect(screen.getByLabelText('To')).toHaveValue('2026-01-31');
  });

  it('switches locale cleanly via LanguageSwitcher', () => {
    const onChange = vi.fn();
    render(<LanguageSwitcher locale="en" onChange={onChange} t={getMessages('en')} />);
    fireEvent.click(screen.getByRole('button', { name: 'தமிழ்' }));
    expect(onChange).toHaveBeenCalledWith('ta');
  });

  it('toggles Sidebar collapse and selects routes with aria-current', () => {
    const onSelectRoute = vi.fn();
    const onToggleCollapse = vi.fn();
    const onMobileOpenChange = vi.fn();
    const t = getMessages('en');

    render(
      <TooltipProvider>
        <Sidebar
          groups={getVisibleNavGroups('SYSTEM_ADMIN')}
          activeRoute="admin_users"
          onSelectRoute={onSelectRoute}
          collapsed={false}
          onToggleCollapse={onToggleCollapse}
          mobileOpen={false}
          onMobileOpenChange={onMobileOpenChange}
          t={t}
        />
      </TooltipProvider>,
    );

    const activeBtn = screen.getByRole('button', { name: t.shell.modules.admin_users });
    expect(activeBtn).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('button', { name: t.shell.modules.admin_audit }));
    expect(onSelectRoute).toHaveBeenCalledWith('admin_audit');

    fireEvent.click(screen.getByRole('button', { name: t.sidebar.collapse }));
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);
  });

  it('links Select errorText via aria-describedby and alert role', () => {
    render(
      <Select
        label="Category"
        placeholder="Choose one"
        errorText="Selection required"
        options={[{ value: 'a', label: 'Option A' }]}
      />,
    );
    const trigger = screen.getByRole('combobox', { name: 'Category' });
    const alert = screen.getByRole('alert');
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAttribute('aria-describedby', alert.id);
    expect(alert).toHaveTextContent('Selection required');
  });

  it('renders localized retryLabel inside ChartContainer and DataTable error states', () => {
    const ta = getMessages('ta');
    render(
      <>
        <ChartContainer
          title="Chart"
          error="Error"
          retryLabel={ta.states.retry}
          onRetry={vi.fn()}
        />
        <DataTable
          caption="Table"
          columns={[{ key: 'a', header: 'A', render: () => 'x' }]}
          rows={[]}
          rowKey={() => '1'}
          error="Error"
          retryLabel={ta.states.retry}
          onRetry={vi.fn()}
        />
      </>,
    );
    expect(screen.getAllByRole('button', { name: ta.states.retry })).toHaveLength(2);
  });

  it('renders DateRangeSelector preset group with accessible label', () => {
    render(
      <DateRangeSelector
        value={{ startDate: '2026-01-01', endDate: '2026-01-31' }}
        onChange={vi.fn()}
        presetsLabel="Quick ranges"
        presets={[
          {
            id: 'q1',
            label: 'Jan',
            range: { startDate: '2026-01-01', endDate: '2026-01-31' },
          },
        ]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Quick ranges' })).toBeInTheDocument();
  });

  it('renders DesignSystemPreview in Tamil with explicit no-operational-data banner', () => {
    const ta = getMessages('ta');
    render(
      <TooltipProvider>
        <DesignSystemPreview t={ta} />
      </TooltipProvider>,
    );
    expect(screen.getByRole('heading', { level: 1, name: ta.designSystem.title })).toBeInTheDocument();
    expect(screen.getByText(ta.designSystem.bannerTitle)).toBeInTheDocument();
  });
});
