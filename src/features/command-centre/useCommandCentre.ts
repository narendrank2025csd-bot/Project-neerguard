import { useCallback, useEffect, useState } from 'react';
import type {
  CommandCentreDistrictOptionDto,
  CommandCentreOverviewDto,
} from '../../../shared/command-centre.ts';
import type { DataOrigin } from '../../../shared/enums.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export interface CommandCentreFilterState {
  startDate: string;
  endDate: string;
  districtId: string; // '' means all authorized districts
  dataOrigin: DataOrigin | ''; // '' means all origins
}

export interface CommandCentreState {
  districts: readonly CommandCentreDistrictOptionDto[];
  overview: CommandCentreOverviewDto | null;
  loading: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  refresh: () => void;
}

function buildOverviewQueryString(filters: CommandCentreFilterState): string {
  const params = new URLSearchParams();
  if (filters.startDate) {
    params.set('startDate', filters.startDate);
  }
  if (filters.endDate) {
    params.set('endDate', filters.endDate);
  }
  if (filters.districtId) {
    params.set('districtId', filters.districtId);
  }
  if (filters.dataOrigin) {
    params.set('dataOrigin', filters.dataOrigin);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useCommandCentre(filters: CommandCentreFilterState): CommandCentreState {
  const { firebaseUser } = useAuth();
  const [districts, setDistricts] = useState<readonly CommandCentreDistrictOptionDto[]>([]);
  const [overview, setOverview] = useState<CommandCentreOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const refresh = useCallback(() => {
    setRefreshToken((prev) => prev + 1);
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
        const queryString = buildOverviewQueryString(filters);

        const [districtsRes, overviewRes] = await Promise.all([
          apiRequest<CommandCentreDistrictOptionDto[]>('/api/v1/command-centre/districts', {
            method: 'GET',
            idToken,
          }),
          apiRequest<CommandCentreOverviewDto>(`/api/v1/command-centre/overview${queryString}`, {
            method: 'GET',
            idToken,
          }),
        ]);

        if (!active) {
          return;
        }
        setDistricts(districtsRes.data);
        setOverview(overviewRes.data);
      } catch (error) {
        if (!active) {
          return;
        }
        if (error instanceof ApiClientError) {
          setErrorCode(error.code);
          setErrorMessage(error.message);
        } else {
          setErrorCode('NETWORK_ERROR');
          setErrorMessage(error instanceof Error ? error.message : 'Network error');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [firebaseUser, filters.startDate, filters.endDate, filters.districtId, filters.dataOrigin, refreshToken]);

  return { districts, overview, loading, errorCode, errorMessage, refresh };
}
