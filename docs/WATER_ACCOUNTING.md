# PROJECT NEERGUARD — Water-Balance Accounting Specification (`IWA-TS-1.0.0`)

Implemented deterministically in `shared/water-balance.ts` with unit tests in `tests/unit/water-balance.test.ts`.

## 1. Units & Conventions
- Volume per accounting period: **kL** (kilolitres; `1 kL = 1 m³ = 1,000 L`)
- Daily supply rate: **MLD** (`kL / 1000 / periodDays`)
- Instantaneous flow rate: **LPS** (litres per second)
- Percentages: rounded to 2 decimal places; suppressed (`null`) if `SIV <= 0`.

## 2. Formal Definitions & Equations

| Metric | Formula | Classification Note |
|---|---|---|
| **System Input Volume (`SIV`)** | `inlet_volume_kl - export_volume_kl` | Net water entering a DMA boundary. |
| **Effective Billed Authorised (`BAC`)** | `billed_metered_kl + billed_unmetered_kl + billing_lag_adjustment_kl` | Billing-lag adjustment is applied **once here**, never double-counted in Apparent Losses. |
| **Unbilled Authorised (`UAC`)** | `unbilled_metered_kl + unbilled_unmetered_kl` | Firefighting, flushing, public standposts, operational maintenance. |
| **Authorised Consumption (`AC`)** | `BAC + UAC` | Total legitimate water use (billed + unbilled). |
| **Non-Revenue Water (`NRW`)** | `SIV - BAC` | `NRW = UAC + Apparent Losses + Real Losses`. **Not equal to leakage.** |
| **Total Water Losses (`UFW`)** | `SIV - AC` | Excludes authorised unbilled consumption; equals `Apparent Losses + Real Losses`. |
| **Meter Inaccuracy Estimate** | `billed_metered_kl * (meter_under_registration_pct / 100)` | Commercial / apparent loss estimate from meter aging or drift. |
| **Unauthorised Use Estimate** | `estimated_unauthorised_kl` (explicit volume or `SIV * factor`, configurable) | **Never** derived as a fraction of `AC`. |
| **Data Handling Error Estimate** | `data_handling_error_kl` | Known reading/transcription corrections not in billing lag. |
| **Apparent Losses (`AL`)** | `meter_inaccuracy_est + unauthorised_use_est + data_handling_error_kl` | Non-physical (commercial/measurement) losses. |
| **Estimated Residual Real Losses (`RL_est`)** | `UFW - AL` | **Estimated residual only — NEVER labelled "measured leakage".** If `< 0`, raises `OVER_ACCOUNTED_SUSPECT`. |

## 3. Uncertainty & Confidence Model

Combined 1σ volumetric uncertainty uses root-sum-of-squares propagation:

```text
U_siv  = sqrt( inlet_uncertainty_kl^2 + export_uncertainty_kl^2 )
U_cons = AC * (consumption_uncertainty_pct / 100)
U_total = sqrt( U_siv^2 + U_cons^2 )
```

`data_completeness_pct` = `(observed_intervals / expected_intervals) * 100` (clamped `0..100`).

**Diagnostic Guardrails (Quality Flags):**
- `SIV <= 0` → `INVALID_SIV` (`confidenceBand = INSUFFICIENT_DATA`).
- `RL_est < 0` → `OVER_ACCOUNTED_SUSPECT` (meter calibration / billing cycle discrepancy likely).
- `|UFW| <= U_total` → `WITHIN_UNCERTAINTY_BAND` (do **not** flag as suspected leakage).
- `data_completeness_pct < 70%` → `INCOMPLETE_METER_DATA` (caps confidence band at `LOW`).
- `RL_est > U_total` and `data_completeness_pct >= 70%` → `RESIDUAL_EXCEEDS_UNCERTAINTY` (eligible for **suspected** leakage investigation — still requires field verification to become **confirmed** leakage).

## 4. Suspected vs. Confirmed Leakage Rule
- **Estimated Residual Loss (`DERIVED_BALANCE`):** Output of the formula above. Always accompanied by `uncertaintyMarginKl`, `confidenceScore`, and `assumptions`.
- **Suspected Leakage (`MODEL_ESTIMATE`):** Anomaly event triggered by MNF/Z-score/step-increase rules.
- **Confirmed Leakage (`FIELD_VERIFIED`):** Set **only** after a Field Officer records on-site observation and verification on an assigned inspection.

## 5. Stage 7 Consumption Deviation Method (`WI-RULES-1.2.0`)
To compare unequal billing/accounting periods (for example, 30-day vs. 31-day calendar months) without introducing length bias:

```text
periodDays              = inclusive UTC days from periodStart to periodEnd
currentDailyRateKl      = authorisedConsumptionKl / periodDays                 [kL/day]
baselineDailyRateKl     = median(h.authorisedConsumptionKl / h.periodDays)     [kL/day]
deltaPct                = ((currentDailyRateKl - baselineDailyRateKl) / baselineDailyRateKl) * 100  [%]
combinedUncDailyKl      = sqrt((u_current / d_current)^2 + median(u_h / d_h)^2) [kL/day]
```

Historical periods (`h`) enter the baseline only when:
- `h.dataOrigin === current.dataOrigin` (data origins are never mixed).
- `h.periodEnd < current.periodStart` (strictly prior, non-overlapping).
- `h.dataCompletenessPct >= 70%` (when supplied), and `current.dataCompletenessPct >= 70%`.
- `0.5 <= h.periodDays / current.periodDays <= 2.0` (excludes tiny partial spans).
- At least 2 comparable historical periods exist.

A `CONSUMPTION_DEVIATION` suspected signal is emitted only when `|deltaPct| >= 25%` **and** `|currentDailyRateKl - baselineDailyRateKl| > combinedUncDailyKl`.

## 6. Stage 7 Minimum Night Flow Method — `NIGHT_FLOW_SPIKE` (`WI-RULES-1.2.0`)
Implemented in `shared/anomaly-detection.ts` (`neerguard-wi-rules`, `WI-RULES-1.2.0`).

- **Telemetry eligibility:** Sub-daily readings only (`0 < readingWindowMinutes <= 60`). Daily-only series emit `NIGHT_FLOW_REQUIRES_SUB_DAILY` and suppress detection.
- **Observation window:** Half-open `[01:00, 04:00) IST` (`UTC+05:30`, minutes `60` to `239`), evaluated from UTC timestamps.
- **Nightly aggregation:** Each IST calendar night is summarised by the minimum valid flow rate (`Math.min` of `flowRateLps`) inside `[01:00, 04:00) IST`.
- **Historical baseline:** Exactly the **14 strictly preceding calendar nights** (`[obsWindowFirstDayIndex - 14, obsWindowFirstDayIndex - 1]`). The current observation window and any future timestamps are excluded. If fewer than 14 valid baseline nights exist, detection is suppressed with `INSUFFICIENT_NIGHT_BASELINE`.
- **Baseline statistic & dispersion:**
  ```text
  P20          = Type-7 linear-interpolated 20th percentile of the 14 nightly MNF values [L/s]
  robustSigma  = max(1.4826 * MAD_around_median(baselineValues), 0.5)                   [L/s]
  zScore       = (nightFlowLps - P20) / robustSigma
  ```
- **Breach & persistence condition:** A night breaches only when `P20 > 0`, `nightFlowLps > 1.3 * P20` (strictly greater than), **and** `zScore >= 2.5`. A signal triggers only after **at least 2 consecutive calendar nights** breach both thresholds; missing or interrupted nights break the streak.
- **Exclusions & warnings:** Scheduled supply interruptions (`NIGHT_FLOW_SCHEDULED_INTERRUPTION`), overlapping schedule conflicts (`NIGHT_FLOW_SCHEDULE_CONFLICT`), and invalid/interpolated/suspect readings (`NIGHT_FLOW_INVALID_READINGS_EXCLUDED`) are excluded from both baseline and observation MNF. Incomplete night slots emit `MISSING_NIGHT_OBSERVATIONS`.
- **Classification:** Always emitted as a suspected anomaly (`status = 'NEW'`, `isConfirmedLeak = false`, `calculationBasis = 'MODEL_ESTIMATE'`).

## 7. Stage 7 `DEMAND_PATTERN_SHIFT` (`WI-RULES-1.2.0`)
Compares the median nightly MNF (`[01:00, 04:00) IST`) to the median daytime flow (`[06:00, 20:00] IST`) on eligible sub-daily readings:
- Requires at least 14 strictly preceding valid baseline nights, 8 valid daytime baseline readings, 2 observed nights, and 4 observed daytime readings.
- Triggers when the night-to-day ratio shifts by `|ratioShiftPct| >= 30%`.
- **When supply-schedule context is unavailable** (neither `scheduledInterruptionWindows` nor non-empty `activeSupplyWindows` is provided), the signal is retained only as a downgraded advisory: `severity` is forced to `LOW`, `confidenceScore` is capped at `45` (`confidenceBand = 'LOW'`), warning `DEMAND_PATTERN_SHIFT_SCHEDULE_CONTEXT_MISSING` is emitted, and diagnostic notes record that scheduled supply interruptions or valve rotations cannot be excluded.
- When explicit supply-schedule context is provided, standard severity and confidence scoring apply (confidence capped at `72`, band `MEDIUM` when `>= 50` else `LOW`) without that warning.
- Always emitted as a suspected anomaly (`status = 'NEW'`, `isConfirmedLeak = false`, `calculationBasis = 'MODEL_ESTIMATE'`).
