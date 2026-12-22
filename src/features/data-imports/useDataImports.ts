import { useCallback, useEffect, useState } from 'react';
import type {
  DataImportBatchDetailDto,
  DataImportBatchSummaryDto,
  DataImportDatasetCategory,
  DataReadinessSummaryDto,
  UploadDataImportInput,
} from '../../../shared/data-imports.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useOptionalAuth } from '../auth/auth-context.tsx';

function triggerCsvDownload(filename: string, csvText: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function useDataImports() {
  const auth = useOptionalAuth();
  const firebaseUser = auth?.firebaseUser ?? null;

  const [readiness, setReadiness] = useState<DataReadinessSummaryDto | null>(null);
  const [batches, setBatches] = useState<readonly DataImportBatchSummaryDto[]>([]);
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
        const [readinessRes, batchesRes] = await Promise.all([
          apiRequest<DataReadinessSummaryDto>('/api/v1/data-imports/readiness', {
            method: 'GET',
            idToken,
          }),
          apiRequest<DataImportBatchSummaryDto[]>('/api/v1/data-imports/batches', {
            method: 'GET',
            idToken,
          }),
        ]);
        if (!active) return;
        setReadiness(readinessRes.data);
        setBatches(batchesRes.data);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setErrorCode(err.code);
          setErrorMessage(err.message);
        } else {
          setErrorCode('LOAD_FAILED');
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load data imports.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, refreshToken]);

  const getToken = useCallback(async () => {
    if (!firebaseUser) {
      throw new ApiClientError(401, 'UNAUTHENTICATED', 'Sign in is required.');
    }
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  const fetchBatchDetail = useCallback(
    async (importRef: string): Promise<DataImportBatchDetailDto> => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}`,
        { method: 'GET', idToken },
      );
      return res.data;
    },
    [getToken],
  );

  const uploadBatch = useCallback(
    async (input: UploadDataImportInput): Promise<DataImportBatchDetailDto> => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>('/api/v1/data-imports/batches', {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const toggleRow = useCallback(
    async (
      importRef: string,
      rowId: string,
      approvedForImport: boolean,
    ): Promise<DataImportBatchDetailDto> => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/rows/${encodeURIComponent(rowId)}`,
        { method: 'PATCH', body: { approvedForImport }, idToken },
      );
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const submitBatch = useCallback(
    async (importRef: string, expectedVersion: number, notes?: string) => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/submit`,
        { method: 'POST', body: { expectedVersion, notes }, idToken },
      );
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const approveBatch = useCallback(
    async (importRef: string, expectedVersion: number, notes?: string) => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/approve`,
        { method: 'POST', body: { expectedVersion, notes }, idToken },
      );
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const rejectBatch = useCallback(
    async (importRef: string, expectedVersion: number, reason: string) => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/reject`,
        { method: 'POST', body: { expectedVersion, reason }, idToken },
      );
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const executeBatch = useCallback(
    async (importRef: string, expectedVersion: number) => {
      const idToken = await getToken();
      const res = await apiRequest<DataImportBatchDetailDto>(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/execute`,
        { method: 'POST', body: { expectedVersion }, idToken },
      );
      refresh();
      return res.data;
    },
    [getToken, refresh],
  );

  const downloadTemplate = useCallback(
    async (category: DataImportDatasetCategory) => {
      const idToken = await getToken();
      const resp = await fetch(
        `/api/v1/data-imports/templates/${encodeURIComponent(category)}`,
        { headers: { Authorization: `Bearer ${idToken}` } },
      );
      if (!resp.ok) throw new Error('Unable to download CSV template.');
      const text = await resp.text();
      triggerCsvDownload(`neerguard-${category.toLowerCase()}-template.csv`, text);
    },
    [getToken],
  );

  const downloadValidationReport = useCallback(
    async (importRef: string) => {
      const idToken = await getToken();
      const resp = await fetch(
        `/api/v1/data-imports/batches/${encodeURIComponent(importRef)}/report`,
        { headers: { Authorization: `Bearer ${idToken}` } },
      );
      if (!resp.ok) throw new Error('Unable to download validation report.');
      const text = await resp.text();
      triggerCsvDownload(`${importRef}-validation-report.csv`, text);
    },
    [getToken],
  );

  return {
    readiness,
    batches,
    loading,
    errorCode,
    errorMessage,
    refresh,
    fetchBatchDetail,
    uploadBatch,
    toggleRow,
    submitBatch,
    approveBatch,
    rejectBatch,
    executeBatch,
    downloadTemplate,
    downloadValidationReport,
  };
}
