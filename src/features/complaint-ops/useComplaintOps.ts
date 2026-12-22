import { useCallback, useEffect, useState } from 'react';
import type {
  AssignComplaintInput,
  ComplaintCategory,
  ComplaintDepartmentOptionDto,
  ComplaintOpsListDto,
  ComplaintPriority,
  ComplaintStatus,
  InternalComplaintDto,
  RecordCorrectiveActionInput,
  RecordInvestigationInput,
  TransitionComplaintInput,
  VerifyCorrectiveActionInput,
} from '../../../shared/citizen-portal.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export interface ComplaintOpsFilterState {
  search: string;
  districtCode: string;
  category: ComplaintCategory | '';
  status: ComplaintStatus | '';
  priority: ComplaintPriority | '';
  assignedDepartment: string;
  fromDate: string;
  toDate: string;
}

function buildQuery(filters: ComplaintOpsFilterState): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.districtCode) params.set('districtCode', filters.districtCode);
  if (filters.category) params.set('category', filters.category);
  if (filters.status) params.set('status', filters.status);
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.assignedDepartment) params.set('assignedDepartment', filters.assignedDepartment);
  if (filters.fromDate) params.set('fromDate', filters.fromDate);
  if (filters.toDate) params.set('toDate', filters.toDate);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useComplaintOps(filters: ComplaintOpsFilterState) {
  const { firebaseUser } = useAuth();
  const [data, setData] = useState<ComplaintOpsListDto | null>(null);
  const [departments, setDepartments] = useState<readonly ComplaintDepartmentOptionDto[]>([]);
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
        const qs = buildQuery(filters);
        const [listRes, deptsRes] = await Promise.all([
          apiRequest<ComplaintOpsListDto>(`/api/v1/complaints${qs}`, {
            method: 'GET',
            idToken,
          }),
          apiRequest<ComplaintDepartmentOptionDto[]>('/api/v1/complaints/departments', {
            method: 'GET',
            idToken,
          }),
        ]);
        if (!active) return;
        setData(listRes.data);
        setDepartments(deptsRes.data);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setErrorCode(err.code);
          setErrorMessage(err.message);
        } else {
          setErrorCode('NETWORK_ERROR');
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load complaints.');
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
    filters.search,
    filters.districtCode,
    filters.category,
    filters.status,
    filters.priority,
    filters.assignedDepartment,
    filters.fromDate,
    filters.toDate,
    refreshToken,
  ]);

  const mutate = useCallback(
    async (
      path: string,
      body: unknown,
    ): Promise<InternalComplaintDto> => {
      if (!firebaseUser) {
        throw new ApiClientError(401, 'AUTH_REQUIRED', 'Authentication required.');
      }
      const idToken = await firebaseUser.getIdToken();
      const res = await apiRequest<InternalComplaintDto>(path, {
        method: 'POST',
        idToken,
        body,
      });
      refresh();
      return res.data;
    },
    [firebaseUser, refresh],
  );

  const transitionComplaint = useCallback(
    (reference: string, input: TransitionComplaintInput) =>
      mutate(`/api/v1/complaints/${encodeURIComponent(reference)}/transition`, input),
    [mutate],
  );

  const assignComplaint = useCallback(
    (reference: string, input: AssignComplaintInput) =>
      mutate(`/api/v1/complaints/${encodeURIComponent(reference)}/assign`, input),
    [mutate],
  );

  const recordInvestigation = useCallback(
    (reference: string, input: RecordInvestigationInput) =>
      mutate(`/api/v1/complaints/${encodeURIComponent(reference)}/investigations`, input),
    [mutate],
  );

  const recordCorrectiveAction = useCallback(
    (reference: string, input: RecordCorrectiveActionInput) =>
      mutate(`/api/v1/complaints/${encodeURIComponent(reference)}/corrective-actions`, input),
    [mutate],
  );

  const verifyCorrectiveAction = useCallback(
    (reference: string, actionId: string, input: VerifyCorrectiveActionInput) =>
      mutate(
        `/api/v1/complaints/${encodeURIComponent(reference)}/corrective-actions/${encodeURIComponent(actionId)}/verify`,
        input,
      ),
    [mutate],
  );

  return {
    data,
    departments,
    loading,
    errorCode,
    errorMessage,
    refresh,
    transitionComplaint,
    assignComplaint,
    recordInvestigation,
    recordCorrectiveAction,
    verifyCorrectiveAction,
  };
}
