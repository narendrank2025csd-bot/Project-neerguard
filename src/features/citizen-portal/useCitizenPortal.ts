import { useCallback, useEffect, useState } from 'react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type {
  CitizenComplaintDto,
  CreateCitizenComplaintInput,
  PublicAnnouncementDto,
  PublicDistrictWaterDto,
  PublicWaterOverviewDto,
} from '../../../shared/citizen-portal.ts';

export type CitizenPortalTab =
  | 'home'
  | 'explorer_3d'
  | 'water_info'
  | 'data_sources'
  | 'report'
  | 'track'
  | 'announcements';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && body.error?.message
        ? String(body.error.message)
        : `HTTP ${response.status}`;
    const code =
      body && typeof body === 'object' && 'error' in body && body.error?.code
        ? String(body.error.code)
        : 'REQUEST_FAILED';
    const err = new Error(message) as Error & { code?: string };
    err.code = code;
    throw err;
  }

  return (body as ApiSuccessResponse<T>).data;
}

export function useCitizenPortal() {
  const [overview, setOverview] = useState<PublicWaterOverviewDto | null>(null);
  const [districts, setDistricts] = useState<PublicDistrictWaterDto[]>([]);
  const [announcements, setAnnouncements] = useState<PublicAnnouncementDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, dists, anns] = await Promise.all([
        fetchJson<PublicWaterOverviewDto>('/api/v1/public/overview'),
        fetchJson<PublicDistrictWaterDto[]>('/api/v1/public/districts'),
        fetchJson<PublicAnnouncementDto[]>('/api/v1/public/announcements'),
      ]);
      setOverview(ov);
      setDistricts(dists);
      setAnnouncements(anns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load public water data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const submitComplaint = useCallback(
    async (input: CreateCitizenComplaintInput): Promise<CitizenComplaintDto> => {
      const created = await fetchJson<CitizenComplaintDto>('/api/v1/public/complaints', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      // Refresh aggregate counts & district open report badges after submission
      void loadAll();
      return created;
    },
    [loadAll],
  );

  const trackComplaint = useCallback(async (reference: string): Promise<CitizenComplaintDto | null> => {
    try {
      return await fetchJson<CitizenComplaintDto>(
        `/api/v1/public/complaints/${encodeURIComponent(reference.trim())}`,
      );
    } catch (err) {
      if ((err as { code?: string }).code === 'COMPLAINT_NOT_FOUND') {
        return null;
      }
      throw err;
    }
  }, []);

  return {
    overview,
    districts,
    announcements,
    loading,
    error,
    refresh: loadAll,
    submitComplaint,
    trackComplaint,
  };
}
