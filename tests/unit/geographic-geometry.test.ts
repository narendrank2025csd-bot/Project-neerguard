import { describe, expect, it } from 'vitest';
import {
  bboxesIntersect,
  lineStringMidpoint,
  parseBoundingBox,
  pointInBbox,
  resolveHotspotAnchor,
  validateGeoJsonGeometry,
} from '../../shared/geographic-intelligence.ts';

describe('Stage 9 geographic geometry validators & spatial helpers', () => {
  it('validates RFC 7946 Polygon with closed ring inside Tamil Nadu bounds', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'Polygon',
        coordinates: [
          [
            [80.2, 13.0],
            [80.3, 13.0],
            [80.3, 13.1],
            [80.2, 13.1],
            [80.2, 13.0],
          ],
        ],
      },
      ['Polygon'],
    );
    expect(res.valid).toBe(true);
    expect(res.geometry?.type).toBe('Polygon');
    expect(res.issues).toEqual([]);
    expect(res.bbox).toEqual({
      minLng: 80.2,
      minLat: 13.0,
      maxLng: 80.3,
      maxLat: 13.1,
    });
  });

  it('rejects unclosed Polygon rings', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'Polygon',
        coordinates: [
          [
            [80.2, 13.0],
            [80.3, 13.0],
            [80.3, 13.1],
            [80.2, 13.1],
          ],
        ],
      },
      ['Polygon'],
    );
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'UNCLOSED_RING')).toBe(true);
  });

  it('rejects legacy RFC-noncompliant crs property', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'LineString',
        crs: { type: 'name', properties: { name: 'EPSG:3857' } },
        coordinates: [
          [80.2, 13.0],
          [80.25, 13.05],
        ],
      },
      ['LineString'],
    );
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'UNSUPPORTED_CRS')).toBe(true);
  });

  it('validates LineString requiring at least 2 distinct points', () => {
    const samePoint = validateGeoJsonGeometry(
      {
        type: 'LineString',
        coordinates: [
          [80.2, 13.0],
          [80.2, 13.0],
        ],
      },
      ['LineString'],
    );
    expect(samePoint.valid).toBe(false);
    expect(samePoint.issues.some((i) => i.code === 'INSUFFICIENT_COORDINATES')).toBe(true);

    const valid = validateGeoJsonGeometry(
      {
        type: 'LineString',
        coordinates: [
          [80.2, 13.0],
          [80.22, 13.02],
        ],
      },
      ['LineString'],
    );
    expect(valid.valid).toBe(true);
  });

  it('warns on coordinates outside Tamil Nadu bounds while keeping valid WGS84', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'Point',
        coordinates: [72.8777, 19.076], // Mumbai
      },
      ['Point'],
    );
    expect(res.valid).toBe(true);
    expect(res.issues.some((i) => i.code === 'OUT_OF_TN_BOUNDS' && i.severity === 'WARNING')).toBe(
      true,
    );
  });

  it('rejects coordinates outside WGS84 range (e.g. swapped lat/lng)', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'Point',
        coordinates: [13.08, 95.5], // invalid latitude > 90
      },
      ['Point'],
    );
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'OUT_OF_WGS84_RANGE')).toBe(true);
  });

  it('validates MultiPolygon geometries', () => {
    const res = validateGeoJsonGeometry(
      {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [78.0, 10.0],
              [78.1, 10.0],
              [78.1, 10.1],
              [78.0, 10.1],
              [78.0, 10.0],
            ],
          ],
        ],
      },
      ['Polygon', 'MultiPolygon'],
    );
    expect(res.valid).toBe(true);
    expect(res.geometry?.type).toBe('MultiPolygon');
  });

  it('parses valid bounding boxes and enforces 12-degree span cap', () => {
    expect(parseBoundingBox('76.0,8.0,80.5,13.5')).toEqual({
      minLng: 76.0,
      minLat: 8.0,
      maxLng: 80.5,
      maxLat: 13.5,
    });
    // Inverted box
    expect(parseBoundingBox('80.5,13.5,76.0,8.0')).toBeNull();
    // Span > 12 deg
    expect(parseBoundingBox('60.0,8.0,80.0,13.0')).toBeNull();
    // Malformed
    expect(parseBoundingBox('76,8,80')).toBeNull();
  });

  it('computes bbox intersections, point membership, and LineString midpoint', () => {
    const a = { minLng: 80.0, minLat: 12.8, maxLng: 80.5, maxLat: 13.2 };
    const b = { minLng: 80.2, minLat: 13.0, maxLng: 80.6, maxLat: 13.4 };
    const c = { minLng: 77.0, minLat: 9.0, maxLng: 77.5, maxLat: 9.5 };

    expect(bboxesIntersect(a, b)).toBe(true);
    expect(bboxesIntersect(a, c)).toBe(false);
    expect(pointInBbox(80.25, 13.05, a)).toBe(true);
    expect(pointInBbox(79.0, 13.05, a)).toBe(false);

    const mid = lineStringMidpoint({
      type: 'LineString',
      coordinates: [
        [80.0, 13.0],
        [80.0, 13.2],
        [80.2, 13.2],
      ],
    });
    expect(mid[0]).toBeCloseTo(80.0, 5);
    expect(mid[1]).toBeCloseTo(13.2, 5);
  });

  it('resolves hotspot anchor strictly as PIPELINE_SEGMENT -> FLOW_METER -> ZONE_CENTROID -> unmapped', () => {
    const pipe = {
      type: 'LineString' as const,
      coordinates: [
        [80.2, 13.0],
        [80.24, 13.04],
      ] as [number, number][],
    };

    const byPipe = resolveHotspotAnchor({
      pipelineGeometry: pipe,
      meterPoint: [80.21, 13.01],
      zoneCenter: [80.22, 13.02],
    });
    expect(byPipe.mapped).toBe(true);
    expect(byPipe.locationPrecision).toBe('PIPELINE_SEGMENT');
    expect(byPipe.anchorPoint?.[0]).toBeCloseTo(80.22, 5);

    const byMeter = resolveHotspotAnchor({
      pipelineGeometry: null,
      meterPoint: [80.21, 13.01],
      zoneCenter: [80.22, 13.02],
    });
    expect(byMeter.mapped).toBe(true);
    expect(byMeter.locationPrecision).toBe('FLOW_METER');

    const byCentroid = resolveHotspotAnchor({
      pipelineGeometry: null,
      meterPoint: null,
      zoneCenter: [80.22, 13.02],
    });
    expect(byCentroid.mapped).toBe(true);
    expect(byCentroid.locationPrecision).toBe('ZONE_CENTROID');

    const unmapped = resolveHotspotAnchor({
      pipelineGeometry: null,
      meterPoint: null,
      zoneCenter: null,
    });
    expect(unmapped.mapped).toBe(false);
    expect(unmapped.anchorPoint).toBeNull();
    expect(unmapped.unmappedReason).toBeTruthy();
  });
});
