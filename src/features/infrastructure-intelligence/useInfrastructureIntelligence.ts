import { useCallback, useEffect, useState } from 'react';
import type {
  CreateInfrastructureAssetInput,
  FacilityMonitoringDto,
  InfrastructureAssetDto,
  InfrastructureCategory,
  InfrastructureDataSource,
  InfrastructureHealthStatus,
  InfrastructureMapFeatureDto,
  InfrastructureOverviewDto,
  LinkIncidentAssetInput,
  RecordInfrastructureInspectionInput,
  RecordInfrastructureMaintenanceInput,
  RecordReservoirObservationInput,
  ReservoirSummaryDto,
  UpdateInfrastructureAssetInput,
  UpdateInfrastructureStatusInput,
} from '../../../shared/infrastructure-intelligence.ts';
import type {
  DistrictWaterResourceSummaryDto,
  PublicationOverviewDto,
  PublishRecordInput,
  RecordWaterMeasurementInput,
  ToggleResourceActiveInput,
  UnpublishRecordInput,
  VerificationQueueItemDto,
  VerifyRecordInput,
  WaterResourceObservationDto,
} from '../../../shared/water-resources.ts';
import { ApiClientError, apiRequest } from '../../lib/api-client.ts';
import { useAuth } from '../auth/auth-context.tsx';

export interface InfrastructureFilterState {
  search: string;
  category: InfrastructureCategory | '';
  districtCode: string;
  conditionStatus: InfrastructureHealthStatus | '';
  dataSource: InfrastructureDataSource | '';
}

export const DEFAULT_INFRASTRUCTURE_FILTERS: InfrastructureFilterState = {
  search: '',
  category: '',
  districtCode: '',
  conditionStatus: '',
  dataSource: '',
};

function buildQuery(filters: InfrastructureFilterState): string {
  const params = new URLSearchParams();
  if (filters.search.trim()) params.set('search', filters.search.trim());
  if (filters.category) params.set('category', filters.category);
  if (filters.districtCode) params.set('districtCode', filters.districtCode);
  if (filters.conditionStatus) params.set('conditionStatus', filters.conditionStatus);
  if (filters.dataSource) params.set('dataSource', filters.dataSource);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useInfrastructureIntelligence(filters: InfrastructureFilterState) {
  const { firebaseUser } = useAuth();
  const [overview, setOverview] = useState<InfrastructureOverviewDto | null>(null);
  const [assets, setAssets] = useState<readonly InfrastructureAssetDto[]>([]);
  const [mapFeatures, setMapFeatures] = useState<readonly InfrastructureMapFeatureDto[]>([]);
  const [reservoirs, setReservoirs] = useState<readonly ReservoirSummaryDto[]>([]);
  const [facilities, setFacilities] = useState<FacilityMonitoringDto | null>(null);
  const [districtSummary, setDistrictSummary] = useState<
    readonly DistrictWaterResourceSummaryDto[]
  >([]);
  const [verificationQueue, setVerificationQueue] = useState<readonly VerificationQueueItemDto[]>(
    [],
  );
  const [publicationOverview, setPublicationOverview] = useState<PublicationOverviewDto | null>(
    null,
  );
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
        const districtQs = filters.districtCode
          ? `?districtCode=${encodeURIComponent(filters.districtCode)}`
          : '';

        const [overviewRes, assetsRes, mapRes, resRes, facRes, distRes, verRes, pubRes] =
          await Promise.all([
            apiRequest<InfrastructureOverviewDto>('/api/v1/infrastructure/overview', {
              method: 'GET',
              idToken,
            }),
            apiRequest<InfrastructureAssetDto[]>(`/api/v1/infrastructure/assets${qs}`, {
              method: 'GET',
              idToken,
            }),
            apiRequest<InfrastructureMapFeatureDto[]>(`/api/v1/infrastructure/map-features${qs}`, {
              method: 'GET',
              idToken,
            }),
            apiRequest<ReservoirSummaryDto[]>(`/api/v1/infrastructure/reservoirs${districtQs}`, {
              method: 'GET',
              idToken,
            }),
            apiRequest<FacilityMonitoringDto>(`/api/v1/infrastructure/facilities${districtQs}`, {
              method: 'GET',
              idToken,
            }),
            apiRequest<DistrictWaterResourceSummaryDto[]>(
              '/api/v1/infrastructure/districts/summary',
              { method: 'GET', idToken },
            ),
            apiRequest<VerificationQueueItemDto[]>('/api/v1/infrastructure/verification-queue', {
              method: 'GET',
              idToken,
            }),
            apiRequest<PublicationOverviewDto>('/api/v1/infrastructure/publication-overview', {
              method: 'GET',
              idToken,
            }),
          ]);

        if (!active) return;
        setOverview(overviewRes.data);
        setAssets(assetsRes.data);
        setMapFeatures(mapRes.data);
        setReservoirs(resRes.data);
        setFacilities(facRes.data);
        setDistrictSummary(distRes.data);
        setVerificationQueue(verRes.data);
        setPublicationOverview(pubRes.data);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiClientError) {
          setErrorCode(err.code);
          setErrorMessage(err.message);
        } else {
          setErrorCode('LOAD_FAILED');
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load infrastructure data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [firebaseUser, filters, refreshToken]);

  const getToken = useCallback(async () => {
    if (!firebaseUser) {
      throw new ApiClientError(401, 'UNAUTHENTICATED', 'Sign in is required.');
    }
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  const createAsset = useCallback(
    async (input: CreateInfrastructureAssetInput) => {
      const idToken = await getToken();
      const created = await apiRequest<InfrastructureAssetDto>('/api/v1/infrastructure/assets', {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return created.data;
    },
    [getToken, refresh],
  );

  const updateAsset = useCallback(
    async (assetRef: string, input: UpdateInfrastructureAssetInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}`,
        {
          method: 'PATCH',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const updateStatus = useCallback(
    async (assetRef: string, input: UpdateInfrastructureStatusInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/status`,
        {
          method: 'POST',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const recordInspection = useCallback(
    async (assetRef: string, input: RecordInfrastructureInspectionInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/inspections`,
        {
          method: 'POST',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const recordMaintenance = useCallback(
    async (assetRef: string, input: RecordInfrastructureMaintenanceInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/maintenance`,
        {
          method: 'POST',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const recordReservoirObservation = useCallback(
    async (assetRef: string, input: RecordReservoirObservationInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/reservoir-observations`,
        {
          method: 'POST',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const linkIncident = useCallback(
    async (assetRef: string, input: LinkIncidentAssetInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/links`,
        {
          method: 'POST',
          body: input,
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const unlinkIncident = useCallback(
    async (assetRef: string, linkId: string) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/links/${encodeURIComponent(linkId)}`,
        {
          method: 'DELETE',
          idToken,
        },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const setAssetActive = useCallback(
    async (assetRef: string, input: ToggleResourceActiveInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/active`,
        { method: 'POST', body: input, idToken },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const verifyAsset = useCallback(
    async (assetRef: string, input: VerifyRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/verify`,
        { method: 'POST', body: input, idToken },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const publishAsset = useCallback(
    async (assetRef: string, input: PublishRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/publish`,
        { method: 'POST', body: input, idToken },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const unpublishAsset = useCallback(
    async (assetRef: string, input: UnpublishRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<InfrastructureAssetDto>(
        `/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/unpublish`,
        { method: 'POST', body: input, idToken },
      );
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const recordWaterObservation = useCallback(
    async (assetRef: string, input: RecordWaterMeasurementInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<{
        asset: InfrastructureAssetDto;
        observation: WaterResourceObservationDto;
      }>(`/api/v1/infrastructure/assets/${encodeURIComponent(assetRef)}/observations`, {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const verifyWaterObservation = useCallback(
    async (observationId: string, input: VerifyRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<{
        asset: InfrastructureAssetDto;
        observation: WaterResourceObservationDto;
      }>(`/api/v1/infrastructure/observations/${encodeURIComponent(observationId)}/verify`, {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const publishWaterObservation = useCallback(
    async (observationId: string, input: PublishRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<{
        asset: InfrastructureAssetDto;
        observation: WaterResourceObservationDto;
      }>(`/api/v1/infrastructure/observations/${encodeURIComponent(observationId)}/publish`, {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  const unpublishWaterObservation = useCallback(
    async (observationId: string, input: UnpublishRecordInput) => {
      const idToken = await getToken();
      const updated = await apiRequest<{
        asset: InfrastructureAssetDto;
        observation: WaterResourceObservationDto;
      }>(`/api/v1/infrastructure/observations/${encodeURIComponent(observationId)}/unpublish`, {
        method: 'POST',
        body: input,
        idToken,
      });
      refresh();
      return updated.data;
    },
    [getToken, refresh],
  );

  return {
    overview,
    assets,
    mapFeatures,
    reservoirs,
    facilities,
    districtSummary,
    verificationQueue,
    publicationOverview,
    loading,
    errorCode,
    errorMessage,
    refresh,
    createAsset,
    updateAsset,
    updateStatus,
    setAssetActive,
    verifyAsset,
    publishAsset,
    unpublishAsset,
    recordInspection,
    recordMaintenance,
    recordReservoirObservation,
    recordWaterObservation,
    verifyWaterObservation,
    publishWaterObservation,
    unpublishWaterObservation,
    linkIncident,
    unlinkIncident,
  };
}
