import { useCallback, useEffect, useState } from 'react';
import type { ApiSuccessResponse } from '../../../shared/api.ts';
import type {
  ExplorerBasemapId,
  PublicExplorerOverviewDto,
} from '../../../shared/gis-explorer.ts';

export interface ExplorerLayerState {
  terrain3D: boolean;
  hillshade: boolean;
  buildings3D: boolean;
  riversWaterways: boolean;
  lakesPonds: boolean;
  districtAnchors: boolean;
  reservoirsDams: boolean;
  waterTreatmentPlants: boolean;
  pumpingStations: boolean;
  distributionInfrastructure: boolean;
}

export const DEFAULT_EXPLORER_LAYERS: ExplorerLayerState = {
  terrain3D: true,
  hillshade: true,
  buildings3D: true,
  riversWaterways: true,
  lakesPonds: true,
  districtAnchors: true,
  reservoirsDams: true,
  waterTreatmentPlants: true,
  pumpingStations: true,
  distributionInfrastructure: true,
};

export interface ExplorerCameraCommand {
  id: number;
  center: readonly [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export type SelectedExplorerItem =
  | { kind: 'district'; code: string }
  | { kind: 'marker'; assetRef: string }
  | { kind: 'preset'; id: string };

export function useExplorer3D() {
  const [data, setData] = useState<PublicExplorerOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<ExplorerBasemapId>('liberty');
  const [layers, setLayers] = useState<ExplorerLayerState>(DEFAULT_EXPLORER_LAYERS);
  const [exaggeration, setExaggeration] = useState<number>(1.5);
  const [selected, setSelected] = useState<SelectedExplorerItem | null>(null);
  const [cameraCommand, setCameraCommand] = useState<ExplorerCameraCommand | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/v1/public/explorer', {
        headers: { Accept: 'application/json' },
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const msg =
          body && typeof body === 'object' && 'error' in body && body.error?.message
            ? String(body.error.message)
            : `HTTP ${response.status}`;
        throw new Error(msg);
      }
      setData((body as ApiSuccessResponse<PublicExplorerOverviewDto>).data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load 3D Explorer metadata.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleLayer = useCallback((key: keyof ExplorerLayerState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const disableTerrain3D = useCallback(() => {
    setLayers((prev) => (prev.terrain3D ? { ...prev, terrain3D: false } : prev));
  }, []);

  const flyTo = useCallback(
    (target: { center: readonly [number, number]; zoom: number; pitch: number; bearing: number }) => {
      setCameraCommand({
        id: Date.now() + Math.random(),
        center: target.center,
        zoom: target.zoom,
        pitch: target.pitch,
        bearing: target.bearing,
      });
    },
    [],
  );

  return {
    data,
    loading,
    error,
    refresh: load,
    basemap,
    setBasemap,
    layers,
    toggleLayer,
    disableTerrain3D,
    exaggeration,
    setExaggeration,
    selected,
    setSelected,
    cameraCommand,
    flyTo,
  };
}
