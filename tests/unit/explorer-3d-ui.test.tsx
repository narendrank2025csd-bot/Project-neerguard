// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicExplorerOverviewDto } from '../../shared/gis-explorer.ts';
import {
  EXPLORER_LAYER_INVENTORY,
  EXPLORER_REQUIRED_ATTRIBUTIONS,
  TN_DISTRICT_NAV_ANCHORS,
} from '../../shared/gis-explorer.ts';
import { getAllAdminDistricts, getDistrictLocalBodyCounts } from '../../shared/tn-admin-directory.ts';
import { getMessages } from '../../src/i18n/index.ts';

vi.mock('maplibre-gl', () => {
  class MockMap {
    on = vi.fn();
    addControl = vi.fn();
    addSource = vi.fn();
    getSource = vi.fn(() => null);
    addLayer = vi.fn();
    getLayer = vi.fn(() => null);
    setLayoutProperty = vi.fn();
    setTerrain = vi.fn();
    setStyle = vi.fn();
    getStyle = vi.fn(() => ({ sources: {}, layers: [] }));
    getCenter = vi.fn(() => ({ lat: 11.12, lng: 78.65 }));
    getZoom = vi.fn(() => 6.45);
    getPitch = vi.fn(() => 46);
    getBearing = vi.fn(() => -8);
    flyTo = vi.fn();
    easeTo = vi.fn();
    resize = vi.fn();
    remove = vi.fn();
  }
  class MockControl {}
  class MockMarker {
    setLngLat() { return this; }
    setPopup() { return this; }
    addTo() { return this; }
    remove() {}
  }
  class MockPopup {
    setDOMContent() { return this; }
  }
  return {
    Map: MockMap,
    NavigationControl: MockControl,
    FullscreenControl: MockControl,
    ScaleControl: MockControl,
    AttributionControl: MockControl,
    Marker: MockMarker,
    Popup: MockPopup,
  };
});

import { Neerguard3DExplorerView } from '../../src/features/explorer-3d/Neerguard3DExplorerView.tsx';

function makeExplorerPayload(): PublicExplorerOverviewDto {
  return {
    persistenceMode: 'UNCONFIGURED',
    dataOrigin: 'SYSTEM',
    totalDistricts: 38,
    verifiedLocalBodies: 62,
    mappedInfrastructureCount: 0,
    syntheticMarkersIncluded: false,
    districts: getAllAdminDistricts().map((d) => {
      const c = getDistrictLocalBodyCounts(d.code);
      return {
        code: d.code,
        nameEn: d.nameEn,
        nameTa: d.nameTa,
        urbanLocalBodiesCount: c.urban,
        ruralLocalBodiesCount: c.rural,
        navAnchor: TN_DISTRICT_NAV_ANCHORS[d.code] ?? null,
        navAnchorNote: 'APPROX_CITY_HQ_NAV_ONLY',
        boundaryPolygonStatus: 'PENDING_OFFICIAL_IMPORT',
      };
    }),
    infrastructureMarkers: [],
    layerStatuses: EXPLORER_LAYER_INVENTORY,
    requiredAttributions: EXPLORER_REQUIRED_ATTRIBUTIONS,
    notice: {
      code: 'OPEN_BASEMAP_ONLY_DB_UNCONFIGURED',
      boundaryDisclaimerEn: 'Authoritative polygons are pending official import.',
      boundaryDisclaimerTa: 'அதிகாரப்பூர்வ எல்லை வரைபடங்கள் நிலுவையில் உள்ளன.',
    },
  };
}

describe('Neerguard3DExplorerView UI', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          data: makeExplorerPayload(),
          meta: { requestId: 'test', generatedAt: new Date().toISOString(), dataOrigin: 'SYSTEM' },
        }),
      }),
    );
  });

  it('renders English controls, WebGL fallback in jsdom, attribution, all 38 districts, and honest notices', async () => {
    render(<Neerguard3DExplorerView locale="en" t={getMessages('en')} />);

    await waitFor(() => {
      expect(screen.getByText('NEERGUARD 3D Explorer')).toBeTruthy();
    });

    // Honest official-data-pending notice & attribution (zero developer/DB jargon)
    expect(screen.getByText(/Interactive Map & Terrain Active/i)).toBeTruthy();
    expect(screen.getByText(/AWS Open Data \/ Tilezen/i)).toBeTruthy();

    // jsdom lacks WebGL so fallback message renders cleanly instead of crashing
    expect(screen.getByText('3D WebGL View Unavailable')).toBeTruthy();

    // District search filters 38 districts
    expect(screen.getByText('38 / 38')).toBeTruthy();
    const search = screen.getByPlaceholderText('Search district name or code…');
    fireEvent.change(search, { target: { value: 'Madurai' } });
    expect(screen.getByText('1 / 38')).toBeTruthy();

    // Selecting Madurai updates the feature detail panel
    fireEvent.click(screen.getByRole('button', { name: /TN-MDU/i }));
    expect(screen.getAllByText('TN-MDU').length).toBeGreaterThan(0);
    expect(screen.getByText(/Authoritative TNGIS/i)).toBeTruthy();

    // Toggle GIS Data Sources inventory table
    fireEvent.click(screen.getByText('GIS Data Sources'));
    expect(screen.getByText('GIS Resource Inventory & Availability')).toBeTruthy();
    expect(screen.getAllByText('Verified Live').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending Verification').length).toBeGreaterThan(0);
  });

  it('renders localized Tamil UI cleanly', async () => {
    render(<Neerguard3DExplorerView locale="ta" t={getMessages('ta')} />);

    await waitFor(() => {
      expect(screen.getByText('நீர்கார்ட் 3D வரைபடம்')).toBeTruthy();
    });

    expect(screen.getByText('அனைத்து 38 மாவட்டங்கள்')).toBeTruthy();
    expect(screen.getByText('GIS தரவு மூலங்கள்')).toBeTruthy();
  });
});
