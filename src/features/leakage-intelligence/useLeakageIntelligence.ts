import { useCallback, useEffect, useState } from 'react';
import type {
  AnomalyStatus,
  DataOrigin,
  SeverityLevel,
} from '../../../shared/enums.ts';
import type {
  EscalateCaseRequest,
  IngestSignalsRequest,
  IngestSignalsResponseDto,
  LeakageCaseDossierDto,
  LeakageOverviewDto,
  LeakageQueueResponseDto,
  LeakageSortField,
  OverturnConfirmationRequest,
  ReaffirmConfirmationRequest,
  RecomputePriorityRequest,
  RecomputePriorityResponseDto,
  ReconcileConflictsResponseDto,
  SortOrder,
  TriageCaseRequest,
  UpdateAssessmentsRequest,
} from '../../../shared/leakage-intelligence.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export interface LeakageFilterState {
  zoneId: string;
  dataOrigin: DataOrigin | '';
  status: AnomalyStatus | '';
  priorityBand: SeverityLevel | '';
  search: string;
  confirmedOnly: boolean;
  hasConflictOnly: boolean;
  sortBy: LeakageSortField;
  sortOrder: SortOrder;
  page: number;
  pageSize: number;
}

export const DEFAULT_LEAKAGE_FILTERS: LeakageFilterState = {
  zoneId: '',
  dataOrigin: '',
  status: '',
  priorityBand: '',
  search: '',
  confirmedOnly: false,
  hasConflictOnly: false,
  sortBy: 'priorityScore',
  sortOrder: 'desc',
  page: 1,
  pageSize: 25,
};

function buildQuery(filters: LeakageFilterState, includePagination: boolean): string {
  const params = new URLSearchParams();
  if (filters.zoneId) params.set('zoneId', filters.zoneId);
  if (filters.dataOrigin) params.set('dataOrigin', filters.dataOrigin);
  if (filters.status) params.set('status', filters.status);
  if (filters.priorityBand) params.set('priorityBand', filters.priorityBand);
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.confirmedOnly) params.set('confirmedOnly', 'true');
  if (filters.hasConflictOnly) params.set('hasConflictOnly', 'true');
  if (includePagination) {
    params.set('sortBy', filters.sortBy);
    params.set('sortOrder', filters.sortOrder);
    params.set('page', String(filters.page));
    params.set('pageSize', String(filters.pageSize));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useLeakageIntelligence(filters: LeakageFilterState) {
  const { firebaseUser } = useAuth();
  const [overview, setOverview] = useState<LeakageOverviewDto | null>(null);
  const [queue, setQueue] = useState<LeakageQueueResponseDto | null>(null);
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
        const [ovRes, qRes] = await Promise.all([
          apiRequest<LeakageOverviewDto>(
            `/api/v1/leakage/overview${buildQuery(filters, false)}`,
            { method: 'GET', idToken },
          ),
          apiRequest<LeakageQueueResponseDto>(
            `/api/v1/leakage/cases${buildQuery(filters, true)}`,
            { method: 'GET', idToken },
          ),
        ]);
        if (!active) return;
        setOverview(ovRes.data);
        setQueue(qRes.data);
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
  }, [
    firebaseUser,
    filters.zoneId,
    filters.dataOrigin,
    filters.status,
    filters.priorityBand,
    filters.search,
    filters.confirmedOnly,
    filters.hasConflictOnly,
    filters.sortBy,
    filters.sortOrder,
    filters.page,
    filters.pageSize,
    refreshTick,
  ]);

  const withToken = useCallback(
    async <T,>(path: string, method: 'GET' | 'POST' | 'PUT', body?: unknown): Promise<T> => {
      if (!firebaseUser) throw new Error('Authentication required');
      const idToken = await firebaseUser.getIdToken();
      const res = await apiRequest<T>(path, {
        method,
        idToken,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      return res.data;
    },
    [firebaseUser],
  );

  const loadDossier = useCallback(
    (caseId: string) => withToken<LeakageCaseDossierDto>(`/api/v1/leakage/cases/${caseId}`, 'GET'),
    [withToken],
  );

  const ingestSignals = useCallback(
    (input: IngestSignalsRequest) =>
      withToken<IngestSignalsResponseDto>('/api/v1/leakage/ingest-signals', 'POST', input),
    [withToken],
  );

  const recomputePriority = useCallback(
    (input: RecomputePriorityRequest = {}) =>
      withToken<RecomputePriorityResponseDto>('/api/v1/leakage/recompute-priority', 'POST', input),
    [withToken],
  );

  const reconcileConflicts = useCallback(
    (anomalyId?: string) =>
      withToken<ReconcileConflictsResponseDto>(
        '/api/v1/leakage/reconcile-conflicts',
        'POST',
        anomalyId ? { anomalyId } : {},
      ),
    [withToken],
  );

  const triageCase = useCallback(
    (caseId: string, input: TriageCaseRequest) =>
      withToken<LeakageCaseDossierDto>(`/api/v1/leakage/cases/${caseId}/triage`, 'POST', input),
    [withToken],
  );

  const updateAssessments = useCallback(
    (caseId: string, input: UpdateAssessmentsRequest) =>
      withToken<LeakageCaseDossierDto>(`/api/v1/leakage/cases/${caseId}/assessments`, 'PUT', input),
    [withToken],
  );

  const escalateCase = useCallback(
    (caseId: string, input: EscalateCaseRequest) =>
      withToken<LeakageCaseDossierDto>(`/api/v1/leakage/cases/${caseId}/escalate`, 'POST', input),
    [withToken],
  );

  const reaffirmConfirmation = useCallback(
    (caseId: string, input: ReaffirmConfirmationRequest) =>
      withToken<LeakageCaseDossierDto>(
        `/api/v1/leakage/cases/${caseId}/reaffirm-confirmation`,
        'POST',
        input,
      ),
    [withToken],
  );

  const overturnConfirmation = useCallback(
    (caseId: string, input: OverturnConfirmationRequest) =>
      withToken<LeakageCaseDossierDto>(
        `/api/v1/leakage/cases/${caseId}/overturn-confirmation`,
        'POST',
        input,
      ),
    [withToken],
  );

  return {
    overview,
    queue,
    loading,
    errorCode,
    errorMessage,
    refresh,
    loadDossier,
    ingestSignals,
    recomputePriority,
    reconcileConflicts,
    triageCase,
    updateAssessments,
    escalateCase,
    reaffirmConfirmation,
    overturnConfirmation,
  };
}
