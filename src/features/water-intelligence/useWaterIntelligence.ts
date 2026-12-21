import { useCallback, useEffect, useState } from 'react';
import type { DataOrigin } from '../../../shared/enums.ts';
import type {
  RecomputeWaterBalanceInput,
  RecomputeWaterBalanceResponseDto,
  WaterIntelligenceOverviewDto,
} from '../../../shared/water-intelligence.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export interface WaterIntelligenceFilterState {
  startDate: string;
  endDate: string;
  zoneId: string;
  dataOrigin: DataOrigin | '';
}

function buildQuery(filters: WaterIntelligenceFilterState): string {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.zoneId) params.set('zoneId', filters.zoneId);
  if (filters.dataOrigin) params.set('dataOrigin', filters.dataOrigin);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useWaterIntelligence(filters: WaterIntelligenceFilterState) {
  const { firebaseUser } = useAuth();
  const [overview, setOverview] = useState<WaterIntelligenceOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const refresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!firebaseUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorCode(null);
      setErrorMessage(null);
      try {
        const idToken = await firebaseUser.getIdToken();
        const res = await apiRequest<WaterIntelligenceOverviewDto>(
          `/api/v1/water-intelligence/overview${buildQuery(filters)}`,
          { method: 'GET', idToken },
        );
        if (!active) return;
        setOverview(res.data);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiClientError) {
          setErrorCode(error.code);
          setErrorMessage(error.message);
        } else {
          setErrorCode('NETWORK_ERROR');
          setErrorMessage(error instanceof Error ? error.message : 'Network error');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, filters.startDate, filters.endDate, filters.zoneId, filters.dataOrigin, refreshTick]);

  const recompute = useCallback(
    async (input: RecomputeWaterBalanceInput): Promise<RecomputeWaterBalanceResponseDto> => {
      if (!firebaseUser) {
        throw new Error('Authentication required');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await apiRequest<RecomputeWaterBalanceResponseDto>(
        '/api/v1/water-intelligence/recompute',
        {
          method: 'POST',
          idToken,
          body: JSON.stringify(input),
        },
      );
      return res.data;
    },
    [firebaseUser],
  );

  return { overview, loading, errorCode, errorMessage, refresh, recompute };
}
