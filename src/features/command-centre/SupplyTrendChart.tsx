import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SupplyTrendPointDto } from '../../../shared/command-centre.ts';
import type { Messages } from '../../i18n/index.ts';
import { ChartContainer } from '../dashboard/ChartContainer.tsx';

export interface SupplyTrendChartProps {
  trends: readonly SupplyTrendPointDto[];
  loading: boolean;
  originLabel: string;
  t: Messages;
}

export function SupplyTrendChart({
  trends,
  loading,
  originLabel,
  t,
}: SupplyTrendChartProps) {
  const hasData = trends.length > 0;

  return (
    <ChartContainer
      title={t.commandCentre.charts.trendTitle}
      subtitle={t.commandCentre.charts.trendSubtitle}
      unitLabel="kL"
      originLabel={originLabel}
      loading={loading}
      emptyTitle={t.commandCentre.empty.chartTitle}
      emptyDescription={t.commandCentre.empty.chartBody}
    >
      {hasData ? (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={[...trends]} margin={{ top: 8, right: 20, left: 4, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d6dfe6" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#52667a' }} />
              <YAxis
                tick={{ fontSize: 11, fill: '#52667a' }}
                tickFormatter={(val: number) =>
                  new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(val)
                }
              />
              <RechartsTooltip
                formatter={(value, name) => {
                  const num = typeof value === 'number' ? value : Number(value);
                  const formatted = Number.isFinite(num)
                    ? `${new Intl.NumberFormat('en-IN').format(num)} kL`
                    : '—';
                  return [formatted, String(name)];
                }}
                contentStyle={{
                  borderColor: '#d6dfe6',
                  borderRadius: '4px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="sivKl"
                name={t.commandCentre.balance.siv}
                stroke="#0f2942"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="billedAuthorisedKl"
                name={t.commandCentre.balance.bac}
                stroke="#0b6e75"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
              <Line
                type="monotone"
                dataKey="ufwKl"
                name={t.commandCentre.balance.ufw}
                stroke="#854d0e"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : undefined}
    </ChartContainer>
  );
}
