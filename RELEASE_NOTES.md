# Energy Planner v1.0.0 — First stable self-hosting release

## v1.1.1 — Long-term and report presentation

- Renamed Monthly overview / Månatlig översikt to Long-term / Långsiktig.
- Added annual electricity by user-defined category (including uncategorised), in the app and print report. App totals respect source visibility; the report includes all modelled sources. Appliance names and category assignments are unchanged.
- Distinguish standby, continuous fixed-power operation, scheduled operation and heating targets in both weekly and daily schedule graphics and the PDF. Cycle durations, including midnight spillover, use exact minutes.
- Improved PDF pagination by allowing section flow, compacting monthly tables and schedule graphics, and keeping individual cards intact. No changes to the energy calculations or database schema (15). Upgrade from v1.1.0 uses the existing installer.

## v1.1.0 — Daily overview monthly history

- Added Month to date (completed hours from the first day) and Previous calendar month. Existing periods remain unchanged.
- True Stockholm calendar boundaries and distinct UTC timestamps for 23/25-hour daylight-saving days; 745-hour model limit; bounded price-request concurrency and longer caching of validated historical days.
- Optional HomeWizard hourly whole-property import comparison with the full modelled appliance total on the same kWh axis; comparison mode hides temperature, prices and individual cost bars; matching orange and purple daily energy/cost annotations use the modelled total and measured import respectively. The normal view is restored when the checkbox is disabled. Missing or partial boundary data remain unavailable; counter differences can differ slightly from exact on-the-hour readings.
- Local bridge automatically backfills available logger data for the current/previous month and retains completed hourly summaries, also supporting lazy historical backfill. Remote connector schema 15 automatically backfills existing raw records and retains hourly counter summaries for 400 days, without extending raw-data retention.
- Monthly chart label density adapts; the collapsed hourly table is built only when opened. Historical completed periods do not automatically refetch successful weather/price data.
- Upgrade from v1.0.0 uses the existing automated backup, schema migration and recovery workflow; deployment and regression checks include new history tests.


- Consolidates the v0.5.32 functional baseline, bilingual documentation, PolyForm Noncommercial license, and automated English/Swedish regression tests.
- Adds protected recovery and deletion journaling, configurable storage quotas, opt-in revision pruning, scheduled maintenance and bounded external API access.
- Simplifies the repository and installer entry point to `install.sh`. Uses the same database schema (14) and unchanged energy model calculations.
- Fresh installation and fictional-account workflow checks passed on Ubuntu 24.04 in Oracle Cloud; the public demo is intended for evaluation, not a load-tested multi-household production service.
- Upgrade from v0.5.32 with `sudo bash install.sh --dry-run` followed by `sudo bash install.sh` after reviewing the preflight. Existing accounts, configurations and backup revisions are preserved.

# Energy Planner v0.5.32 — My profile, account deletion and documentation refinements

- Added My profile / Min profil for signed-in non-demo accounts. Permanent deletion requires the current password, explicit confirmation and a CSRF-protected POST. The account ID comes only from the authenticated session; password/session checks, rate limits and transactional foreign-key cascades protect other accounts. Removes owned application data, connection permissions, remote meter readings and remembered-login tokens, clears local pairing codes for bound meters and signs out; independent logger files and server archives are not removed.
- Added a bilingual privacy/account-deletion topic and links from the public landing page and profile. Clarified access scope, third-party weather/price requests and independent log/backup retention.
- Standardized floor-heating field terminology, clarified date-specific preliminary electricity support, removed validation implementation wording, corrected Apparatens modelluppgifter, reduced repetitive examples and renamed the English report heading Distribution board and phases.
- No changes to the energy model or database schema (14); direct upgrade from v0.5.31. Run mandatory installer dry run before deployment.

# Energy Planner v0.5.31 — contextual help and practical examples

- Replaced visible Hjälp/Help buttons with ? and expanded contextual links across appliance model and schedule forms, spaces, property settings, daily overview, comparison/validation and HomeWizard. Links use paired deep anchors in the current UI language, open a separate documentation tab, and do not change saved fields.
- Reviewed the connected English and Swedish text and added worked, explicitly illustrative input examples for each consumption model, plus standby, schedule and property settings, measurement data and phase/export workflows.
- Changed the Swedish label Modelldetaljer to “Apparatens modell uppgifter” (English: Appliance model details).
- Presentation and documentation only; existing schema 14, inputs, defaults, saved configurations and calculation logic are unchanged. Direct upgrade from v0.5.30; run the installer dry run before deployment.

# Energy Planner v0.5.30 — optional standby power

- Added optional bilingual Standby power (W) / Standbyeffekt (W) to Consumption per cycle and electric Thermal model. Fixed power already supports a continuous baseline with overrides; no extra field is added for it, wood heat or register-only models.
- Missing, blank or zero standby leaves prior consumption unchanged. Positive standby assumes an Active appliance remains powered all year, even without scheduled operation or outside active months. Inactive appliances contribute zero; status and operating schedules remain per configuration, while the standby rating is shared with the physical appliance. Maximum electrical power and phase assignments are unchanged.
- Consumption per cycle integrates standby only into the exact idle part of each quarter-hour, including overnight cycles. Thermal standby adds only electrical energy in zero-heating-input quarter-hours, not room heat or intra-slot compressor duty. Heating and cycle energy estimates are unchanged during modeled operation.
- Standby enters annual/monthly and daily energy, existing cost and tariff totals, scenario comparison and weather-matched analysis. Added standby to operating schedule summaries, PDF parameter cards and configuration review messages. Updated the English/Swedish guide and README; no database or configuration schema change (14).
- Verification: all 29 JavaScript suites passed, including explicit cycle, thermal, tariff, weather, shared input UI, report, disabled-schedule, zero-default and invalid-input regressions. Python: 44 tests, 43 passed and one skipped. PHP CLI is unavailable; local Chromium could not launch, so actual PHP integration and live browser visual validation remain for the target installation. Installer preflight now also runs the electrical-model regression suite when Node.js is available. Run install_update.sh --dry-run before installing.

# Energy Planner v0.5.29 — bilingual documentation and landing copy

- Reorganise both languages into Quick start, User guide and Model reference, with 17 matching, consecutively numbered chapters, searchable grouped contents and all existing context-sensitive help anchors preserved. Introduce simplified fixed-power/cycle models and advanced thermal modelling; explain W, kWh, H, C and COP early.
- Clarify actual navigation, shared property settings, model estimates versus live/recorded readings, measured validation, automatic calibration, and modelled variable costs versus electricity invoices. Preserve the detailed model equations, worked examples and limitations. Use Energiplanerare / Energy Planner consistently. Explain manual electricity support (default zero) separately from the legacy informational 2026 calculation.
- Document electricity price (öre/kWh) rather than cost on price-axis labels in both languages, and clarify equal phase splitting in the HomeWizard and PDF-report guide. Move internal engine/version, legacy migration and database details to README. Remove older UI screenshots from the guide; retain them and their landing-page preview functionality.
- Landing page: explicitly describe simplified and advanced modelling; remove only the demo-reading statement from the general hero disclaimer. Retain the Try Demo button and disclosures within the demo and guide, the existing layout and other account/landing functionality.
- No changes to underlying calculations, stored data, defaults, schedules, measurement history or database schema (14). Retains the v0.5.28 installer-test hotfix. Existing supported direct upgrade paths and backup verification are updated for this version.
- Verification: all 29 JavaScript regression suites passed, including a new bilingual documentation structure, terminology and help-link check. Public standalone and documentation inline JavaScript syntax checked; HTML structure and language chapter counts verified. Python: 44 tests, 43 passed and one skipped. PHP CLI is unavailable and Chromium could not launch in this build environment, so full PHP integration and live visual/browser tests must be completed on the target server. Run install_update.sh --dry-run before installing.

# Energy Planner v0.5.28 — phase rated power and expanded demo

**Installer test hotfix:** The expanded five-appliance, three-room demo revealed an obsolete hard-coded count/index in the shared-appliance PHP preflight fixture. The test now identifies the new appliance by its stable ID, derives expected inventory and room counts from the initial seed, and checks that unrelated devices, sibling schedules, calibration and deletion still behave correctly. The mandatory test is retained; no application logic, data, schema or runtime version changes. The user's server confirmed the demo test passes, but the original fixture failed before installation. PHP CLI is unavailable in this build environment, so rerun the mandatory dry run on the target server.

- HomeWizard Live Monitor L1–L3 and the PDF electricity mains section now sum configured maximum electrical power for all saved appliances assigned to each phase, regardless of modelling status or operating schedule. One-phase appliances contribute their full rating; two-/three-phase appliances contribute half/one-third to each assigned phase.
- Both views explicitly state that an equal load split is assumed, not verified wiring or measured simultaneous load. The asterisk denotes missing configured power, not merely a multiphase appliance. Unknown phase counts remain separate; None is excluded. Historical measured current/power, saved ratings, phases, groups and existing property/configuration data are unchanged.
- Fresh isolated demo sessions add a 55-inch TV (100 W while on 18:00–22:00, 0.5 W standby), a fridge-freezer (300 W maximum, 20 W continuous modeled average) and cooker (7,000 W maximum, 1.5 kWh daily cycle at 17:00, hypothetical three-phase assignment). The 10 m² kitchen joins the existing living room and bedroom; both demo scenarios share all five appliances.
- English/Swedish documentation, version-labelled assets, backup verification and direct upgrade from v0.5.27 updated. No schema change (14).
- Verification: 28 JavaScript regression suites passed, including phase distribution, missing values, exclusions, both languages, and new demo energy modelling; all standalone JavaScript syntax checked. Python: 44 tests run, 43 passed, one skipped. PHP CLI and Chromium are unavailable here; PHP integration and live visual checks are deferred to the target server. Run install_update.sh --dry-run before installing.

# Energy Planner v0.5.27 — defaults, manual energy tax and landing previews

- Enlarge all landing-page illustrations in a responsive native dialog with a full-size link, backdrop, Escape and close-button dismissal. Existing compact landing layout and bilingual previews remain.
- Energy tax is exclusively manually configured per property and applied unchanged for all calendar dates. New properties start at 36.0 öre/kWh excluding VAT. Preserve saved numeric rates, even zero; old configurations without a numeric rate need one entered before total cost can be shown. Municipality is informational only. Removed automatic tax calculation, tax-year and reduced-tax detection, and the automatic/manual status label.
- New properties use a consistent reference climate, empty high-tariff month and weekday selections, and the current Stockholm model calendar year. The year remains editable, since calendar-based annual and monthly schedules depend on it. Daily overview uses actual dates.
- Central private `defaults.json` supplies new property, room and appliance defaults and new account category definitions. Existing saved settings and historical compatibility fallbacks are not rewritten. Administrator defaults management remains deferred.
- No database schema change (14); v0.5.26 upgrade does not migrate stored data. The installer and backup verification now include the default template and landing preview script.
- Verification: all 28 JavaScript regression suites passed, including central defaults, fixed cross-year and zero tax, missing rates, and preview control behavior. Python: 44 tests run, 43 passed, one skipped. All standalone and rendered inline scripts passed syntax checks. PHP CLI and Chromium are unavailable on the build machine, so PHP integration tests and live browser visual verification could not run here. Run `sudo bash install_update.sh --dry-run` on the target server before actual installation.

# Energy Planner v0.5.26 — Property energy management and analysis

- Retain Energy Planner / Energiplanerare as the bilingual product name, with the description Property energy management and analysis / Energihantering och analys för fastigheter. Update the landing page, dashboard title, browser title, documentation and model report identity.
- Keep the existing dark landing page, responsive four-feature design, registration rules, demo and sign-in; replace heating-led messaging with energy modelling and costs, planning scenarios, live electricity monitoring, and property/appliance management.
- Replace the hero art with an illustration of whole-property electricity use. Feature previews use the existing documentation screenshots and the HomeWizard demo phase chart generated from the production chart renderer and simulated readings. The existing screenshots are illustrative examples from an earlier interface version, not new live captures. Switch previews with the language selector.
- Present measured data separately from modelled estimates on the landing page and in the documentation; retain the explicit model-only disclaimers in forecast views and the report. Include optional HomeWizard connection and model validation in the getting-started text.
- Deploy every referenced landing image during an upgrade and verify image presence. Full backups for v0.5.26 include these assets. Upgrade from v0.5.25 (schema 14) does not migrate or change stored data; earlier supported upgrades retain their existing migrations. No model, tariff, HomeWizard logger, account or schema changes.
- Verification: all 26 JavaScript regression suites passed, including landing-page localization and authentication-control checks. 43 Python tests passed, one skipped, including schema-14 preflight, backup and image overlay. Standalone and inline JavaScript syntax checked. PHP CLI and the Chromium executable are unavailable on the build machine, so PHP integration tests and live visual/browser verification could not run here. Run install_update.sh --dry-run on the target server before installing.

# Energy Planner v0.5.25 — initial view defaults and account-wide categories

- Open by default: daily hourly temperature/price/cost graph, monthly modelled consumption graph, temperature matrix, both scenario comparison panels (result when generated), HomeWizard live graph, registered appliances, space register and category list. Other previous section defaults and all manual disclosure controls remain unchanged.
- Repair the Live Monitor: choose an explicit permanent section heading, never a hidden remote pairing title; redraw the canvas on view activation and resize. Existing connection state, live measurement, phase summaries and export functionality are retained.
- Configuration review now consists of Review summary (open, including counts, coverage, electrical register status and visible no-issue/error/waiting status) and Review details (collapsed, containing the existing filters, list, and acknowledgement controls). Findings and rule engine are unchanged.
- Categories are now shared by the user's entire account, not by property. Existing assigned appliance counts/lists remain scoped to the selected property and offer account total context. Account-wide category deletion requires confirmation when assigned on any owned property. Definitions, emojis, ordering and editing are synchronized across properties; existing appliance assignment ownership, scenario status and schedules are unaffected.
- Schema 14 adds account_category_state and migrates legacy per-property definitions in property-ID order. Exact name/icon matches merge; differing definitions are retained separately with stable ID remaps when necessary. All valid assignments are kept, original property definition JSON is retained, and orphan assignment references refuse migration rather than dropping data. The installer creates a verified full recovery backup and tests the migration on a copy during dry-run. Account isolation and last-used configuration preservation are verified in Python migration tests; targeted PHP tests for runtime cross-property assign/delete are part of the target installer.
- Updated both languages and schema-aware utilities, documentation, backup verification and installer supports direct upgrade from v0.5.23 and v0.5.24. Verification: 25 JavaScript regression suites, 42 Python tests passed (one skipped), JavaScript syntax checked. The isolated browser fixture could not launch because the Chromium executable was missing; PHP CLI was unavailable. Mandatory target PHP validation remains in the installer dry run. No live deployment or live server check performed.

# Energy Planner v0.5.24 — collapsible sections

- Major workspace panels across analysis, measured electricity, properties, spaces, categories and management can be expanded/collapsed using their section headings. This includes the daily chart in its embedded document, and the thermal schedule editor groups. Newly introduced panels start collapsed. The daily operating schedule and space-editor sections now start collapsed, as do previously default-open appliance parameter groups (explicit saved group choices remain respected). Required-field navigation and explicit actions can expand the appropriate editor section.
- Existing native details, section toggles, space and category disclosure arrows use a uniform 10 × 12 px triangle, rotating down when expanded. Existing view titles, current configuration controls, main Save buttons, and the daily source note remain accessible. The monthly shared legend remains inside the chart panel so it retains the existing functionality.
- Collapsing uses presentation state only; existing nodes, input values, actions, unsaved edits, calculations and full PDF report remain intact. Newly added panel state is session-only and resets to collapsed on reload. No change to saved configuration or database structure (schema 13).
- Versioned shared disclosure assets deployed by the scoped installer; bilingual documentation and backup verification updated. Direct upgrade from v0.5.23 and existing schema-13 preference preservation verified.
- Verification: 25 JavaScript regression suites passed and syntax checked, 40 Python tests passed (one skipped). The section disclosure regression covers default closure, retained input state, accessible heading toggles, dynamic headings/panels and review navigation. PHP runtime and live server/browser checks were unavailable/deferred; the target dry run performs PHP validation. No live deployment performed.

# Energy Planner v0.5.23 — last-used configuration and monthly display

- Remember the last successfully opened saved configuration per account, including across devices and sign-ins. Fall back to the most recently modified accessible saved configuration if none is remembered or it was deleted. Read-only comparisons do not change the selection; no unsaved draft is automatically saved. Existing ownership checks apply.
- Daily overview: move the complete source note and all links below the operating schedule; no duplicate source text above the schedule.
- Monthly overview: one shared interactive legend toggles both the monthly line chart and annual pie; percentages are based on selected annual consumption. Hidden items remain available for restoring; the shaded total has its own independent toggle. The four summary cards follow the selection.
- Monthly consumption table: grey out hidden appliance rows, retain their original values, and recalculate monthly and annual totals and the consumption-weighted high tariff share using only shown appliances. Existing sorting and inactive-row control remain intact. Model calculations, configured appliance status and full-configuration PDF report are unchanged.
- Schema 13 adds only the account-owned preference table on upgrade from schema 12, with deletion cascading and backup/restore support. Existing saved configurations, property data and measurements are preserved. Update bilingual documentation, asset versions and all schema-aware account/installation utilities.
- Verification: 24 JavaScript regression suites passed, JavaScript syntax checked, and 39 Python tests passed (one skipped), including direct v0.5.22 migration, preference backup and restore, and selection deletion. PHP runtime unavailable in this build environment; the installer dry run performs mandatory PHP validation on the target server. Live server/browser checks and automatic monthly HomeWizard import remain deferred. No live deployment performed.

# Energy Planner v0.5.22 — daily schedule and Properties layout

- Daily overview: the collapsible schedule now uses the normal themed panel styling, foreground and muted text colours, section-heading typography and a leading expansion indicator. Its bilingual title is **Daily operating schedule / Dagligt driftschema**. The open-by-default state, schedule controls, timeline, model inputs and calculations are unchanged.
- Fastigheter / Properties: move the existing view header above the management and thermal-default panels. Display the selected property name alongside the existing add and rename controls, including when switching or renaming properties. Place the single property-only save action and its status in the heading row; remove the separate save panel. Preserve existing help and all editable form fields.
- Enable the property-only save button only when shared property settings are dirty and the current property is writable. Clean, loading/busy, unavailable and conflict states cannot trigger the button; scenario-only changes do not enable it. Property renaming, save confirmation, revision checks, shared property settings and main configuration Save use existing handlers.
- Bilingual labels/documentation, visible version, embedded iframe and static asset cache versions updated. Schema 12 unchanged; installer, restore and backup support the new release and direct upgrade from v0.5.21. No changes to the HomeWizard logger, energy calculations or saved data.
- Verification: all 23 JavaScript regression suites passed, including a new property-page test exercising production DOM placement, dirty state, property switching/renaming display, and bilingual schedule styling, and JavaScript syntax checks passed. Python tests: 38 passed, 1 environment-dependent test skipped; includes simulated v0.5.21 dry-run and v0.5.22 backup verification. PHP runtime was unavailable; mandatory PHP checks remain in the target installer dry-run. Live server/browser verification and direct monthly HomeWizard import remain deferred. No live deployment was performed.

# Energy Planner v0.5.21 — interface refinements

- Remove the duplicate listing of active modelled appliances above the daily chart; leave the explanation and legend in place.
- Compact annual-share pie legend with wrapping appliance names and aligned percentages, retaining descending consumption and matching colours.
- Monthly consumption defaults to Total kWh descending and appliance name ascending for equal totals. Inactive/unused rows sort as zero; missing active model results remain last. Manual sorting remains.
- Model details is truly blank when not entered; remove the untranslated placeholder and preserve stored values and clickable URLs.
- Appliance category rows expand/collapse, initially collapsed. Show saved appliance assignments alphabetically with their current room, status and direct editor link. Existing editing, ordering, deletion and saved assignment counts remain intact.
- Configuration review adds a dynamic Finding type dropdown (including specific parameter details where applicable) with counts responsive to the other filters. A resolved selection stays at zero until reset. 
- Temperature matrix regression coverage verifies the existing daily/hourly relation at all 21 temperatures, using real model results and the reported daily values, in both languages.
- Existing model calculations, database schema 12, property data and installer rollback behaviour are unchanged.

# Energy Planner v0.5.20 — Configuration review repair

- Fix the existing-installation overlay to deploy both review JS modules; verify that all local scripts referenced by the installed pages exist, before switching to the staged release.
- Keep visible diagnostics if the review cannot initialize, configuration data is not ready, the register request fails, or a review calculation throws. Show completed check coverage and an explicit all-clear only when the electrical register has also been checked.
- Differentiate no matching filters and acknowledged findings from zero findings. Keep the existing review rules and editor links, with no change to configuration data or model calculations.
- Backups from v0.5.20 require both modules; v0.5.19 backups remain restorable for repair. Database schema remains 12.
- Regression tests run the actual overlay and check the actual review UI with its real rule engine, simulated register and draft data.

# Energy Planner v0.5.19 — configuration review and model details

- Management → Configuration review identifies missing and potentially inconsistent inputs across active and inactive appliances, other statuses, spaces and property settings. Model-dependent checks distinguish no enabled schedule, disabled thermal schedules, and disabled operating months. Saved phase/group information is read separately; unknown phase differs from None. Errors, warnings and suggestions can be filtered and searched; each finding opens the relevant existing editor.
- Warnings and suggestions can be acknowledged and restored in the current browser, scoped to a property or configuration according to the finding. Errors cannot be hidden by acknowledgment. The review changes no configuration or model calculation.
- Optional Model details field under the appliance name, with multiline text and clickable HTTP(S) links. Property-wide, persisted by stable appliance ID, included in backups and active appliance report cards; existing names and model calculations unchanged.
- Bilingual documentation; database schema remains 12. Upgrade from v0.5.18 supported.
- Verification: 18 Node test suites, 36 Python tests passed (one skipped), JavaScript syntax checked. PHP and live browser runtime unavailable in the build environment; use the installer dry run to run mandatory PHP tests on the target server.

# Energy Planner v0.5.18 — property thermal defaults and phase register

- Property and room ventilation choices extended with S, F, FT, FX/FVP, FTX, hybrid, mixed, unknown and legacy unspecified mechanical. Property default ACH (0.5/h initially) and FTX recovery efficiency (70% initially) are configurable; room ACH overrides the default. Only FTX receives automatic recovery credit. Existing saved settings remain compatible.
- Descriptive guidance for insulation, construction and exposure; no new custom coefficients or air leakage parameters.
- Phase None / Ingen distinguishes non-electrical appliances from Unknown, is excluded from electrical phase counts and unassigned phase warnings, and is exported and printed.
- Temperature matrix wraps long appliance headers, retains right-aligned numeric values and scrolls horizontally only when minimum column widths cannot fit.
- Renamed the existing VAT checkbox to Add VAT (25%) to charts and calculations (bilingual); no calculation changes.
- Schema remains 12, upgrade and backup/restore support v0.5.17 and v0.5.18.
- Verification: Node regression and new thermal/phase/UI tests, Python deployment/backup tests (one environment-dependent skip). Browser and PHP runtime tests were unavailable; run the installer dry run before deployment.

# Energy Planner v0.5.17 — appliance energy models

- Appliances → Energy model offers Thermal model, Fixed power, Consumption per cycle and No energy model. Model-dependent form controls, summaries, schedule editor, charts and report cards only show relevant settings. Existing model values/schedules are retained when switching; none is retroactively reclassified.
- Fixed power supports continuous average watts and timed weekday overrides with individual W values. Set separately from maximum/nameplate W, which remains in the electrical register. Use for fans, lights, and other timed electric loads. ACJB circulation and FTX fans can be modeled as separate appliances.
- Cycle-based models support kWh/cycle, exact duration in whole minutes, one start per scheduled run, weekdays, active months, and midnight carryover. Starts snap to quarter-hour times; energy is distributed uniformly rather than simulating actual heater/compressor peaks. Overlap invalidates a schedule. New electrical schedules use the Edit schedule dialog (not thermal drag/drop); previews are quarter-hour based. Existing thermal schedule and notes remain unchanged.
- Calculations cover daily cost and energy, monthly/annual consumption, tariff allocation, temperature scenario totals, comparison, and report. Weather matching includes fixed/cycle loads without scaling them in calibration. The existing synthetic annual model remains a fixed 365-day year; local-time schedule estimates on DST transitions are approximate. Measured load is still separate.
- Physical model inputs are property-wide and status/schedules configuration-specific. Backup/restore and direct update from v0.5.16 retain schema 12.
- For ACJB supplementary heat, configure the separate heater thermal model and a suitable calibrated background/heat-loss assumption; FTX heat recovery remains in existing room ventilation assumptions. The update does not automatically identify or split appliance entries, infer actual fans' wattage, or simulate coupled Samsung/ACJB multi-zone heat sharing.
- Verification: Node regression and new model calculation/form tests; Python deployment/backup tests (one environment-dependent skip). Browser launch and PHP runtime testing were not available in the execution environment. Run the installer dry run on the target server before installation.

# Energy Planner v0.5.16 — chart legend totals

- Daily overview: clicking a legend item now changes the background daily cost (SEK) and modelled electricity use (kWh) totals, stacked hourly costs and hover breakdown to reflect shown appliances only. Uses existing unrounded per-appliance high/low tariff calculations, including electricity support, VAT and prices. Missing selected values remain unavailable; partial days retain their marker; hiding all series shows zero. The full-model cost axis stays stable and the full hourly table is unchanged.
- Monthly overview: the legend now filters the shaded monthly total and all four top summary cards (annual use, monthly average, high and low tariff consumption). Show total continues to toggle visibility of the area independently; when enabled the scale remains based on the full configuration for comparison. The monthly table, annual-share chart and report retain full-configuration values. Restoring a legend selection restores its contribution.
- Both filters are display-only: no active/inactive status, saved schedule, appliance settings, model or persisted data is modified. Schedule notes (descriptive) remain editable and included in reports. Bilingual labels/documentation updated. Direct upgrade from v0.5.15, schema 12 unchanged.
- Verification: 15 Node regression suites passed, including canvas annotation/hover tests, missing/zero selection, monthly legend click, chart geometry, four card totals, untouched full table, model and report tests. Application Python tests: 36 passed, one environment-dependent integration skipped, including simulated direct v0.5.15 preflight and v0.5.16 backup/restore. JS syntax checked. Actual PHP runtime and full browser rendering are unavailable in this environment; the updated browser fixture is provided. Run the target installer dry-run before deployment. No live server deployment was made.

# Energy Planner v0.5.15 — UI cleanup and automatic daily data retrieval

- Daily overview: removed Schedule date, Go to schedule, Reset date range and the normal Update button. The eight-option weekday selector remains independent of the chart range and defaults to today's Stockholm weekday. Property settings is now inside the expandable Property data and rates section. Period expands into the freed space; the existing support control, source information and chart remain.
- Automatically retrieve external weather and electricity prices on initial entry when configured, range and relevant property setting changes, Stockholm date rollover and after 30 minutes while the view and browser tab are active. Failed/partial retrievals retry after 10 minutes; explicit retry is visible only on a data retrieval error. Missing configured rates still show a warning without short-interval refetches. Passed model/schedule changes continue to use cached weather and prices. In-flight changes are coalesced and superseded responses are discarded; external requests have a 20-second timeout on browsers supporting AbortSignal.timeout. No save or configuration mutation on refresh.
- Removed the stranded legacy Appliance parameters heading, the destructive Reset defaults menu action and the monthly table's Edit schedule shortcuts. Retained the safe New blank configuration action (shared inventory preserved) and the schedule editors in Appliances and Daily overview.
- Appliance & phase register keeps automatic polling, with Retry only on errors. Appliance categories reload on entry unless a form is open; measurement datasets refresh on entry and after successful saves. Both expose retry on list errors. Retained explicit saves, comparison/validation, climate normals lookup and HomeWizard baseline operations.
- Updated both languages of the documentation/README and release/version markers. Upgrade directly from v0.5.14; schema 12 unchanged. No thermal equations, data ownership, status semantics or operating schedules changed.
- Verification: 14 Node regression suites passed, including the actual async retrieval-orchestration fixture, unchanged model/report tests and weekday/refresh policy fixture. Application Python tests: 36 passed, one environment-dependent integration test skipped; includes simulated direct v0.5.14 dry-run and v0.5.15 backup/restore. JavaScript syntax checked. Chromium launcher cannot find the browser executable in this environment and PHP CLI is unavailable; browser visual and PHP runtime tests remain outstanding, and the target server installer validates PHP/Apache during dry-run. No live server deployment was performed.

# Energy Planner v0.5.14 — weekday selector and configurable category emojis

- Daily operating schedule weekday selector contains exactly Combined week and Sunday–Saturday. Removed the Selected date option and old persisted display modes. The current weekday in Europe/Stockholm is selected on page load; explicitly choosing any weekday or Combined week works as before. The separate Schedule date control in Daily overview remains an optional shortcut to a regular weekday; automatic chart/range refresh never overrides the selected weekday. Schedule and model data are unchanged.
- Under Appliance categories / Apparatkategorier, the Add/Edit form has a 32-option emoji selector with bilingual descriptions and the current icon preselected. Category rows preview the icon; saving updates the appliance explorer immediately. Default icons are retained for existing categories with no stored emoji; custom categories initially use a tag and unassigned appliances a plug. Server validation restricts the selection to the supported palette; existing property ownership and revision conflict checks remain. Metadata is stored in the existing property-wide category JSON, so the preference is shared across configurations and included in database backups/restores. No category assignment or calculation changes.
- Updated both languages of the documentation and operational README, all release markers and upgrade checks. Direct upgrade from v0.5.13; SQLite schema 12 unchanged.
- Verification: all 13 Node regression suites passed, including exact weekday values, Stockholm DST/midnight default and manual selection, strict matching client/server emoji palettes, existing/default/custom emoji mapping and workspace layout. Application Python tests: 36 passed and one environment-dependent integration skipped, including direct-v0.5.13 dry-run and emoji metadata backup fixture. Added PHP regression coverage for validated save, persistence, legacy rename and unchanged assignments, and updated the synthetic browser fixture for category emoji selection and schedule controls. PHP CLI and Chromium are unavailable here, so those runtime and visual checks remain outstanding. Run installer dry-run before deployment.

# Energy Planner v0.5.13 — full-width appliance workspace and category emojis

- Removed the 1,280 px maximum width imposed on the Appliances / Apparater workspace in v0.5.12. The two-pane grid uses the full available content width, aligned to the header's right edge. The default explorer uses about 35% on wide displays, constrained to leave at least 400 px for the editor; manual divider preferences, keyboard controls, reset, independent scrolling and narrow-screen stacking remain intact.
- Appliance list rows use category emojis instead of the status bullets: Heating 🔥, Ventilation & climate 🌬️, Hot water 🚿, Kitchen 🍳, Laundry & cleaning 🧺, Lighting 💡, Electronics & IT 💻, Other 📦. Custom categories use 🏷️ and unassigned appliances 🔌. Icons derive from stable category IDs, including current drafts, not names or translated text. Existing status text is retained with active/unknown colour cues; no data or category assignment changes.
- Updated both languages of the in-app documentation and the operational README; direct upgrade from v0.5.12, schema 12 unchanged. Models, consumption, schedules, report, logger and underlying appliance inventory unchanged.
- Verification: all 13 Node regression suites passed, including full-width rules, ultra-wide split sizing, existing preference restoration and category icon mapping. Application Python tests: 35 passed and one environment-dependent integration skipped; direct v0.5.12 dry-run/backup fixtures passed. Browser fixture now includes a 2,560 px viewport/header alignment and category-change checks; Chromium and PHP CLI are not available here, so live visual and PHP runtime tests are outstanding. Logger files unchanged and separate logger tests not rerun. Run installer dry-run before deployment.

# Energy Planner v0.5.12 — appliance workspace redesign

- Wider master–detail Appliances / Apparater layout. The initial explorer width normally falls between 340 and 380 px, constrained by available content width, with compact room and appliance entries. Search, category/inactive filters and Add appliance remain in the explorer.
- Resizable divider with mouse/touch and keyboard (arrows, Shift, Home/End); double-click or Enter resets the default. The preferred width is stored in the existing browser-local workspace preferences, never in the saved property/configuration. It is not overwritten by temporary viewport constraints. The tree and editor scroll separately on wider screens; the stacked layout on narrow screens keeps the editor in normal page flow. General and Energy model use balanced fields and wrap at small widths. Existing navigation, dark mode and all appliance controls are preserved.
- Bilingual in-app documentation and README updated. All release/cache markers agree with v0.5.12; direct upgrade from v0.5.11. SQLite schema 12, thermal/model calculations, data ownership, schedules, report content and HomeWizard/logger code are unchanged.
- Verification: all 13 Node regression suites passed, including new split-width, clamping, keyboard/pointer, preference, print/stacking and bilingual-label tests. Application Python tests: 34 passed, one Unix socket integration skipped (environment restriction); direct-v0.5.11 dry-run and backup fixtures passed. The separate unchanged logger's restart/outage fixture timed out both before and after the change; the two other logger tests passed. Chromium and PHP CLI are unavailable here, so the new browser fixture and PHP runtime/visual verification still need to run on a suitable environment. Run installer dry-run before deployment.

# Energy Planner v0.5.11 — PDF report electrical information

- Added one Electricity mains / Elcentral och faser report section with a compact L1–L3 phase summary and the saved property-wide appliance register: appliance, space, phase, group number and configured rated power. Includes inactive and non-modelled appliances; unassigned phases, missing power and incomplete totals are explicit. Multi-phase appliances count on each assigned phase without allocating their wattage. No measured load claims.
- The table directly beneath the monthly consumption chart now lists only active modelled appliances. Existing appliance parameter cards show phase and group number, matched by stable appliance ID (not names). The rest of the report maintains its existing layout and calculations. Corrected the report page-footer version to use the current release.
- The electrical register uses saved property data and needs no connected meter. If unavailable, the rest of the report remains printable with a clear note. The report never changes stored data.
- Updated the Swedish and English documentation and release metadata. No schema change (schema 12); upgrades directly from v0.5.9 or v0.5.10, including the v0.5.10 installer socket-startup hotfix.
- Verification: all 12 Node regression suites passed, including the new report fixture covering both languages, active-only filtering, ID matching, partial/multi-phase totals, unassigned values, escaped content and register failure handling. Python: 33 passed, 1 skipped (environment-dependent Unix socket integration). Chromium executable and PHP CLI are unavailable here, so visual PDF/browser and actual PHP runtime verification remain outstanding. Run installer dry-run before deployment.

# Energy Planner v0.5.10 — compact Spaces and mobile navigation (installer hotfix)

- Installer socket-test startup hotfix: connection readiness is checked by a real connection attempt rather than the presence of the socket file. The test retries missing/refused startup connections for a bounded five seconds; protocol, authorization, ZIP validation and all preflight requirements remain in place. No production service, database, model or UI code changed. Regression: 33 Python tests passed, including simulated file-not-found and connection-refused startup plus persistent error/permission checks. Actual Unix socket integration is restricted in this build environment; the installer must run the real test on Ubuntu.

- Replaced Spaces room cards with a compact one-row searchable/sortable register: name, known area, known volume, direct appliance count. Physical and combined spaces are separated. Optional manual location group metadata (blank for existing rooms) supports collapsible physical-space sections without changing thermal or schedule calculations. No automatic grouping or renamed spaces.
- Room name opens the reorganized editor with collapsible dimensions, doors/windows, thermal properties, directly assigned appliances and notes. Appliance names open their exact parameters; unsaved room changes require confirmation before leaving. Delete has moved into the editor and still uses the existing confirmed property-scoped action.
- Mobile navigation is a sticky hamburger menu with original groups/pages, current page label, touch-sized vertical links and automatic closing. Desktop navigation and preference are unchanged. Mobile register provides compact rows and search/sort controls; room editor fills the available viewport.
- Monthly Show total now defaults to checked and shows the existing total shadow immediately. Other chart/legend and inactive-table defaults unchanged.
- Updated bilingual documentation. No schema migration (schema 12); direct upgrade from v0.5.9.
- Verification: eleven Node regression suites and 31 Python fixture tests passed (one environment-dependent export test skipped). Added space-group/search/sort, mobile menu, default total shading and optional metadata fixtures. Chromium and PHP CLI are unavailable here; visual browser and actual PHP runtime checks remain outstanding. Run installer dry-run before deployment.

# Energy Planner v0.5.9 — phase summary in Live Monitor

- Moved the phase summary from Apparat- och fasregister into the existing L1–L3 cards in HomeWizard Live Monitor. Each card retains the live readings and adds assigned appliance count, configured rated power, and measured seven-day max/average current. The Total card, baseline, chart, phase register columns, sorting, CSV and verification dialog are unchanged.
- The live view refreshes the saved register and requests scoped historical statistics after checking the meter connection. No more historical-summary polling on the register page. Documentation updated in Swedish and English; direct upgrade from v0.5.8, schema 12 unchanged.
- Verification: ten Node regression suites (including merged live-card logic and scope/visibility checks) and 31 Python fixture tests passed; one environment-dependent test skipped. Browser fixture updated but Chromium runtime unavailable; PHP CLI unavailable. Run installer dry-run before deployment.

# Energy Planner v0.5.8 — compact phase register

- Three compact L1/L2/L3 summary cards: appliance count, known single-phase configured electrical power, actual current and observed max/average current over available authorized last-seven-day observations. Local history is read asynchronously and cached; remote history is supported. No new historical analysis page.
- Exactly two extra register columns: Märkeffekt / Rated power (existing maximum / selected electrical power, not verified nameplate rating), Gruppnummer / Group number (optional shared free text). The CSV export includes all six columns for all saved appliances; names link directly to appliance parameters.
- Verify phase opens a separate modal and uses two fresh scoped measured P1 observations, displays phase differences, and saves only an explicit user-confirmed phase with the latest evidence. No automatic assignment or device actuation. History gaps and missing values are not filled.
- Live chart Total is shaded behind L1–L3 and remains independently toggleable in both W and A. Existing scenarios, daily/monthly views and model calculations unchanged. Documentation in Swedish and English updated; upgrade directly from v0.5.7, schema 12 unchanged.
- Verification: all nine Node regression suites and 31 Python fixture tests passed (one environment-dependent PHP export test skipped). Added phase-summary, group CAS, stored remote verification and browser fixtures. PHP CLI and Chromium are unavailable here; PHP fixtures and browser visual checks require the target environment. Run installer dry-run before applying.

# Energy Planner v0.5.7 — daily overview and schedule

- Dagligt schema / Daily schedule now appears directly below the daily chart and hourly detail section in Daglig översikt / Daily overview. The schedule is expanded by default, collapsible, and the old navigation target resolves to the combined page.
- A schedule-date selector in the daily view uses the chart's displayed date range and Stockholm calendar dates. Today is the default when included; otherwise the most recent date is selected. Changing date follows its weekday, while the schedule selector still allows an independent weekday or Combined week. Date/weekday choices are display state only, retained for the sign-in session.
- A Go to schedule / Visa schema shortcut expands the panel and scrolls to it. The daily chart retains its full date range; weekday schedule labels remain normal-climate averages, not selected-date weather forecasts. Existing schedule editing, saved configurations and model computations are unchanged.
- Bilingual documentation, header/version markers and release compatibility updated. SQLite schema 12 unchanged; direct upgrade from v0.5.6.
- Verification: JavaScript regression tests and the daily schedule fixtures pass (calendar dates, Stockholm DST, range fallback, manual/week preview, language, session isolation, shortcut). Python fixture tests pass with one environment-dependent export test skipped, including direct dry-run migration from v0.5.6. Chromium and PHP executables were not available in this build environment; the updated browser fixture is included, and the target server installer runs PHP checks during dry-run.

# Energy Planner v0.5.6 — monthly overview

- Combined the monthly chart, annual share and monthly consumption table under Månatlig översikt / Monthly overview. Old saved navigation targets for the consumption page open the combined view.
- Added Visa total / Show total (unchecked at page load): shaded monthly sum of all modelled appliance consumption, independent of legend visibility. The axis includes the total when enabled.
- Added Visa inaktiva / Show inactive (unchecked at page load): hides inactive and legacy unused modelled rows. Sort by any column, in either direction, using raw model values; unavailable numeric values sort last. The totals row remains last. Small screens have separate sort controls.
- No change to thermal model, configuration data, HomeWizard, or schema 12. Bilingual documentation and release markers updated. Upgrade directly from v0.5.5.
- Print reports use all modelled appliance lines independently of interactive legend/total settings.
- Verification: Node.js regression and monthly overview fixtures pass; Python fixture suites pass (one environment-dependent export test skipped). Live browser layout and PHP tests could not run in the build environment because Chromium and PHP executables were unavailable. The updated browser fixture is included; run the installer dry-run on the target server before deploying.

# Energy Planner v0.5.5 — model validation and configuration-local status

- Appliance status is now configuration-local, as are schedules. Shared physical and thermal inputs, rooms, category and HomeWizard mappings remain property-owned. Status-only saves no longer prompt for or perform a property-wide update. Existing snapshot status values and all saved measurement datasets are preserved; previously overwritten statuses cannot be reconstructed. Appliances newly introduced into sibling or blank scenarios start inactive.
- All translated visible version labels use the canonical public/version.js value; server-rendered titles read the same value. The dashboard header, documentation and print/report markers now agree. Release-specific static cache keys and installer compatibility markers remain deliberately explicit.
- Model validation replaces Measured vs modelled. Primary historical comparison uses one or more completed months and 14-day initialization, with no synthetic fallback. Separate climate-normal diagnostic and collapsible dataset/advanced controls. Whole-property scope requires an estimated baseline; heating-only scope does not. Matched totals, bias, absolute error, monthly chart and CSV are based on comparable months.
- Corrected historical worker dispatch and calibration preview/application. Fit only participating heaters; apply only confirmed previewed IDs, no new configuration. Shared scale changes are backed up, while individual statuses and schedules remain unchanged. Reject disabled/unavailable IDs and stale revisions. Flat/boundary fits cannot be applied. Historical comparison checks missing weather and incomplete model inputs.
- Investigated direct HomeWizard monthly imports. Existing exports and retention cannot guarantee complete exact monthly counter boundaries. No new automatic import yet; use verified month totals / CSV until authorization, boundary and counter continuity checks are implemented.
- Updated Swedish and English in-app documentation and operational README. Schema 12 unchanged; installer supports v0.5.4 directly. No restore or copying script is required.

# Energy Planner v0.5.4 — daily thermal warm-up and disabled schedules

- Daily Overview now initializes the thermal model with the fourteen days of preceding hourly weather for the configured location. Open-Meteo's historical archive is preferred; historical forecast data fills missing hours where available. Climate normals fill remaining gaps, with the number of substituted hours shown in the model status. The historical weather sources are modeled weather, not on-site measurements.
- An explicitly disabled background schedule and disabled or empty override list are valid: annual, scenario and daily calculations return zero modeled energy. Disabled equipment is not treated as missing thermal model data or included in heat-loss calibration. Enabled schedules still require complete valid model inputs.
- SQLite schema 12 unchanged; existing data, schedules and property-wide appliance and room sharing are retained. The installer accepts v0.5.3 directly. No restore/copy script needed.
- The existing daily chart's price interval aggregation and daylight-saving-time handling are unchanged.

# Energy Planner v0.5.3 — scenario comparison and workspace refinements

Upgrade from v0.5.2 with SQLite schema 12 unchanged. No repair or copying of property appliances is needed. Earlier supported upgrades remain available.

- The comparison uses the current property's high/low network rates (öre/kWh), tariff calendar and VAT setting automatically, with no tariff inputs or displayed unit rates. Displays annual consumption, tariff allocation, variable network costs, B−A energy and cost differences, monthly cost-difference chart and monthly energy/cost table. CSV includes both energy and network cost by month. Unknown rates produce an unavailable cost, not a fabricated zero. Electricity trading, markup, tax, fixed and demand charges are explicitly excluded. Modelled electric heating only; synthetic 365-day model.
- Monthly high/low energy now aggregates the same 15-minute model results used by the annual solver. No change to heat-loss equations, schedules, room inventory or annual thermal calculations.
- Single manual energy-tax override (blank = automatic), a single property-wide save action and one Daily overview property shortcut. The read-only property-rate summary, including VAT, sits together in a collapsed disclosure. All shared settings and existing data retain their existing storage format.
- Refined workspace icons, field alignment, spacing, responsive comparison metrics, chart legends and tables. Bilingual labels/documentation maintained. Calibration measurements, sensitivity trials, per-room thermal overrides, schedule-specific notes, appliance power limitations and monitoring controls are retained as independent inputs.
- Installer recognizes v0.5.2/schema 12, backup verification and retirement script recognize v0.5.3.

## Input ownership review

| View | Input review |
|---|---|
| Daglig översikt / Daily overview | Property location, price area, tariff rates and VAT are read-only; range and session-only electricity support remain independent. |
| Dagligt schema / Daily schedule | Edits scenario-specific operating schedules using the same schedule editor as Appliances. |
| Monthly overview, consumption and temperature | Results and view filters; no second set of model parameters. |
| Comparison | Two saved scenarios only; no duplicate rate entry. |
| Calibration | Measured dataset, year, estimated non-heating baseline, weather source and trial multiplier are analysis-specific (not redundant property inputs). |
| HomeWizard | Meter authorization, time range, phase/category assignments and display controls serve monitoring; inventory is property-wide. |
| Properties | Authoritative shared location, tariff calendar/rates, climate and thermal defaults. A manual tax amount is the only override control. One separate Save property settings operation. |
| Spaces / Appliances | Room overrides and manual thermal parameters are alternative modelling modes, not duplicate requirements. Descriptive notes, windows/doors and available-power percentage remain independent metadata or modelling inputs. |
| Categories / Backups | Management and restoration operations, not duplicate property model inputs. |

The review was source-based; the original thermal model, data formats, and intentionally shared editing entry points remain available.

## Verification

Local Node.js suites (17 thermal cases, 10 analysis cases, scenario UI contract, autosave and weather calibration) and Python backend-independent migration, backup, copy, export, history, retirement and monitoring tests passed; one optional export test was skipped. PHP CLI/PDO SQLite and a working browser were not available in the authoring environment. Run the target installer dry-run before applying; PHP backend and syntax tests run there. No production data was changed in development.

## Prior release

# Energy Planner v0.5.2 — property-wide appliances

Hotfix for v0.5.1, SQLite schema 12. Installer recognizes v0.5.1/schema 11; regression test verifies the actual installed-version preflight branch and rejects incorrect schemas. No changes to the heating equations, measured data, logger or meter pairing.

- The authoritative appliance inventory is property-wide, including the stable monitor ID, name, status, room assignment, power, energy model and thermal parameters. Only operating schedules and legacy schedule fields differ by configuration.
- Ordinary saves update affected sibling configurations transactionally, back them up, and increment their revisions. Property appliance revisions prevent stale writes including Save as new. HomeWizard reads the shared inventory even without a selected configuration; phase and category assignments remain property-scoped.
- Rooms already resided in the property room catalogue; all loads, new configurations and restores continue to hydrate the current catalogue. New blank configurations keep shared appliances and rooms but disable schedules. Restoring old configurations uses their schedules for matching appliance IDs and the current property inventory; deleted devices do not reappear.
- Legacy divergent inventories are not silently merged. The separate `ops/copy_property_appliances.py` dry-run/apply tool defaults to My Home and Bas uppvärmning + Inga scheman – restored. It copies source definitions and stable IDs, retains matching schedules, creates a verified SQLite backup and per-configuration backups, and refuses unmatched-ID data loss without an explicit flag. It works before or after the upgrade. Other properties may explicitly select their own source configuration.
- Model calibration fitting remains read-only. Applying a fitted scale now requires explicit confirmation that the original and every other configuration will receive the shared parameter change. A named configuration can still be saved. Schedules are not altered.
- Bilingual notice, conflict warnings, backup reasons and documentation updated. Full backup verification, restoration, and meter-connection/retirement compatibility extended to schema 12.

## Verification

Python migration, backup/restore, scoped-copy, dry-run, rollback guards, idempotency, logger/live, export/import and retirement fixtures passed in local isolated tests. One pre-existing optional export test was skipped. JavaScript thermal regressions (17 cases), analysis, autosave and weather-calibration fixtures passed. PHP CLI/PDO SQLite is unavailable in the authoring environment: the real PHP backend fixture (including the new shared-inventory test), all PHP syntax checks and the migration on a database copy must pass on the target using `sudo bash install_update.sh --dry-run` before applying the upgrade. The live server and actual My Home database were not accessed or changed; no production browser test was performed.
