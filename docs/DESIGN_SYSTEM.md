# PROJECT NEERGUARD — Design System & Application Shell

> **Stage 05 Documentation:** Visual tokens, component architecture, role-aware navigation, accessibility standards, and bilingual (`en`/`ta`) conventions.

## 1. Visual Identity & Design Tokens

All visual tokens live in `src/styles/tokens.css` and are mapped into Tailwind CSS v4 via `@theme` in `src/index.css`.

- **60–30–10 Color Discipline:**
  - **60% Neutral Canvas:** Cool civic canvas (`--ng-color-canvas: #f4f6f8`).
  - **30% Structural Surfaces:** White cards (`#ffffff`), subtle sunken headers (`#eef2f5`), and hairline borders (`#d6dfe6`).
  - **10% Accent & Authority:** Civic navy (`#0f2942`) for primary authority, water teal (`#0b6e75`) strictly for active navigation, focus rings, and interactive accents.
- **Semantic Status Tokens:** Always paired with explicit text labels and icons (never hue alone).
  - Success (`#166534` / `#edf7f0`), Warning (`#854d0e` / `#fef7e6`), Danger (`#991b1b` / `#fdf0f0`), Info (`#1e40af` / `#eff4fc`), Provenance (`#6b4c0c` / `#fff8e6`).
- **Typography:**
  - Body & UI: `Public Sans`, `Noto Sans Tamil`, `system-ui`, `sans-serif`.
  - Tabular data, reference codes & metrics: `IBM Plex Mono`, `tabular-nums`.
- **Elevation & Geometry:** Single-level hairline borders (`rounded-sm` / `rounded-md`). No gradients, no glassmorphism, no nested card sandwiches, no thick left accent bars, and no decorative pulsing dots.

## 2. Component Organisation

```
src/
├── styles/tokens.css                # Semantic CSS custom properties
├── app/
│   ├── route-config.ts              # Typed definitions for Modules 01–08 & Admin 09–12
│   ├── navigation.ts                # Role-aware nav builder consuming shared/permissions.ts
│   └── AppLayout.tsx                # Main shell (Sidebar, Topbar, Provenance Bar, MainContent)
├── components/
│   ├── ui/                          # Radix-backed accessible primitives
│   │   ├── Button.tsx, Card.tsx, Badge.tsx, Input.tsx, Select.tsx
│   │   ├── Tooltip.tsx, Dialog.tsx, DropdownMenu.tsx
│   │   ├── Skeleton.tsx, EmptyState.tsx, ErrorState.tsx
│   │   └── cn.ts, index.ts
│   └── layout/                      # Structural shell chrome
│       ├── Sidebar.tsx, Topbar.tsx, MainContent.tsx, PageHeader.tsx
│       ├── Breadcrumbs.tsx, LanguageSwitcher.tsx
│       └── NotificationButton.tsx, UserMenu.tsx
└── features/dashboard/              # Reusable workspace foundation (no fake stats)
    ├── MetricCard.tsx, SectionHeader.tsx, ChartContainer.tsx
    ├── DataTable.tsx, StatusBadge.tsx, FilterBar.tsx, DateRangeSelector.tsx
    ├── ModulePlaceholderView.tsx    # Honest Stage 6–14 placeholder view
    └── DesignSystemPreview.tsx      # Public UI preview (no operational data)
```

## 3. Navigation Configuration & Permission Integration

Navigation strictly consumes `PERMISSIONS` and `hasPermission()` from `shared/permissions.ts`. Role matrices are **never** duplicated inside frontend components.

- **`GOV_ADMIN`:** Oversight, Water Analytics, GIS/Maintenance Operations, AI Assistant, and Consolidated Reports. **No** System Administration routes.
- **`ENGINEER`:** Water Analytics, GIS/Maintenance Operations, AI Assistant, and Zone Reports (`reports:zone`). **No** Command Centre or System Administration routes.
- **`FIELD_OFFICER`:** Maintenance Management and AI Assistant only.
- **`SYSTEM_ADMIN`:** Strictly User Approval & Roles, Departments & Settings, Platform Configuration, and Security & Audit Logs. **No** operational water-management modules.

Backend enforcement remains authoritative on every `/api/v1/*` request.

## 4. Layout & Responsive Behaviour

- **Desktop (`>= 1024px`):** Fixed left collapsible sidebar (`264px` expanded / `72px` collapsed with Radix tooltips), sticky topbar (`60px`), provenance banner, and centered content canvas (`max-width: 1312px`).
- **Tablet & Mobile (`< 1024px`):** Sidebar collapses into a Radix Dialog drawer with backdrop, focus trapping, and Escape-to-close support triggered from the topbar menu button.
- **Tables & Filter Bars:** Wrap `<table>` elements in horizontal scroll containers (`overflow-x-auto`) and stack filter controls cleanly on narrow viewports.

## 5. Accessibility & Motion

- Semantic HTML landmarks (`<header>`, `<nav>`, `<aside>`, `<main id="main-content">`).
- Visible keyboard skip-link (`Skip to main content`).
- High-contrast `:focus-visible` outlines (`2px solid #0b6e75`, offset `2px`).
- Radix UI primitives enforce ARIA roles, focus trapping (`Dialog`), arrow-key navigation (`DropdownMenu`, `Select`), and Escape dismissal.
- Global `@media (prefers-reduced-motion: reduce)` rule disables transitions and pulsing animations for motion-sensitive users.
- Global search and notification controls are explicitly disabled and marked coming soon — zero fabricated alerts or search results.

## 6. Internationalisation (`en` / `ta`)

- Centralised dictionaries live in `src/i18n/en.json` and `src/i18n/ta.json`.
- `tests/unit/i18n-parity.test.ts` enforces exact key parity between English and Tamil.
- Only the non-sensitive UI language preference (`neerguard_locale`) is persisted in browser storage (`src/lib/locale-preference.ts`). Authentication tokens remain strictly in-memory (`inMemoryPersistence`).
- Navigation labels, buttons, and topbar items apply `truncate` / `min-w-0` / `break-words` so longer Tamil labels never break layout geometry.

## 7. Authentication Integration & Preview Safety

- `ProtectedRoute` and `AuthProvider` from Stage 4 remain the single source of truth for authentication and account approval states (`PENDING_APPROVAL`, `REJECTED`, `SUSPENDED`, `APPROVED`).
- `DesignSystemPreview` is a publicly inspectable component showcase explicitly labelled **UI Component Preview — No Operational Data**. It never simulates login or displays fabricated utility metrics.
