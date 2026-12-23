import { escapeCsvCell } from '../../shared/data-imports.ts';
import {
  findVerifiedNwdpDataset,
  NWDP_ALLOWED_ORIGIN,
  NWDP_VERIFIED_TAMIL_NADU_DATASETS,
  transformNwdpRecordToNormalizedRow,
  type NwdpDiscoveredDatasetDto,
  type NwdpPreviewResultDto,
  type NwdpVerifiedDatasetSpec,
} from '../../shared/government-data-providers.ts';
import { AppError } from '../middleware/error-handler.ts';

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB cap for CKAN API responses

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

interface CkanActionEnvelope<T> {
  success?: boolean;
  result?: T;
  error?: { message?: string };
}

interface CkanPackageSummary {
  id?: string;
  name?: string;
  title?: string;
  author?: string;
  organization?: { title?: string };
  license_title?: string;
  license_id?: string;
  metadata_modified?: string;
  resources?: Array<{
    id?: string;
    name?: string;
    format?: string;
    datastore_active?: boolean;
    size?: number;
    last_modified?: string;
  }>;
}

interface CkanDatastoreResult {
  total?: number;
  records?: Array<Record<string, unknown>>;
}

function buildAllowlistedNwdpUrl(
  actionPath: '/api/3/action/package_search' | '/api/3/action/package_show' | '/api/3/action/datastore_search',
  params: Record<string, string>,
): URL {
  const url = new URL(actionPath, NWDP_ALLOWED_ORIGIN);
  if (url.origin !== NWDP_ALLOWED_ORIGIN || url.protocol !== 'https:') {
    throw new AppError(400, 'UPSTREAM_HOST_REJECTED', 'Upstream source origin is not allowlisted.');
  }
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url;
}

export class NwdpCkanService {
  private readonly fetchFn: FetchLike;

  constructor(fetchFn: FetchLike = globalThis.fetch) {
    this.fetchFn = fetchFn;
  }

  private async requestJson<T>(url: URL): Promise<{ data: CkanActionEnvelope<T>; httpStatus: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'NEERGUARD-OpenData-Client/1.0',
        },
        signal: controller.signal,
      });

      const contentLength = Number(response.headers.get('content-length') ?? '0');
      if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
        throw new AppError(502, 'UPSTREAM_PAYLOAD_TOO_LARGE', 'Government API response exceeded size limit.');
      }

      const rawText = await response.text();
      if (rawText.length > MAX_RESPONSE_BYTES) {
        throw new AppError(502, 'UPSTREAM_PAYLOAD_TOO_LARGE', 'Government API response exceeded size limit.');
      }

      if (!response.ok) {
        throw new AppError(
          502,
          'UPSTREAM_UNAVAILABLE',
          `Official NWDP portal returned HTTP ${response.status}.`,
        );
      }

      let parsed: CkanActionEnvelope<T>;
      try {
        parsed = JSON.parse(rawText) as CkanActionEnvelope<T>;
      } catch {
        throw new AppError(
          502,
          'UPSTREAM_INVALID_JSON',
          'Official NWDP portal returned non-JSON content.',
        );
      }

      if (!parsed.success || !parsed.result) {
        throw new AppError(
          502,
          'UPSTREAM_API_ERROR',
          parsed.error?.message ?? 'Official NWDP portal returned an unsuccessful response.',
        );
      }

      return { data: parsed, httpStatus: response.status };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new AppError(
          504,
          'UPSTREAM_TIMEOUT',
          'Official NWDP portal request timed out after 10 seconds.',
        );
      }
      throw new AppError(
        502,
        'UPSTREAM_UNAVAILABLE',
        'Unable to reach the official NWDP data portal right now.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  getVerifiedCatalog(): readonly NwdpVerifiedDatasetSpec[] {
    return NWDP_VERIFIED_TAMIL_NADU_DATASETS;
  }

  async discoverDatasets(
    query: string,
    rows = 15,
  ): Promise<{
    upstreamTotal: number;
    fetchedAt: string;
    sourceUrl: string;
    datasets: NwdpDiscoveredDatasetDto[];
  }> {
    const safeRows = Math.max(1, Math.min(30, Math.round(rows)));
    const effectiveQuery = query.trim() || 'Tamil Nadu';
    const url = buildAllowlistedNwdpUrl('/api/3/action/package_search', {
      q: effectiveQuery,
      rows: String(safeRows),
    });

    const { data } = await this.requestJson<{
      count?: number;
      results?: CkanPackageSummary[];
    }>(url);

    const results = data.result?.results ?? [];
    const datasets: NwdpDiscoveredDatasetDto[] = results.map((d) => {
      const resources = d.resources ?? [];
      const formats = [...new Set(resources.map((r) => (r.format ?? '').toUpperCase()).filter(Boolean))];
      const pkgSlug = d.name ?? d.id ?? '';
      return {
        id: d.id ?? pkgSlug,
        name: pkgSlug,
        title: d.title ?? pkgSlug,
        organization: d.organization?.title || d.author || 'NWIC / Government of India',
        license: d.license_title || d.license_id || 'Check portal terms',
        lastModified: d.metadata_modified ?? null,
        resourceCount: resources.length,
        datastoreActiveCount: resources.filter((r) => r.datastore_active === true).length,
        formats,
        portalUrl: `${NWDP_ALLOWED_ORIGIN}/dataset/${encodeURIComponent(pkgSlug)}`,
      };
    });

    return {
      upstreamTotal: data.result?.count ?? datasets.length,
      fetchedAt: new Date().toISOString(),
      sourceUrl: url.toString(),
      datasets,
    };
  }

  async inspectDataset(packageIdOrSlug: string): Promise<{
    id: string;
    name: string;
    title: string;
    organization: string;
    license: string;
    lastModified: string | null;
    portalUrl: string;
    sourceUrl: string;
    resources: Array<{
      id: string;
      name: string;
      format: string;
      datastoreActive: boolean;
      sizeBytes: number | null;
      lastModified: string | null;
    }>;
  }> {
    const cleaned = packageIdOrSlug.trim();
    if (!/^[a-zA-Z0-9_-]{3,160}$/.test(cleaned)) {
      throw new AppError(400, 'INVALID_DATASET_ID', 'Invalid NWDP dataset identifier.');
    }
    const url = buildAllowlistedNwdpUrl('/api/3/action/package_show', { id: cleaned });
    const { data } = await this.requestJson<CkanPackageSummary>(url);
    const pkg = data.result!;
    const pkgSlug = pkg.name ?? pkg.id ?? cleaned;
    return {
      id: pkg.id ?? cleaned,
      name: pkgSlug,
      title: pkg.title ?? pkgSlug,
      organization: pkg.organization?.title || pkg.author || 'NWIC / Government of India',
      license: pkg.license_title || pkg.license_id || 'Check portal terms',
      lastModified: pkg.metadata_modified ?? null,
      portalUrl: `${NWDP_ALLOWED_ORIGIN}/dataset/${encodeURIComponent(pkgSlug)}`,
      sourceUrl: url.toString(),
      resources: (pkg.resources ?? []).map((r) => ({
        id: r.id ?? '',
        name: r.name ?? 'Resource',
        format: (r.format ?? 'UNKNOWN').toUpperCase(),
        datastoreActive: r.datastore_active === true,
        sizeBytes: typeof r.size === 'number' ? r.size : null,
        lastModified: r.last_modified ?? null,
      })),
    };
  }

  async fetchPreview(options: {
    datasetKey: string;
    limit?: number;
    offset?: number;
    districtFilter?: string;
  }): Promise<NwdpPreviewResultDto> {
    const spec = findVerifiedNwdpDataset(options.datasetKey);
    if (!spec) {
      throw new AppError(
        404,
        'NWDP_DATASET_NOT_ALLOWLISTED',
        'Requested dataset key is not in the verified Tamil Nadu NWDP catalog.',
      );
    }

    const safeLimit = Math.max(1, Math.min(50, Math.round(options.limit ?? 10)));
    const safeOffset = Math.max(0, Math.min(5000, Math.round(options.offset ?? 0)));
    const params: Record<string, string> = {
      resource_id: spec.ckanResourceId,
      limit: String(safeLimit),
      offset: String(safeOffset),
    };
    if (options.districtFilter && options.districtFilter.trim()) {
      params.filters = JSON.stringify({ District: options.districtFilter.trim() });
    }

    const url = buildAllowlistedNwdpUrl('/api/3/action/datastore_search', params);
    const { data } = await this.requestJson<CkanDatastoreResult>(url);
    const rawRecords = data.result?.records ?? [];
    const rows = rawRecords.map((rec, idx) =>
      transformNwdpRecordToNormalizedRow(rec, spec, safeOffset + idx),
    );

    return {
      dataset: spec,
      upstreamTotalRecords: data.result?.total ?? rows.length,
      fetchedCount: rows.length,
      validCount: rows.filter((r) => r.valid).length,
      invalidCount: rows.filter((r) => !r.valid).length,
      unmappedDistrictCount: rows.filter((r) => r.districtCode === null).length,
      sourceUrl: url.toString(),
      fetchedAt: new Date().toISOString(),
      rows,
    };
  }

  /**
   * Formats normalized NWDP preview rows into safe RFC-4180 CSV suitable for staging
   * inside the existing Stage 14 DataImportsService pipeline as `IMPORTED_UNVERIFIED`.
   */
  buildWaterObservationsCsv(preview: NwdpPreviewResultDto): string {
    const headers = [
      'assetRef',
      'measurementType',
      'value',
      'unit',
      'observedAt',
      'sourceProvider',
      'sourceReference',
      'collectionMethod',
    ];
    const lines = [headers.join(',')];
    for (const row of preview.rows) {
      lines.push(
        [
          row.assetRef,
          row.measurementType,
          row.value ?? row.rawValue ?? '',
          row.unit,
          row.observedAt ?? '',
          `${row.agency} (NWDP)`,
          row.sourceReference,
          'API_SYNC',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    return lines.join('\n') + '\n';
  }
}
