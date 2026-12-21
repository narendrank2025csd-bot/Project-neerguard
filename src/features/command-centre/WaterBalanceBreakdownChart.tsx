import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { WaterBalanceSummaryDto } from '../../../shared/command-centre.ts';
import type { Messages } from '../../i18n/index.ts';
import { ChartContainer } from '../dashboard/ChartContainer.tsx';

export interface WaterBalanceBreakdownChartProps {
  waterBalance: WaterBalanceSummaryDto | null;
  loading: boolean;
  originLabel: string;
  t: Messages;
}

interface BreakdownBar {
  name: string;
  valueKl: number;
  fill: string;
}

export function WaterBalanceBreakdownChart({
  waterBalance,
  loading,
  originLabel,
  t,
}: WaterBalanceBreakdownChartProps) {
  const hasData = Boolean(waterBalance && waterBalance.snapshotCount > 0);

  const chartData: BreakdownBar[] = waterBalance
    ? [
        { name: t.commandCentre.balance.siv, valueKl: waterBalance.sivKl, fill: '#0f2942' },
        {
          name: t.commandCentre.balance.bac,
          valueKl: waterBalance.billedAuthorisedKl,
          fill: '#0b6e75',
        },
        {
          name: t.commandCentre.balance.uac,
          valueKl: waterBalance.unbilledAuthorisedKl,
          fill: '#33475b',
        },
        { name: t.commandCentre.balance.nrw, valueKl: waterBalance.nrwKl, fill: '#854d0e' },
        { name: t.commandCentre.balance.ufw, valueKl: waterBalance.ufwKl, fill: '#b45309' },
        {
          name: t.commandCentre.balance.apparent,
          valueKl: waterBalance.apparentLossesEstKl,
          fill: '#1e40af',
        },
        {
          name: t.commandCentre.balance.residual,
          valueKl: waterBalance.estimatedResidualRealLossKl,
          fill: waterBalance.estimatedResidualRealLossKl < 0 ? '#991b1b' : '#52667a',
        },
      ]
    : [];

  return (
    <ChartContainer
      title={t.commandCentre.charts.balanceTitle}
      subtitle={t.commandCentre.charts.balanceSubtitle}
      unitLabel="kL"
      originLabel={originLabel}
      loading={loading}
      emptyTitle={t.commandCentre.empty.chartTitle}
      emptyDescription={t.commandCentre.empty.chartBody}
    >
      {hasData ? (
        <div className="space-y-4">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 8, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#d6dfe6" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#52667a' }}
                  tickFormatter={(val: number) =>
                    new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(val)
                  }
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
                  tick={{ fontSize: 11, fill: '#33475b' }}
                />
                <ReferenceLine x={0} stroke="#52667a" />
                <RechartsTooltip
                  formatter={(value) => {
                    const num = typeof value === 'number' ? value : Number(value);
                    const formatted = Number.isFinite(num)
                      ? `${new Intl.NumberFormat('en-IN').format(num)} kL`
                      : '—';
                    return [formatted, t.commandCentre.charts.volumeLabel];
                  }}
                  contentStyle={{
                    borderColor: '#d6dfe6',
                    borderRadius: '4px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="valueKl" radius={[0, 3, 3, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="border-t border-border-subtle pt-3 text-xs leading-relaxed text-ink-muted">
            {t.commandCentre.balance.disclaimer}
          </p>
        </div>
      ) : undefined}
    </ChartContainer>
  );
}
