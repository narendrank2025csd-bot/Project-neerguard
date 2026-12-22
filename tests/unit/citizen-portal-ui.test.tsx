// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CitizenComplaintDto,
  PublicAnnouncementDto,
  PublicDistrictWaterDto,
  PublicWaterOverviewDto,
} from '../../shared/citizen-portal.ts';
import { AnnouncementsView } from '../../src/features/citizen-portal/AnnouncementsView.tsx';
import { CitizenHomeView } from '../../src/features/citizen-portal/CitizenHomeView.tsx';
import { ReportProblemView } from '../../src/features/citizen-portal/ReportProblemView.tsx';
import { TrackComplaintView } from '../../src/features/citizen-portal/TrackComplaintView.tsx';
import { WaterInfoView } from '../../src/features/citizen-portal/WaterInfoView.tsx';
import { getMessages } from '../../src/i18n/index.ts';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) => (
      <div data-testid="mock-chart-container">{children}</div>
    ),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_DISTRICTS: PublicDistrictWaterDto[] = [
  {
    code: 'TN-CHE',
    nameEn: 'Chennai',
    nameTa: 'சென்னை',
    utilityNameEn: 'CMWSSB',
    utilityNameTa: 'சென்னை குடிநீர் வாரியம்',
    availability: 'NORMAL',
    dailySupplyMld: 980,
    targetSupplyMld: 1050,
    attainmentPct: 93.3,
    storageIndexPct: 76,
    supplyScheduleEn: 'Daily 05:30 – 09:30 IST',
    supplyScheduleTa: 'தினமும் 05:30 – 09:30',
    activeZones: 15,
    openComplaints: 2,
    advisoryEn: null,
    advisoryTa: null,
    dataOrigin: 'SYNTHETIC_DEMO',
  },
  {
    code: 'TN-MDU',
    nameEn: 'Madurai',
    nameTa: 'மதுரை',
    utilityNameEn: 'Madurai Corporation',
    utilityNameTa: 'மதுரை மாநகராட்சி',
    availability: 'LIMITED',
    dailySupplyMld: 168,
    targetSupplyMld: 210,
    attainmentPct: 80.0,
    storageIndexPct: 54,
    supplyScheduleEn: 'Alternate days 06:00 – 08:30 IST',
    supplyScheduleTa: 'மாற்று நாட்கள் 06:00 – 08:30',
    activeZones: 5,
    openComplaints: 1,
    advisoryEn: 'Scheduled valve maintenance in West Zone.',
    advisoryTa: 'மேற்கு மண்டலத்தில் வால்வு பராமரிப்பு.',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
];

const SAMPLE_ANNOUNCEMENTS: PublicAnnouncementDto[] = [
  {
    id: 'ann-1',
    category: 'MAINTENANCE',
    severity: 'ADVISORY',
    districtCode: 'TN-CHE',
    districtNameEn: 'Chennai',
    districtNameTa: 'சென்னை',
    titleEn: 'Pumping station valve servicing',
    titleTa: 'நீரேற்று நிலைய வால்வு பராமரிப்பு',
    summaryEn: 'Routine valve servicing scheduled in Central Zone.',
    summaryTa: 'மத்திய மண்டலத்தில் வழக்கமான வால்வு பராமரிப்பு.',
    effectiveWindowEn: '22 Dec 2026, 10:00 – 14:00',
    effectiveWindowTa: '22 டிசம்பர் 2026, 10:00 – 14:00',
    publishedAt: '2026-12-20T06:00:00.000Z',
    issuedByEn: 'CMWSSB Operations',
    issuedByTa: 'சென்னை குடிநீர் இயக்கப் பிரிவு',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
  {
    id: 'ann-2',
    category: 'CONSERVATION',
    severity: 'INFO',
    districtCode: null,
    districtNameEn: null,
    districtNameTa: null,
    titleEn: 'Rainwater harvesting checkup',
    titleTa: 'மழைநீர் சேகரிப்பு ஆய்வு',
    summaryEn: 'Clear rooftop filters ahead of seasonal rainfall.',
    summaryTa: 'மழைக்காலத்திற்கு முன் கூரை வடிகட்டிகளை சுத்தம் செய்யவும்.',
    effectiveWindowEn: 'Ongoing advisory',
    effectiveWindowTa: 'தொடர் அறிவுறுத்தல்',
    publishedAt: '2026-12-18T08:00:00.000Z',
    issuedByEn: 'TN Water Advisory Cell',
    issuedByTa: 'தமிழ்நாடு நீர் ஆலோசனைப் பிரிவு',
    dataOrigin: 'SYNTHETIC_DEMO',
  },
];

const SAMPLE_OVERVIEW: PublicWaterOverviewDto = {
  totalDistricts: 2,
  totalZones: 20,
  totalSupplyMld: 1148,
  totalTargetMld: 1260,
  averageAttainmentPct: 91.1,
  normalDistricts: 1,
  limitedDistricts: 1,
  alertDistricts: 0,
  activeAnnouncements: 2,
  openComplaints: 3,
  resolvedComplaints: 1,
  lastUpdatedAt: '2026-12-21T08:00:00.000Z',
  dataOrigin: 'SYNTHETIC_DEMO',
  dataAvailable: true,
  persistenceMode: 'IN_MEMORY_DEMO',
};

const SAMPLE_COMPLAINT: CitizenComplaintDto = {
  referenceNumber: 'NG-TN-2026-1001',
  category: 'WATER_LEAKAGE',
  districtCode: 'TN-CHE',
  districtNameEn: 'Chennai',
  districtNameTa: 'சென்னை',
  location: 'T. Nagar Pondy Bazaar',
  description: 'Steady water leakage near roadside junction valve.',
  status: 'INVESTIGATION_IN_PROGRESS',
  assignedDepartmentEn: 'CMWSSB Maintenance Wing',
  assignedDepartmentTa: 'சென்னை குடிநீர் பராமரிப்பு பிரிவு',
  submittedAt: '2026-12-19T08:30:00.000Z',
  updatedAt: '2026-12-20T10:15:00.000Z',
  attachmentName: null,
  updates: [
    {
      id: 'upd-1',
      status: 'SUBMITTED',
      milestoneKey: 'RECEIVED',
      noteEn: 'Complaint registered in demo tracking queue.',
      noteTa: 'புகார் மாதிரி கண்காணிப்பு வரிசையில் பதிவு செய்யப்பட்டது.',
      updatedAt: '2026-12-19T08:30:00.000Z',
      actorDepartmentEn: 'Citizen Grievance Desk',
      actorDepartmentTa: 'பொதுமக்கள் புகார் மையம்',
    },
    {
      id: 'upd-2',
      status: 'INVESTIGATION_IN_PROGRESS',
      milestoneKey: 'INVESTIGATION_STARTED',
      noteEn: 'Repair team assigned to inspect junction valve.',
      noteTa: 'சந்திப்பு வால்வை ஆய்வு செய்ய குழு நியமிக்கப்பட்டது.',
      updatedAt: '2026-12-20T10:15:00.000Z',
      actorDepartmentEn: 'CMWSSB Maintenance Wing',
      actorDepartmentTa: 'சென்னை குடிநீர் பராமரிப்பு பிரிவு',
    },
  ],
  dataOrigin: 'SYNTHETIC_DEMO',
};

describe('Public Citizen Portal UI', () => {
  it('renders CitizenHomeView KPIs, announcements, and service navigation', () => {
    const en = getMessages('en');
    const onNavigate = vi.fn();

    render(
      <CitizenHomeView
        overview={SAMPLE_OVERVIEW}
        districts={SAMPLE_DISTRICTS}
        announcements={SAMPLE_ANNOUNCEMENTS}
        loading={false}
        locale="en"
        t={en}
        onNavigate={onNavigate}
      />,
    );

    expect(screen.getByText('1,148 MLD')).toBeInTheDocument();
    expect(screen.getByText('Pumping station valve servicing')).toBeInTheDocument();
    expect(screen.getByText('Rainwater harvesting checkup')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(en.portal.home.primaryCta) }));
    expect(onNavigate).toHaveBeenCalledWith('report');

    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(en.portal.home.serviceWaterTitle) }),
    );
    expect(onNavigate).toHaveBeenCalledWith('water_info');
  });

  it('filters districts by search and availability in WaterInfoView', () => {
    const en = getMessages('en');
    render(
      <WaterInfoView districts={SAMPLE_DISTRICTS} loading={false} locale="en" t={en} />,
    );

    expect(screen.getByText('Chennai')).toBeInTheDocument();
    expect(screen.getByText('Madurai')).toBeInTheDocument();

    // Availability filter
    fireEvent.click(screen.getByRole('button', { name: en.portal.availability.LIMITED }));
    expect(screen.queryByText('Chennai')).not.toBeInTheDocument();
    expect(screen.getByText('Madurai')).toBeInTheDocument();

    // Reset filter and search for no match
    fireEvent.click(screen.getByRole('button', { name: en.portal.waterInfo.filterAll }));
    fireEvent.change(screen.getByLabelText(en.portal.waterInfo.searchLabel), {
      target: { value: 'nonexistent-city' },
    });
    expect(screen.getAllByText(en.portal.waterInfo.empty).length).toBeGreaterThanOrEqual(1);
  });

  it('validates and submits a report in ReportProblemView, showing confirmation and track trigger', async () => {
    const en = getMessages('en');
    const onSubmit = vi.fn().mockResolvedValue(SAMPLE_COMPLAINT);
    const onTrackReference = vi.fn();

    render(
      <ReportProblemView
        districts={SAMPLE_DISTRICTS}
        locale="en"
        t={en}
        onSubmit={onSubmit}
        onTrackReference={onTrackReference}
      />,
    );

    // Submit empty form -> validation error
    fireEvent.click(screen.getByRole('button', { name: en.portal.report.submit }));
    expect(screen.getByRole('alert')).toHaveTextContent(en.portal.report.validationError);
    expect(onSubmit).not.toHaveBeenCalled();

    // Fill required fields and submit
    fireEvent.change(screen.getByLabelText(new RegExp(en.portal.report.locationLabel)), {
      target: { value: 'T. Nagar Pondy Bazaar' },
    });
    fireEvent.change(screen.getByLabelText(en.portal.report.descriptionLabel), {
      target: { value: 'Steady water leakage near roadside junction valve.' },
    });
    fireEvent.click(screen.getByRole('button', { name: en.portal.report.submit }));

    await waitFor(() => {
      expect(screen.getByText(en.portal.report.confirmTitle)).toBeInTheDocument();
    });
    expect(onSubmit).toHaveBeenCalledWith({
      category: 'WATER_LEAKAGE',
      districtCode: 'TN-CHE',
      location: 'T. Nagar Pondy Bazaar',
      description: 'Steady water leakage near roadside junction valve.',
    });
    expect(screen.getByText('NG-TN-2026-1001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: en.portal.report.trackNow }));
    expect(onTrackReference).toHaveBeenCalledWith('NG-TN-2026-1001');
  });

  it('looks up a sample reference and handles not-found state in TrackComplaintView', async () => {
    const en = getMessages('en');
    const onTrack = vi
      .fn()
      .mockResolvedValueOnce(SAMPLE_COMPLAINT)
      .mockResolvedValueOnce(null);

    render(<TrackComplaintView demoMode locale="en" t={en} onTrack={onTrack} />);

    // Click seeded sample reference
    fireEvent.click(screen.getByRole('button', { name: 'NG-TN-2026-1001' }));
    await waitFor(() => {
      expect(
        screen.getByText('Repair team assigned to inspect junction valve.'),
      ).toBeInTheDocument();
    });

    // Search unknown reference -> not found empty state
    fireEvent.change(screen.getByLabelText(new RegExp(en.portal.track.inputLabel)), {
      target: { value: 'NG-TN-2026-9999' },
    });
    fireEvent.click(screen.getByRole('button', { name: en.portal.track.searchButton }));
    await waitFor(() => {
      expect(screen.getByText(en.portal.track.notFoundTitle)).toBeInTheDocument();
    });
  });

  it('filters announcements by category and renders Tamil localized content', () => {
    const ta = getMessages('ta');
    render(
      <AnnouncementsView announcements={SAMPLE_ANNOUNCEMENTS} loading={false} locale="ta" t={ta} />,
    );

    expect(screen.getByText('நீரேற்று நிலைய வால்வு பராமரிப்பு')).toBeInTheDocument();
    expect(screen.getByText('மழைநீர் சேகரிப்பு ஆய்வு')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: ta.portal.announcementCategories.CONSERVATION }),
    );
    expect(screen.queryByText('நீரேற்று நிலைய வால்வு பராமரிப்பு')).not.toBeInTheDocument();
    expect(screen.getByText('மழைநீர் சேகரிப்பு ஆய்வு')).toBeInTheDocument();
  });

  it('hides sample references outside demo mode and displays honest unavailable states', () => {
    const en = getMessages('en');
    const unavailableOverview: PublicWaterOverviewDto = {
      totalDistricts: 0,
      totalZones: null,
      totalSupplyMld: null,
      totalTargetMld: null,
      averageAttainmentPct: null,
      normalDistricts: 0,
      limitedDistricts: 0,
      alertDistricts: 0,
      activeAnnouncements: 0,
      openComplaints: 0,
      resolvedComplaints: 0,
      lastUpdatedAt: '2026-12-21T08:00:00.000Z',
      dataOrigin: 'SYSTEM',
      dataAvailable: false,
      persistenceMode: 'UNCONFIGURED',
    };

    render(
      <CitizenHomeView
        overview={unavailableOverview}
        districts={[]}
        announcements={[]}
        loading={false}
        locale="en"
        t={en}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByText(en.portal.unavailableData.noSupplyData)).toBeInTheDocument();
    expect(screen.getByText(en.portal.unavailableData.noAnnouncements)).toBeInTheDocument();
    expect(screen.queryByText('SYNTHETIC_DEMO')).not.toBeInTheDocument();

    cleanup();
    render(<TrackComplaintView locale="en" t={en} onTrack={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'NG-TN-2026-1001' })).not.toBeInTheDocument();
  });

  it('disables ReportProblemView submission honestly when PostgreSQL is UNCONFIGURED', () => {
    const en = getMessages('en');
    const onSubmit = vi.fn();

    render(
      <ReportProblemView
        districts={[]}
        persistenceMode="UNCONFIGURED"
        locale="en"
        t={en}
        onSubmit={onSubmit}
        onTrackReference={vi.fn()}
      />,
    );

    expect(screen.getByText(en.portal.report.dbUnavailableBannerTitle)).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: en.portal.report.submitDisabledDb });
    expect(submitBtn).toBeDisabled();
    fireEvent.click(submitBtn);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
