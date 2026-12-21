// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  GeographicDataQualityResponseDto,
  GeographicUnmappedItemDto,
} from '../../shared/geographic-intelligence.ts';
import { GeographicAssetDrawer } from '../../src/features/geographic-intelligence/GeographicAssetDrawer.tsx';
import { GeographicDataQualityPanel } from '../../src/features/geographic-intelligence/GeographicDataQualityPanel.tsx';
import { MapLayerControls } from '../../src/features/geographic-intelligence/MapLayerControls.tsx';
import { UnmappedRecordsPanel } from '../../src/features/geographic-intelligence/UnmappedRecordsPanel.tsx';
import { DEFAULT_LAYER_VISIBILITY } from '../../src/features/geographic-intelligence/useGeographicIntelligence.ts';
import { getMessages } from '../../src/i18n/index.ts';

afterEach(() => {
  cleanup();
});

describe('Stage 9 Geographic Intelligence UI components (jsdom — non-visual verification)', () => {
  it('renders MapLayerControls toggles and legend distinguishing confirmed/suspected/schematic', () => {
    const t = getMessages('en');
    const onToggleLayer = vi.fn();
    const onChangeOverlayMetric = vi.fn();

    render(
      <MapLayerControls
        layers={DEFAULT_LAYER_VISIBILITY}
        overlayMetric="NRW_PCT"
        canReadLeakage
        canReadWaterBalance
        counts={{ districts: 4, zones: 5, pipelines: 15, assets: 10, meters: 15, hotspots: 4 }}
        t={t}
        onToggleLayer={onToggleLayer}
        onChangeOverlayMetric={onChangeOverlayMetric}
      />,
    );

    expect(screen.getByText(t.geographicIntelligence.legend.confirmedLeak)).toBeTruthy();
    expect(screen.getByText(t.geographicIntelligence.legend.schematicBoundary)).toBeTruthy();
    const pipelinesCheckbox = screen.getByLabelText(new RegExp(t.geographicIntelligence.layers.pipelines));
    fireEvent.click(pipelinesCheckbox);
    expect(onToggleLayer).toHaveBeenCalledWith('pipelines');
  });

  it('renders GeographicDataQualityPanel summary KPIs and localized issue codes', () => {
    const t = getMessages('en');
    const dataQuality: GeographicDataQualityResponseDto = {
      spatialEngine: {
        mode: 'FALLBACK_GEOJSON',
        postgisInstalled: false,
        postgisVersion: null,
        srid: 4326,
      },
      summary: {
        totalChecked: 34,
        validCount: 29,
        warningCount: 4,
        invalidCount: 1,
        missingDistrictBoundaries: 4,
        missingZoneBoundaries: 0,
        missingPipelineGeometries: 0,
        missingPostgisGeomCount: 34,
        unmappedAnomaliesCount: 1,
        zoneCentroidFallbackCount: 0,
      },
      issues: [
        {
          entityType: 'DISTRICT',
          entityId: 'd1',
          entityCode: 'TN-CHE',
          districtId: 'd1',
          zoneId: null,
          severity: 'WARNING',
          code: 'MISSING_DISTRICT_BOUNDARY',
          detail: 'District has no boundary polygon.',
          dataOrigin: 'SYNTHETIC_DEMO',
        },
      ],
      provenance: {
        dataOrigin: 'SYNTHETIC_DEMO',
        measurementBasis: 'SYNTHETIC_MODEL',
        calculationBasis: 'MEASURED',
        qualityStatus: 'SIMULATED_DEMO',
        originsPresent: ['SYNTHETIC_DEMO'],
        hasSyntheticData: true,
        syntheticWarning: 'Illustrative demo data only.',
      },
    };

    render(<GeographicDataQualityPanel dataQuality={dataQuality} t={t} />);
    expect(screen.getByText('TN-CHE')).toBeTruthy();
    expect(screen.getByText(t.geographicIntelligence.qualityCodes.MISSING_DISTRICT_BOUNDARY)).toBeTruthy();
  });

  it('renders UnmappedRecordsPanel with Tamil localization', () => {
    const t = getMessages('ta');
    const items: GeographicUnmappedItemDto[] = [
      {
        entityType: 'LEAKAGE_HOTSPOT',
        entityId: 'anom-1',
        entityCode: 'ANOM-TRY-01',
        nameEn: 'Night flow spike',
        nameTa: 'இரவு ஓட்ட உயர்வு',
        districtId: 'd-try',
        zoneId: 'z-try',
        reasonCode: 'UNMAPPED_HOTSPOT',
        reasonDetail: 'No anchor coordinates available.',
        dataOrigin: 'SYNTHETIC_DEMO',
      },
    ];

    render(<UnmappedRecordsPanel items={items} locale="ta" t={t} />);
    expect(screen.getByText('ANOM-TRY-01')).toBeTruthy();
    expect(screen.getByText('இரவு ஓட்ட உயர்வு')).toBeTruthy();
    expect(screen.getByText(t.geographicIntelligence.qualityCodes.UNMAPPED_HOTSPOT)).toBeTruthy();
  });

  it('renders read-only GeographicAssetDrawer with provenance and zero maintenance mutation buttons', () => {
    const t = getMessages('en');
    render(
      <GeographicAssetDrawer
        selected={{
          kind: 'zone',
          data: {
            id: 'z1',
            code: 'DMA-CHE-01',
            nameEn: 'Royapuram North',
            nameTa: 'ராயபுரம் வடக்கு',
            districtId: 'd1',
            districtCode: 'TN-CHE',
            districtNameEn: 'Chennai',
            districtNameTa: 'சென்னை',
            adminUnitId: 'adm1',
            areaSqkm: 4.5,
            estimatedPopulation: 45000,
            estimatedConnections: 3200,
            meteredConnections: 2400,
            targetSupplyMld: 6.5,
            centerLat: 13.11,
            centerLng: 80.29,
            boundaryGeojson: null,
            geometryStatus: 'VALID',
            isSchematicBoundary: true,
            isActive: true,
            hasPostgisGeom: false,
            dataOrigin: 'SYNTHETIC_DEMO',
          },
        }}
        locale="en"
        t={t}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByText('Royapuram North')).toBeTruthy();
    expect(screen.getByText(t.geographicIntelligence.drawer.schematicTag)).toBeTruthy();
    expect(screen.getByText('SYNTHETIC_DEMO')).toBeTruthy();
    // Ensure zero Stage 10 repair/assignment controls leaked in
    expect(screen.queryByRole('button', { name: /assign|repair|dispatch/i })).toBeNull();
  });
});
