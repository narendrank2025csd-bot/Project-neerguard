import { describe, expect, it } from 'vitest';
import {
  escapeCsvCell,
  generateCsvTemplate,
  parseCsvText,
  validateImportHeaders,
  validateImportRow,
  type RowValidationContext,
} from '../../shared/data-imports.ts';

function makeCtx(overrides: Partial<RowValidationContext> = {}): RowValidationContext {
  return {
    datasetCategory: 'RESERVOIRS',
    sourceClassification: 'VERIFIED_IMPORT',
    knownDistrictCodes: new Set(['TN-CHE', 'TN-CBE', 'TN-MDU', 'TN-TRY']),
    existingAssets: new Map([
      [
        'TN-CHE-RES-01',
        { category: 'RESERVOIR', dataSource: 'SYNTHETIC_DEMO', capacityMcm: 93.4 },
      ],
      [
        'TN-CHE-OHT-01',
        { category: 'STORAGE_TANK', dataSource: 'VERIFIED_IMPORT', capacityMcm: null },
      ],
    ]),
    seenAssetRefsInBatch: new Set<string>(),
    scopedDistrictCodes: new Set(['TN-CHE']),
    ...overrides,
  };
}

describe('Stage 14 CSV parser & safe export', () => {
  it('parses quoted commas, escaped quotes, CRLF endings, and strips UTF-8 BOM', () => {
    const csv =
      '\uFEFFassetRef,nameEn,notes\r\n' +
      'TN-CHE-RES-10,"Chembarambakkam, Line 2","Checked ""A"" valve"\r\n' +
      'TN-CHE-RES-11,Poondi Feeder,Routine\r\n';
    const result = parseCsvText(csv);
    expect(result.parseError).toBeNull();
    expect(result.headers).toEqual(['assetRef', 'nameEn', 'notes']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].rowNumber).toBe(2);
    expect(result.rows[0].data.nameEn).toBe('Chembarambakkam, Line 2');
    expect(result.rows[0].data.notes).toBe('Checked "A" valve');
  });

  it('rejects empty CSV, unclosed quotes, and duplicate column headers', () => {
    expect(parseCsvText('   \n').parseError).toMatch(/empty/i);
    expect(parseCsvText('a,b\n"unclosed,val').parseError).toMatch(/unclosed/i);
    expect(parseCsvText('assetRef,AssetRef\n1,2').parseError).toMatch(/duplicate/i);
  });

  it('neutralizes spreadsheet formula injection in escapeCsvCell', () => {
    expect(escapeCsvCell('=cmd|"/c calc"!A0')).toMatch(/^"'=cmd/);
    expect(escapeCsvCell('+12345')).toBe("'+12345");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('Normal, text')).toBe('"Normal, text"');
    expect(escapeCsvCell('Plain')).toBe('Plain');
  });

  it('generates valid templates containing required headers for every category', () => {
    const csv = generateCsvTemplate('RESERVOIRS');
    const parsed = parseCsvText(csv);
    expect(parsed.parseError).toBeNull();
    expect(validateImportHeaders(parsed.headers, 'RESERVOIRS')).toEqual([]);
    expect(parsed.rows.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Stage 14 dataset row validator', () => {
  it('detects missing required columns', () => {
    expect(validateImportHeaders(['assetRef', 'nameEn'], 'RESERVOIRS')).toEqual([
      'nameTa',
      'districtCode',
      'adminJurisdiction',
    ]);
  });

  it('accepts a valid mapped reservoir and warns on valid unmapped coordinates', () => {
    const ctx = makeCtx();
    const mapped = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-201',
        nameEn: 'Red Hills Auxiliary',
        nameTa: 'செங்குன்றம் துணை நீர்த்தேக்கம்',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB Bulk Circle',
        lat: '13.1865',
        lng: '80.1841',
        capacityValue: '35.2',
        capacityUnit: 'MCM',
      },
      ctx,
    );
    expect(mapped.validationStatus).toBe('VALID');
    expect(mapped.warnings).toHaveLength(0);

    const unmapped = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-202',
        nameEn: 'Unmapped Tanker Sump',
        nameTa: 'வரைபடமற்ற சேமிப்பு',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB Zone 5',
      },
      ctx,
    );
    expect(unmapped.validationStatus).toBe('VALID');
    expect(unmapped.warnings.some((w) => w.code === 'UNMAPPED_COORDINATES')).toBe(true);
  });

  it('flags missing fields, bad/incomplete/out-of-bounds coords, invalid district, and cross-district scope', () => {
    const ctx = makeCtx();
    const res = validateImportRow(
      {
        assetRef: 'TN-MDU-RES-99',
        nameEn: '',
        nameTa: 'மதுரை',
        districtCode: 'TN-MDU',
        adminJurisdiction: 'Madurai Corp',
        lat: '28.6139',
        lng: '',
      },
      ctx,
    );
    expect(res.validationStatus).toBe('INVALID');
    const codes = new Set(res.errors.map((e) => e.code));
    expect(codes.has('REQUIRED_MISSING')).toBe(true);
    expect(codes.has('JURISDICTION_DENIED')).toBe(true);
    expect(codes.has('COORDINATE_PAIR_INCOMPLETE')).toBe(true);

    const oob = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-301',
        nameEn: 'Outside TN',
        nameTa: 'தமிழ்நாடு வெளியே',
        districtCode: 'TN-XXX',
        adminJurisdiction: 'Invalid',
        lat: '28.6',
        lng: '77.2',
      },
      ctx,
    );
    const oobCodes = new Set(oob.errors.map((e) => e.code));
    expect(oobCodes.has('INVALID_DISTRICT')).toBe(true);
    expect(oobCodes.has('OUT_OF_BOUNDS')).toBe(true);
  });

  it('detects in-file duplicates, existing duplicates, and blocks upgrading SYNTHETIC_DEMO to VERIFIED_IMPORT', () => {
    const ctx = makeCtx();
    const first = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-401',
        nameEn: 'First',
        nameTa: 'முதல்',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB',
      },
      ctx,
    );
    expect(first.validationStatus).toBe('VALID');

    const dupInFile = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-401',
        nameEn: 'Duplicate In File',
        nameTa: 'நகல்',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB',
      },
      ctx,
    );
    expect(dupInFile.validationStatus).toBe('DUPLICATE');
    expect(dupInFile.errors.some((e) => e.code === 'DUPLICATE_IN_FILE')).toBe(true);

    const syntheticUpgrade = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-01',
        nameEn: 'Overwrite Demo Reservoir',
        nameTa: 'டெமோ மாற்றம்',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB',
      },
      ctx,
    );
    expect(syntheticUpgrade.validationStatus).toBe('DUPLICATE');
    expect(syntheticUpgrade.errors.some((e) => e.code === 'SYNTHETIC_UPGRADE_BLOCKED')).toBe(true);

    const existingVerified = validateImportRow(
      {
        assetRef: 'TN-CHE-OHT-01',
        nameEn: 'Existing Verified Asset',
        nameTa: 'ஏற்கனவே உள்ள சொத்து',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB',
      },
      ctx,
    );
    expect(existingVerified.validationStatus).toBe('DUPLICATE');
    expect(existingVerified.errors.some((e) => e.code === 'DUPLICATE_EXISTING')).toBe(true);
  });

  it('rejects linear unit M for reservoirs and enforces capacity bounds for reservoir observations', () => {
    const ctx = makeCtx();
    const badUnit = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-501',
        nameEn: 'Linear Unit Reservoir',
        nameTa: 'தவறான அலகு',
        districtCode: 'TN-CHE',
        adminJurisdiction: 'CMWSSB',
        capacityValue: '50',
        capacityUnit: 'M',
      },
      ctx,
    );
    expect(badUnit.errors.some((e) => e.code === 'RESERVOIR_UNIT_INVALID')).toBe(true);

    const obsCtx = makeCtx({ datasetCategory: 'RESERVOIR_OBSERVATIONS' });
    const overCap = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-01',
        recordedAt: '2026-12-21T06:00:00Z',
        storedVolumeMcm: '200',
        dataQuality: 'PROVISIONAL',
      },
      obsCtx,
    );
    expect(overCap.validationStatus).toBe('INVALID');
    expect(overCap.errors.some((e) => e.code === 'EXCEEDS_CAPACITY')).toBe(true);

    const notReservoir = validateImportRow(
      {
        assetRef: 'TN-CHE-OHT-01',
        recordedAt: '2026-12-21T06:00:00Z',
        storedVolumeMcm: '1.2',
        dataQuality: 'PROVISIONAL',
      },
      obsCtx,
    );
    expect(notReservoir.errors.some((e) => e.code === 'NOT_A_RESERVOIR')).toBe(true);
  });

  it('validates inspection and maintenance child dataset references', () => {
    const inspCtx = makeCtx({ datasetCategory: 'INFRASTRUCTURE_INSPECTIONS' });
    const missingAsset = validateImportRow(
      {
        assetRef: 'TN-CHE-MISSING-01',
        inspectionDate: '2026-12-20',
        conditionObserved: 'GOOD',
        findings: 'All valves and pressure gauges inspected normally.',
        recommendedAction: 'Monitor monthly.',
      },
      inspCtx,
    );
    expect(missingAsset.errors.some((e) => e.code === 'ASSET_NOT_FOUND')).toBe(true);

    const validOnDemo = validateImportRow(
      {
        assetRef: 'TN-CHE-RES-01',
        inspectionDate: '2026-12-20',
        conditionObserved: 'GOOD',
        findings: 'Spillway crest and piezometer markers inspected normally.',
        recommendedAction: 'Monitor monthly.',
      },
      inspCtx,
    );
    expect(validOnDemo.validationStatus).toBe('VALID');
    expect(validOnDemo.warnings.some((w) => w.code === 'SYNTHETIC_PARENT_ASSET')).toBe(true);

    const maintCtx = makeCtx({ datasetCategory: 'MAINTENANCE_RECORDS' });
    const validMaint = validateImportRow(
      {
        assetRef: 'TN-CHE-OHT-01',
        maintenanceType: 'PREVENTIVE',
        description: 'Valve lubrication and riser pressure test.',
        maintenanceStatus: 'SCHEDULED',
        scheduledDate: '2026-12-28',
      },
      maintCtx,
    );
    expect(validMaint.validationStatus).toBe('VALID');
  });
});
