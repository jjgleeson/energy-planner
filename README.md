# Energy Planner v0.5.32 — Property energy management and analysis

See **RELEASE_NOTES.md** for the v0.5.32 development changes, installation verification and known limitations.

## My profile and documentation (v0.5.32)

The authenticated My profile / Min profil page displays the account email and a privacy link. To permanently delete the account, the user must enter their current password, explicitly confirm deletion and submit the CSRF-protected form. The action is restricted to the signed-in non-demo account, checks the session authentication version and rate-limits attempts. It removes the account in a transaction using the existing foreign-key cascades, including owned properties, configurations/revisions, rooms, appliance metadata, measurement datasets, local-meter bindings, remote connector tokens/samples and remembered-login tokens. It also clears outstanding pairing codes for its bound meters and signs out. Subsequent requests from other sessions fail authentication.

The active application database is the deletion scope, not a secure physical erasure promise. Local HomeWizard logger files and independent exports, full server backup archives and temporary operational logs are not automatically deleted. Local logging may continue. Administrators must handle removal or retention of those separately, and ensure restored historical backups do not reinstate deleted accounts or unauthorized meter history. Do not remove another property's meter history. The user-facing privacy information is linked from the sign-in page and profile.

The bilingual guide uses consistent floor-heating terminology, explains where the preliminary support estimate appears, removes repeated appliance/schedule examples, and corrects Apparatens modelluppgifter and Distribution board and phases. There is no change to the energy calculations or database schema (14). Upgrade directly from v0.5.31 with the usual dry run.

## Contextual help (v0.5.31)

All existing Help/Hjälp buttons now display a question mark. Additional contextual links beside key fields, headings and forms take the user to the relevant English or Swedish documentation topic in a new tab, without changing form values. The guides include illustrative settings and calculations for fixed-power (continuous draw and standby baseline), cycle (dishwasher, microwave and cooking proxy), thermal and register-only models, and examples for schedules, spaces, property inputs, validation and HomeWizard. The Swedish appliance model details label was renamed (spelling corrected in v0.5.32). No schema or calculation changes. The installer supports direct upgrade from v0.5.30; use the dry run first.

## Optional standby power (v0.5.30)

In Configuration → Appliances → Energy model, enter Standby power (W) / Standbyeffekt (W) for consumption-per-cycle and electric thermal appliances. Missing, blank or zero means zero. The physical input is shared within the property; status and operating schedules remain scenario-specific. Active devices are assumed connected all year, including disabled operating months and schedules. Inactive/unused/unknown/non-electric devices contribute no modelled standby. Cycle standby applies only to the exact idle fraction of each quarter-hour, including overnight cycles. Thermal standby applies only in slots with zero heating input; no useful heat or additional load during heating is assumed. The rated maximum remains unchanged. Fixed power already models standby via the continuous operating power and overrides, so its calculations and fields are unchanged. Register-only devices and wood heating ignore standby.

Annual/monthly and daily totals, tariff allocation, scenario comparisons, weather-matched analysis and report appliance cards include the new input. The database schema remains 14; JSON snapshots and existing data need no migration. Use the existing installer dry run before upgrading from v0.5.29.

## Bilingual documentation and landing copy (v0.5.29)

The in-app Documentation link now opens a three-part guide (Quick start, User guide and Model reference) in English or Swedish, with matching sections and numbering, a grouped searchable table of contents and stable contextual help anchors. The guide distinguishes simplified appliance models from advanced thermal models, estimates from HomeWizard readings, electricity prices from costs, and the manually configured electricity support deduction from the legacy informational 2026 estimate. Calculation behavior is unchanged. The landing page mentions both modelling approaches without describing the demo's simulated readings there; the demo itself retains its disclosures. All existing model examples are retained in the reference; the older interface screenshots remain available as landing-page preview assets.

### Technical reference for administrators

- The configuration JSON format/engine identifier remains v46; browser folder backups use `heating_configuration_v46.backup.YYYYMMDDHHMMSS.json`. This is independent of the application release version. Configuration imports are limited to 2 MB; browser folder access requires a supporting browser and secure context. JSON exports contain private property and appliance data.
- Legacy property-sharing conflicts from the v0.1.9 transition require the user to select the configuration supplying the shared property values and review the preview. Original snapshots and a database backup are retained; shared settings cannot be saved until the conflict is resolved. This legacy behavior is unchanged.
- The database schema remains 14. See installation, migration, logger, remote-connector and full server backup sections below for deployment and recovery details. No database or model migration is needed for v0.5.28 → v0.5.29.

## Phase rated power and expanded demo (v0.5.28)

The HomeWizard phase cards and PDF report now sum the configured maximum electrical power of all saved electrical appliances assigned to each phase, including inactive and unmodelled appliances. The model assumes an equal split among the assigned phases: full watts for one phase, half for each of two, and one third for each of three. Actual wiring and load distribution are not verified; this is not measured simultaneous load or evidence that a fuse can be downsized. Missing configured power is marked as a partial sum (*); no known power is shown as —. Unknown phases are reported separately and None is excluded. No status, schedule, power values, phase assignments, historical measurements or existing data are changed.

Fresh anonymous demo sessions include three additional electrical appliances: a 100 W LED TV (18–22 daily, with 0.5 W standby), a 300 W fridge-freezer (20 W average continuous), and a 7,000 W cooker (1.5 kWh per daily 60-minute cooking session). The fictional cooker is assigned to three phases to demonstrate the equal-split calculation. A 10 m² kitchen is added to the existing rooms; existing real properties are unaffected.

## Defaults and manual energy tax (v0.5.27)

The private `defaults.json` is the authoritative new-record template. The same server-side factory initialises the first and all additional properties, including the previous first-property reference climate, 36.0 öre/kWh excluding VAT, VAT enabled, no high-tariff days or months, and the current Stockholm calendar year. Properties receive their own saved settings immediately on creation. The model calendar year is editable; Daily overview still uses actual dates. Room creation, new appliance templates and initial account categories use the central file. Legacy model fallbacks are kept constant for old snapshots; the administrator interface is deferred. Do not treat the release defaults file as a mechanism for editing already saved properties.

Energy tax is exclusively a property-configured rate. No tax-rate table, regional adjustment, automatic mode, or postcode/year-triggered tax reset remains. Numeric stored rates, including zero, are preserved. Legacy automatic configurations that never stored a numeric rate remain unset; enter a rate in Properties to obtain cost estimates. Existing climate, tariff selections, years, category assignments, appliances, and prior revisions are not rewritten. Municipality information, when available, is informational only and does not delay or determine cost calculations. No schema change (14). The previous model-only data disclaimers remain valid.

The landing page retains its compact layout. Click any feature thumbnail or the house illustration to open an enlarged native image dialog. Close with Escape, the close button, or the backdrop; use the full-size link for browser zoom on small screens. Both languages are supported.

## Product identity and landing page (v0.5.26)

Energy Planner / Energiplanerare retains its product name. Its description is now Property energy management and analysis / Energihantering och analys för fastigheter. The bilingual landing page covers modelling and costs, planning scenarios, live electricity monitoring, and property/appliance management. Its house illustration depicts whole-property loads and a distribution panel; feature visuals are existing example application screenshots and the HomeWizard demo chart rendered using the actual chart code and simulated readings. The landing page distinguishes modelled estimates from measured data; model-only reports and forecasts retain their explicit model limitations. Sign-in, registration availability, demo and language switching continue as before. The dashboard, documentation and model report use the updated identity. No calculation, data model or database change; schema 14 remains current. The installer deploys and verifies all referenced local landing images.

## Section defaults and account-wide categories (v0.5.25)

The daily hourly temperature/consumption graph, monthly modelled consumption graph, modelled daily temperature table, both scenario comparison panels, live HomeWizard graph, registered appliances, space register, category list and review summary open by default. Review details (filters and individual findings), the daily operating schedule, hourly values and other existing sections retain collapsed defaults. All panels remain manually collapsible. The live monitor now has an explicit, always-available heading rather than the hidden pairing form's title.

Category definitions (including names, icons and order) are shared by all properties owned by the account. Appliance assignments remain scoped to each property and shared across its saved configurations. The list shows assignments for the selected property and exposes the account total; deleting a category removes its assignments in all owned properties only after confirmation if any exist. Schema 14 migration merges identical definitions in property-ID order, retains conflicting definitions as distinct categories and remaps only affected assignment IDs. The original property definition JSON and pre-upgrade backup remain available; configurations, revisions, property data and phase records are not changed. Migration refuses an orphan category assignment rather than discarding it.

## Section disclosure (v0.5.24)

In v0.5.24 sections were collapsed by default on a fresh page load; click their heading to expand or collapse. Major sections in all workspace views, including the Daily overview embedded dashboard, share one 10 × 12 px disclosure triangle; keyboard users can activate section headings with Enter or Space. The account/configuration bar and the main Save controls remain available. Existing appliance-group preferences and explicit editor navigation are retained. The controls inside collapsed sections remain in the DOM, so collapsing does not discard unsaved inputs, alter calculations or change saved data. Review links and invalid-field navigation reopen their relevant sections. Schema 13 remained unchanged in v0.5.24.

## Account selection and monthly display (v0.5.23)

The last successfully opened saved configuration is remembered on the user's account across sign-ins and devices. If no remembered configuration is available, the most recently modified accessible saved configuration is loaded. Unsaved drafts are not saved by this preference, and read-only scenario previews do not change the selection. Schema 13 adds only the account-owned selection table; existing configurations, property settings and measurements are preserved.

The daily Sources note is below the operating schedule. The monthly line chart, pie and table use one shared appliance selection, with visible-only percentages and totals. The PDF report and calculation engine retain their full-configuration behaviour.

## Schedule and Properties presentation (v0.5.22)

The expandable schedule in Daily overview is now titled **Daily operating schedule / Dagligt driftschema**, with the normal light/dark theme panel surface and section-heading typography. The schedule was expanded by default in v0.5.22, with the same weekday selector, timeline, details, interaction and calculations.

Properties begins with the **Properties / Fastigheter** heading and a single **Save property settings / Spara fastighetsinställningar** action in the heading row, rather than a separate empty panel. The management card displays the selected property name beside the existing add/rename controls. The dedicated save button is enabled only when the property has unsaved shared settings and can be saved; changes to a configuration-only schedule or status do not enable it. Editing shared settings still affects every configuration for the property after saving. The main configuration Save and the separate property rename action retain their existing behaviour. All settings, schemas and data ownership are preserved.

## Interface refinements (v0.5.21)

Daily overview no longer repeats active appliance names above the chart. The annual consumption pie legend uses compact wrapping columns; the monthly table defaults to descending Total kWh followed by alphabetical appliance name for ties. Inactive/unused rows are sorted as zero consumption without changing their displayed values; unavailable model totals remain last. Empty Model details fields have no placeholder. Appliance categories expand to show saved assigned appliances (including inactive ones), their space and status in the current configuration, with direct editor links. Configuration review adds Finding type with counts taking the other filters into account. A selected type stays selected at zero findings until reset. The temperature matrix now has dedicated regression tests confirming daily-to-hourly consistency across all 21 temperatures. No existing data or model calculations change.

## Configuration review repair (v0.5.20)

The v0.5.19 upgrade omitted both Configuration review JavaScript files when overlaying an existing installation. v0.5.20 deploys them and validates the installed dashboard's local script references before accepting the upgrade. The review now reports counts of checked active, inactive and other appliances and spaces, distinguishes loading/partial/error states from a completed review with no issues, and offers filter reset or access to acknowledged findings. If the scripts fail to initialize, the workspace shows an explicit diagnostic instead of a blank page. No changes to the database schema, existing data or energy calculations.

## Configuration review and model details (v0.5.19)

Management → Configuration review checks the active working configuration across active/inactive/other appliances, individual/combined spaces and property settings, with errors, warnings and optional suggestions, severity/status/search filters and direct editor navigation. Saved phase/group data is checked separately. No automatic corrections. Acknowledgements are browser-local by property or configuration; errors cannot be acknowledged. Appliances → General has optional multiline Model details with HTTP(S) links, shared by stable appliance ID across configurations, retained in backups and active PDF parameter cards. No new calculation inputs or schema change.

## Property thermal defaults and phase register (v0.5.18)

Properties and Spaces offer S, F, FT, FX/FVP, FTX, hybrid, mixed, unknown and legacy unspecified mechanical ventilation. Property-wide ACH (initially 0.5/h) and FTX recovery efficiency (initially 70%) are editable; room ACH overrides the property default. Only FTX receives automatic recovery credit. Older saved classifications and the existing insulation, construction and exposure coefficients remain unchanged. Descriptive guidance is included in both languages. Phase **None / Ingen** explicitly marks non-electrical appliances, excludes them from phase loads and unassigned phase counts, and is retained in register exports and reports. The temperature matrix wraps appliance names and only scrolls when minimum numeric widths cannot fit. "Add VAT (25%) to charts and calculations" renames the existing monetary calculation setting without changing its behaviour.

## Read this first

This release upgrades Energy Planner v0.1.30 (database schema 7) or v0.2.0 (schema 8) or v0.2.1 (schema 9) or v0.2.2 (schema 9) or v0.4.0 (schema 9) or v0.5.0 (schema 10) or v0.5.1 (schema 11) or v0.5.2 (schema 12) or v0.5.3 (schema 12) or v0.5.4 (schema 12) or v0.5.5 (schema 12) or v0.5.6 (schema 12) or v0.5.7 (schema 12) or v0.5.8 (schema 12) or v0.5.9 (schema 12) or v0.5.10 (schema 12) or v0.5.11 (schema 12) or v0.5.12 (schema 12) or v0.5.13 (schema 12) or v0.5.14 (schema 12) or v0.5.15 (schema 12) or v0.5.16 (schema 12) or v0.5.17 (schema 12) or v0.5.18 (schema 12) or v0.5.19 (schema 12) or v0.5.20 (schema 12) or v0.5.21 (schema 12) or v0.5.22 (schema 12) or v0.5.23 (schema 13) or v0.5.24 (schema 13) or v0.5.25 (schema 14) or v0.5.26 (schema 14) or v0.5.27 (schema 14) or v0.5.28 (schema 14) or v0.5.29 (schema 14) or v0.5.30 (schema 14) or v0.5.31 (schema 14) to v0.5.32 (schema 14). If migrating from v0.1.30, it moves the web application from `/var/www/html/energy-planner` to `/var/www/html/priv/energyplanner`. Existing v0.2.x deployments remain at their current location. The new URL is **https://oact.io/priv/energyplanner/**. The old /heating route redirects to the new route. The existing private PHP and data directories retain their names. Other websites, parent .htaccess files, virtual hosts, TLS configuration and unrelated services are not changed. Apache is configuration-tested and gracefully reloaded; the application alone is denied access during migration.

The installer requires Ubuntu, Python 3, Apache 2, PHP 8.3 CLI and FPM with PDO SQLite, and the existing application layout. Install directly from v0.1.30 or upgrade v0.2.0, v0.2.1, v0.2.2, v0.4.0, v0.5.0, v0.5.1, v0.5.2, v0.5.3, v0.5.4, v0.5.5, v0.5.6, v0.5.7, v0.5.8, v0.5.9, v0.5.10, v0.5.11, v0.5.12, v0.5.13, v0.5.14, v0.5.15, v0.5.16, v0.5.17, v0.5.18, v0.5.19, v0.5.20, v0.5.21, v0.5.22, v0.5.23, v0.5.24, v0.5.25, v0.5.26, v0.5.27 or v0.5.28; no intermediate release is needed. Do not run this on other installed versions. A fresh installation is supported on an already configured Apache/PHP 8.3 HTTPS host; see below. The package is not an OS installer.

The HomeWizard logger remains a separate background service, so collection is independent of page visits. It is not replaced on upgrade. The live chart reads a sanitized cache created from the local logger's recorded measurements; it never exposes credentials or reads arbitrary URLs. The existing one-local-logger binding is unchanged. Remote customers can now use a separate outbound HTTPS Python connector on their own LAN; one active local or remote source per property. The connection is stored with the user's property in SQLite; the existing HomeWizard API token remains in the logger's protected config, not exposed to the browser. Account login and meter authorization are separate.

## Daily overview
Daily overview (Daglig översikt) contains the editable operating schedule immediately below the daily chart and hourly data. It is collapsed by default and can be expanded using its heading. The weekday selector contains only Combined week and Sunday–Saturday; on page load it defaults to the current weekday in Stockholm. Changing the chart period never changes the selected weekday. The preview is display-only, not part of a saved configuration. Period kWh labels remain climate-normal mean weekday consumption across active months. The original source links and caveats are collected at the bottom, below the operating schedule.

The chart retrieves weather and electricity prices automatically on entry when needed, when the Period selection changes, when relevant property settings change, at a Stockholm calendar-day change and when data is at least 30 minutes old while the view and browser tab are active. An unsuccessful/partial retrieval is retried after 10 minutes while active; a Retry data retrieval button is available when an error is reported. Requests in progress are coalesced, and results from superseded requests are discarded. Model/schedule edits still recalculate with cached weather/prices immediately. Refresh and Retry do not save or change any configuration. No location or price-area data are fetched until configured. The Property settings link is inside the expandable Property data and rates section. Manual electricity support and the preliminary estimate are unchanged. The former Schedule date, Go to schedule, Reset date range and Update controls have been removed.

Click an appliance in the daily chart legend to hide/show it. The hourly stacked costs, background daily kWh and SEK annotations and hover values are recalculated from the visible appliance results, including the original high/low tariff weighting. Missing values remain unavailable and partial-day totals are marked; a deliberately empty selection is zero. The hourly table, configured appliance status, saved schedules, model results, per-kWh price and temperature lines remain unchanged. The cost axis stays on the full-model scale for comparison.

## UI simplification (v0.5.15)
The legacy Appliance parameters heading and unsafe Reset defaults action have been removed; New blank configuration retains the existing shared appliance inventory. Monthly overview no longer provides Edit schedule links; use Appliances or the daily schedule instead. The Appliance & phase register still polls every five seconds, with a retry control only when an error occurs. Appliance categories reload on entry when no edit is in progress; the measurement list refreshes on entry and after saves. Failed list retrievals expose an explicit retry. Existing Save, Save as new, Save property settings, climate lookup, comparison, and manual baseline actions remain. No database schema, model, schedule, or saved-property data change.

## Monthly overview
The monthly overview combines the appliance chart, annual share and monthly consumption table. **Show total (Visa total)** is on by default and shades the sum of the visible modelled appliances’ consumption in kWh behind the individual chart lines. One shared legend filters both charts, the shaded total, and the four summary cards (annual, monthly average, high and low tariff consumption). The pie shows selected appliances’ shares of the selected annual kWh. Hidden entries remain in the legend for re-enabling, and their table rows are muted while retaining their original values. Monthly and annual table sums and the consumption-weighted high tariff share exclude hidden appliances. Hiding every series yields zero selected consumption; restoring it restores its contribution. Show total independently controls only the shaded total. The legend does not change saved appliance status, model settings or PDF reports. **Show inactive (Visa inaktiva)** is off on load and hides inactive and legacy unused modelled appliances; missing active model values remain visible. Sort any column by clicking its header, or use the compact sort controls on small screens. Values use unrounded numeric sorting; missing numeric values stay last, and the total row stays at the bottom. These are display controls only and are not saved to the configuration. Reports continue to show their own complete modelled chart.
 
## Appliances workspace (v0.5.13)

On wider screens the appliance explorer and editor use the entire available content width, aligned to the right edge of the header. The default explorer uses about 35% of the workspace, with a 340 px target minimum when space allows and a minimum 400 px editor width. Wide displays no longer have a fixed 1,280 px workspace cap. Existing custom divider preferences are respected; reset to restore the proportional default. Appliance rows show the assigned category as an emoji instead of the status bullet. Built-in categories retain their default icons; custom categories initially use a tag and unassigned appliances use a plug. In Appliance categories, Edit or Add category includes a 32-option emoji selector. Saving changes that category’s icon immediately for the property across its configurations; backups include the stored metadata. Active/inactive/other status remains explicit in the row text. No category assignment changes are made. Search, category and inactive filters, and Add appliance are inside the explorer. The two panes scroll independently. Drag the divider or focus it and use Left/Right arrows (Shift for larger increments; Home/End for limits); double-click or press Enter to reset. Width is a browser-local display preference, not part of a property or saved configuration. On narrow screens the two panes stack and the editor scrolls with the page. All existing appliance fields, data ownership, schedules and calculations remain unchanged.

## PDF report (v0.5.11)

The table below the monthly report chart contains only active modelled appliances (including active appliances with unavailable results or zero consumption). Existing active appliance parameter cards show phase and group number, matched by stable appliance ID. A single Electricity mains / Elcentral och faser section contains the saved property-wide phase summary and appliance register, including inactive and non-modelled appliances. Rated power is configured electrical power, not a separately verified nameplate value. Known configured power is divided equally between each appliance’s assigned phases and summed per phase; the equal split is an assumption, not a verified load distribution. Missing values are shown explicitly. This is not a measured simultaneous-load analysis. The saved electrical register does not require a connected meter; if unavailable, the model report remains printable. Unsaved appliance changes do not alter the saved register.

## Configuration comparison

Compare two saved configurations for the current property using the current shared appliance inventory, rooms, tariff calendar, network charges and VAT setting. Scenario-specific status and schedules can differ. The comparison shows energy, annual and monthly variable network cost and differences, tariff allocation and device-hours below setpoint. Rates are entered only in Properties (öre/kWh excluding VAT). Missing rates leave cost unavailable, not zero. Electricity trading, supplier markup, energy tax, fixed and demand charges are excluded. Results are model estimates, not actual bills.

## 1. Upgrade existing server

Upload and extract this ZIP outside the web root (e.g. in your SHARE folder). The package folder is `energy_planner_v0.5.32`.

```bash
cd /home/nonroot/SHARE/energy_planner_v0.5.32
sudo bash install_update.sh --dry-run
```

**Read the dry-run output.** Make sure nobody is editing the Energy Planner while upgrading. Stop if any test fails or the current layout/version differs. If checks pass:

```bash
sudo bash install_update.sh
```

The installer creates a verified full pre-upgrade ZIP and retains original code, database snapshot and app Apache config under `/var/backups/energy-planner/v0.5.32-pre-*`. It automatically rolls back the app changes on an installation failure. Do not manually move the web directory or delete these recovery files. After upgrade, open the new URL, sign in, check your saved scenarios, properties, rooms, Notes, dashboards and permissions. Existing sessions may require a new login. If your own parent priv/.htaccess has special restrictions, it is retained; verify access before retiring anything.

## 1a. Repair divergent appliance lists

Schema 12 stores a single property-owned appliance inventory. Physical and thermal appliance fields, room assignments, categories and HomeWizard metadata are shared. Status and schedules (including active months, background temperature/enablement and overrides) are configuration-specific. Existing saved snapshot statuses are retained; status-only edits do not increment shared appliance revision. New appliances in other scenarios and blank scenarios start inactive, with schedules disabled. Rooms and their geometry/notes already use the property room catalogue. Phase assignments, categories, meter connections and telemetry already belong to the property.

The update deliberately does not choose between conflicting older appliance inventories. To repair the exact property **My Home** using **Bas uppvärmning + Inga scheman – restored**, close open browser tabs and run from the extracted release folder:

```bash
sudo python3 ops/copy_property_appliances.py
```

This is a dry run. Verify the source, device counts and unmatched IDs. If no unmatched destination IDs remain:

```bash
sudo python3 ops/copy_property_appliances.py --apply
```

If IDs differ, an optional dry run with `--match-exact-name-room` retains status and schedules only where the name and room ID match exactly and uniquely on both lists. Repeat that flag on apply if the preview is correct. If unmatched destination appliances remain, the script refuses to apply without the explicit `--allow-unmatched` option, because those appliances and their schedules will be removed. Newly added appliances have disabled schedules in other configurations. The source's stable IDs become authoritative, so the existing HomeWizard phase and category assignments associated with those IDs follow the appliances; no meter pairing/history or other properties are modified.

The script accepts schemas 11, 12, 13 and 14. It creates a verified full SQLite backup in `/var/backups/energy-planner/` and stores a configuration backup for every changed target within the same transaction. The database path defaults to `/var/lib/energy-planner/energy.sqlite`; use `--db` only if installation uses a different path. Other properties can use explicit `--property`, `--source` and optional `--property-id`. Do not edit in the old application between repair and upgrade. Open the updated app only when both operations have succeeded.

For other legacy properties, if conflicting appliance lists exist, loading a configuration offers a deliberate source choice. Choosing it replaces the other inventories, preserving status and schedules by matching IDs only; cancel to inspect another config or use the more detailed migration script. A property with uniform lists needs no explicit repair. Ordinary configuration restores use current appliance and room definitions, not historical ones; full installation backups still preserve the database and application as a whole.

## 1b. Public Demo

Click **Demo** beside Sign in on the landing page. There is also a Demo button in the login card. No email, password or registration is required. Each guest receives a separate disposable SQLite database, with one modelled 55 m² sample property, three rooms and five appliances: a 1,100 W electrical-input air-source heat pump and 100 W LED TV in the 30 m² living room, an 800 W electric radiator in the 15 m² bedroom, and a fridge-freezer and cooker in the 10 m² kitchen. Sample schedules, climate and electricity rates are illustrative. All five appliances appear in the phase register with illustrative assignments; there is no real HomeWizard connection or historical export in Demo. The simulated phase chart uses local synthetic readings, and the alternative sample scenario uses the same physical appliances with different temperature schedules.

Guests can edit the example, use the normal planner views and save configurations for their session. Demo sessions expire after two hours or sign-out. Expired databases are inaccessible and cleared on the next demo creation/access; no demo user or configuration is put into the real database. Full backups exclude the disposable demo-sessions directory. Rate limits and a cap of 40 concurrent demos limit storage/CPU abuse. The normal user database and login are unchanged.

## Appliance categories and energy model

Open **Configuration → Appliance categories** (Konfiguration → Apparatkategorier). The eight defaults are Heating, Ventilation & climate, Hot water, Kitchen, Laundry & cleaning, Lighting, Electronics & IT, Other. Add, rename, reorder, or delete definitions across all properties of the current account. Deletion of an assigned category requires confirmation across all the account’s properties and only removes the category assignments – it does not delete appliances. Each appliance is assigned a category in **Configuration → Appliances / Apparater**, using the usual configuration Save. Assignments are shared across all saved configurations of the property, independent of phase or thermal model. Existing category values migrate exactly (translated to the new names); appliances without a category remain uncategorised. Category definitions are saved immediately in the management page.

General appliance fields (name, room, status, rated power and category) are separate from the energy model. New appliances start with no energy model; existing appliances retain their existing models until deliberately changed.

- **Thermal model:** existing heat pump/radiator/floor heating calculations and thermal schedules.
- **Fixed power:** enter average operating watts for continuous operation or use weekday/time periods with independent power values (including zero). Periods override the continuous setting. Use this for ACJB circulation and FTX fans; nameplate rated power remains separate.
- **Consumption per cycle:** enter kWh per cycle and duration in whole minutes; schedule one start for each cycle and select weekdays. Start times use 15-minute increments; the entire cycle is integrated uniformly over its exact duration, including after midnight. Overlapping cycles are rejected. Active months apply at cycle start. This is an average energy estimate, not the instantaneous wattage profile.
- **No energy model:** register-only; no modeled consumption.

The two electrical schedules are configuration-specific, whereas physical model inputs are shared across the property's configurations. Switching model type preserves the old schedule and model inputs without interpreting the old thermal periods as electrical cycles. Daily/annual totals, costs, tariffs, comparison and reports include ready active models. Weather-dependent thermal fitting adjusts only thermal inputs; fixed/cycle estimates are unscaled. Use the existing FTX ventilation characteristic for thermal recovery and a separate fan entry for electrical use. ACJB electrical backup can be modeled as a separate thermal radiator with a calibrated supplementary heat-loss/background assumption. Central multi-zone heat sharing between Samsung and ACJB is not automatically simulated; avoid overlapping heating models or double-counting. No existing ACJB/FTX entries are automatically split or reclassified.

Full system backups include category definitions and assignments. Scenario backups / standalone configuration JSON contain scenario data and stable IDs, not account-wide category definitions or property-specific assignments; restoring a scenario deliberately does not undo category management. Use a full verified backup for migration to another server.

## 2. Connect HomeWizard

If your existing logger is running, run on the server:

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py
```

Select the appropriate property in Energy Planner. Open **HomeWizard Live Monitor**, click **Connect to HomeWizard**, and paste the short-lived single-use code shown in your terminal. It expires in 10 minutes. No HomeWizard cloud login is needed. The local meter identity is verified and bound to that property. If a meter is already assigned, disconnect it from the previous property first. Only the server administrator should create pairing codes. Do not share codes publicly.

The live chart offers W/A, the L1 (red), L2 (green), L3 (blue) and total lines, clickable line toggles, 16/20/25 A per-phase references and baseline comparison. By default, the chart fills with samples from that authorization onward. With historical authorization the current 15-minute window may include earlier samples; older household measurements remain in the logger history. Samples refresh approximately every 5 seconds; missing/stale readings are not estimated. The chart is read-only and not an electrical protective device. The Appliance Register shows the property-wide appliances, room assignments, phase assignments and categories regardless of the selected configuration. No independent monitored-only appliances can be created. Unsaved planner changes are not synced until saved. Model estimates remain separate from measured meter data; phase increments cannot automatically identify a particular appliance without additional evidence.

For a fresh server or another local meter: first install/configure the bundled logger from `logger/` according to its README. If a logger is already installed, do not reinstall it merely to pair. The server must have local network access to the meter; enable the meter's local API via HomeWizard, and complete device authorization if API v2 is used. Pair by the same CLI/UI procedure. If replacing the meter, disconnect the old assignment before changing the logger configuration. Old measurements are retained; do not combine histories from different meters for analysis without distinguishing them.

## 2a. Reuse/migrate existing HomeWizard measurements

If all old measurements stored by the current logger belong to this same property and meter, pair using:

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py --include-existing-history
```

This authorizes the existing daily CSV/CSV.gz files under /var/lib/homewizard-logger for the property selected during pairing; no duplicate copies, database conversion or destructive import. If already paired, the command prints the existing property ID. Rerun with that ID explicitly, e.g. (replace 123 with the displayed ID):

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py --include-existing-history --property-id 123
```

If different meters/properties have used the same logger folder, **do not grant the entire history**. Use --history-from YYYY-MM-DD (Stockholm date) instead, only from a date verified to belong to the correct property. New pairing without historical authorization grants access only to samples from the connection time. The historical authorization is saved in the property's database record and backed up normally.

### Spaces and mobile navigation (v0.5.10)

Spaces uses a compact searchable, sortable register with one row per room: name, known area, known volume, and directly assigned appliance count. Physical and combined spaces are separated. Optional user-entered Location group / Platsgrupp in the room editor creates collapsible physical-space groups; existing rooms start ungrouped. Combined spaces are not counted as additional physical floors; their dimensions are derived from member rooms. Unknown dimensions are shown as missing, not estimated. Grouping metadata is property-shared, included in normal snapshots and backups, and has no effect on models or schedules.

Click a room name to open the existing editor, now divided into collapsible Dimensions, Doors and windows, Estimated thermal properties, Appliances and Notes sections. Delete is in the room editor and still requires confirmation. The Appliances section opens the exact directly assigned appliance; unsaved room changes require confirmation before leaving. Saving room edits remains immediate at the property level. On mobile, the register becomes a compact stacked list with sorting controls, the editor fills the viewport, and the navigation becomes a sticky menu that uses the original page buttons and closes after selection, outside click or Escape. Desktop sidebar and its compact preference are unchanged.

### Phase summary and register (v0.5.10)

The existing L1–L3 cards in HomeWizard Live Monitor combine live power, voltage and current with assigned appliance count, configured rated electrical power per phase, and observed maximum and sample-weighted average current over the available last seven days. The Total card is unchanged. The appliance and phase register has no separate summary. The local bridge calculates the authorized range in a bounded background job and caches it for five minutes; remote statistics query the active connector's authorized samples. Missing values are excluded, not interpolated. The observation range is shown; it does not imply continuous coverage. Demo has no measured statistics or verification. The configured maximum / selected electrical power is shown as rated power (not a verified nameplate rating); multiphase ratings are assumed equally split among assigned phases; actual load distribution is not verified. Unknown phases are reported separately; missing ratings mark a partial sum.

The register has exactly six columns, adding rated power and optional group number. Group numbers and the last manual verification are property-scoped metadata in the existing phase register; no database schema change. CSV exports the full saved register. Clicking an appliance opens its parameters. The separate Verify phase dialog captures two real readings within the current 15-minute history, shows differences and stores the manual phase confirmation; manual phase edits clear the evidence. No automatic appliance switching or phase attribution. Total in Live Monitor is a toggleable fill behind the phase traces.

In the Live Monitor tab click **Export data / Exportera data**. Select inclusive start/end dates and resolution (1 s, 10 s, 30 s, 1 min, 5 min, 15 min, 1 h, 1 day). Default 10 s. The ZIP contains homewizard.csv and metadata.json. Exports are asynchronous with progress and a download, do not stop the collector, and never modify the original files. Limit each request to 7 days at 1 s or 31 days at other resolutions; use multiple exports for longer ranges. The 1 s option retains original poll rows, which may have irregular timestamps or failed polls; no synthetic 1 s readings. Longer resolutions use successful-poll arithmetic means, per-field sample counts, observed power/current peaks, last valid cumulative-energy-counter values and poll/error counts. Empty intervals are omitted, missing values remain blank; daily bins use Stockholm calendar days and shorter bins are UTC aligned. In particular, average current does not establish a safe fuse size. The metadata describes partial bins and the actual number of input/output rows.

Exports are temporary private ZIPs (one running export at a time; short-lived jobs). No web-accessible export directory or system-wide service is created. If a browser download is interrupted, recreate the export. New application backups still capture the complete original logger history, not export jobs.

### Optional: recover older files that actually are missing on the server

Only use this if a previous raw logger ZIP or original p1_YYYY-MM-DD.csv file contains complete historical days that are absent from /var/lib/homewizard-logger. It is not necessary for ordinary upgrades. Never import resampled 10-second exports into the raw logger history.

```bash
sudo python3 /usr/local/share/energy-planner/ops/import_homewizard_history.py /path/to/old-raw-export.zip
```

Check the proposed missing days and confirm all source data is from this same meter/property. If correct:

```bash
sudo python3 /usr/local/share/energy-planner/ops/import_homewizard_history.py /path/to/old-raw-export.zip --apply --confirm-original-complete-days
```

Different existing days cause a refusal. Identical days are skipped. The importer adds only missing historical days with original logger headers and timestamps and compresses them without modifying measurement values. It cannot prove a file has every expected observation; you must verify original provenance/coverage. Today's live file is never imported. After importing, take another full backup.

## 3. Unified appliance register

During upgrade, every existing monitor-only register item is added to each saved configuration for the same property as an inactive appliance with the original ID, name, room assignment (where valid), phase and category. A property with no saved configurations receives a blank inactive-appliance configuration. Uncertain name matches are never merged. If the migration would exceed the existing 200-appliance limit or snapshot size, it refuses the upgrade without changes. Existing historical configuration backups remain unchanged; the full pre-upgrade backup retains all original register entries.

Create, rename or delete appliances only in **Appliances / Apparater**, then save; this updates every configuration in the property. Other configurations retain their status and schedules by appliance ID. The phase register assigns phase only, with automatic saving; inactive devices can be included. Names, rooms and categories are read-only here. Independent add/link/delete and legacy register import/mapping are no longer provided. If you have not imported a standalone register yet, use an earlier compatible release before upgrading, or manually add its devices through Appliances. Do not retire a legacy register before all entries have been verified and backed up.

## 3a. Remote customer connection (pilot)

1. Create/sign into a normal account, save a property, open HomeWizard Live Monitor and choose Connect to HomeWizard → Remote P1 meter.
2. Create a connection. Copy the one-time connector token and the HTTPS ingest URL shown on screen. Download `remote-connector.py`.
3. On an always-running Windows, Linux or macOS computer on the P1 meter's LAN, install Python 3.9+ if required. Enable the meter's local API in HomeWizard. On Windows use `python` instead of `python3`.

```bash
python3 remote-connector.py setup
python3 remote-connector.py run
```

Setup asks for the server URL, one-time connector token and meter address/API version. v2 uses local physical-button enrolment and certificate pinning. Protect the local config (typically ~/.energy-planner-connector.json) and offline SQLite queue; keep the computer awake. No inbound port forwarding or premium cloud login is used. Do not run two connectors using one token. A Windows phone/mobile background app and automatic service installation are not included. Long running users should configure a service/task via their OS.

Server-side tokens are SHA-256 hashed, bound to one property, revocable and never returned again. The connector uses verified HTTPS to the server and rejects redirects. The current meter connection can be revoked in the monitor; after revocation the remaining remote CSV history is available under Previous remote connections. A new connection gets a fresh ID/token and never accesses another customer's records. Remote raw observations are 10-second slots; 30-day server history is intentionally bounded, cleanup runs on ingestion; when ingestion stops the export age limit still applies. Offline buffer retains one day. A remote CSV contains means, observed maxima, counter last values and sample counts (no imputation), at 10s–1 day resolution. The existing local logger supports its normal 1-second export and unchanged historical storage. Remote data are not an energy bill and do not automatically identify individual appliances.

**Pilot limitation:** SQLite telemetry has not been load-tested with many concurrent households. A production rollout needs capacity, abuse, retention and monitoring review. The customer-side meter token/config is not included in server backups; keep it private in the customer environment. Restoring an older server backup can restore earlier connector authorizations; review and revoke/re-pair devices after restoring.

## 3b. Model validation, measurements and automatic fit

Open Analysis → Model validation (Modellvalidering). Select a saved configuration and a property measurement dataset. Under Manage measurements, choose whole-property electricity with an estimated daily baseline (electricity not represented by the thermal model), or measured modelled heating only. Only completed monthly kWh readings can be saved. Enter readings or import the established month;kwh CSV. Saved datasets and their scope (baseline NULL for heating-only; numeric including zero for whole property) remain compatible with earlier releases and are included in full backups. A new measurement dataset defaults to whole-property; baseline is required in that mode. Existing datasets are never rewritten automatically.

Historical validation needs at least one completed month and hourly temperatures covering the entire range plus 14 preceding days. Confirm private/non-commercial access to Open-Meteo reanalysis/model weather or import a timestamp_utc;temperature_c CSV with UTC timestamps ending Z. No synthetic temperatures are substituted. Compare measured versus thermal model + baseline (whole property) or thermal model only (heating only); exclude incomplete months, report matched totals, signed error/actual, mean absolute monthly error and WAPE (sum absolute errors / matched measured use). Climate-normal comparison is a separate, optional read-only diagnostic; it uses the synthetic 365-day climate year. Invalid/negative adjusted values must be corrected before historical validation.

Advanced calibration requires at least three completed historically validated months, valid thermal inputs and non-overlapping known zones. Preview a bounded common factor (0.5–1.5) on participating heaters only; the objective is absolute monthly error on the same fitting data. A flat response or boundary optimum is not eligible for application. Applying requires explicit confirmation, changes only the previewed IDs' shared heat-loss scales, preserves individual status/schedules, and creates configuration backups without creating a new scenario. Re-run validation against independent observations. Manual sensitivity remains an optional read-only climate-normal trial.

HomeWizard integration review: the existing local logger has cumulative import counters with sample timestamps; aggregate exports retain the last counter in a time bucket but not its exact sample time. Remote observations are limited to a rolling 30 days. A dependable direct monthly import must verify both Stockholm month-boundary counter readings, meter identity/authorization, reset/rollover and coverage, and distinguish imported measured totals from estimates. No automatic import is added yet; monthly utility totals and verified monthly CSV remain the supported sources. A mean-power export is not exact monthly energy.

The free Open-Meteo endpoint is limited to non-commercial use. Set `ENERGY_WEATHER_MODE=disabled` in the app PHP environment to disable external lookup; CSV import still works. A commercial deployment needs a properly licensed weather provider, or customer-provided weather CSV. No paid integration or commercial key is configured in this release. Historical weather provider availability and coverage depend on the date and region.

## 4. Full backup (administrator)

The normal Backups tab is still for planner/configuration backups. The following **full installation backup** additionally includes the entire application, current database (accounts, properties, rooms, schedules, model inputs, register, connections and existing configuration backups), installed web/private assets, the app's Apache configuration, bridge and runtime configuration, plus the HomeWizard logger program, its config, service and logged measurement history if the logger is present. It also archives the old register JSON separately if present. It does not back up unrelated websites, global OS configuration, system packages, TLS keys/certificates or the parent site's .htaccess. Those remain the responsibility of your normal server backup.

```bash
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py backup
```

The command prints the verified ZIP path under `/var/backups/energy-planner/`. Or specify a unique output file:

```bash
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py backup \
  --output /var/backups/energy-planner/my-full-backup.zip
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py verify \
  --archive /var/backups/energy-planner/my-full-backup.zip
```

Verification includes file sizes and SHA-256 checksums, safe archive paths and SQLite integrity/foreign-key checks. The database is copied using the SQLite backup API. The logger rotates/writes history during normal operation; its file boundaries are captured under the logger's lock. Collection is not stopped for backup. Avoid running unrelated manual deployments while backing up. An incomplete logger installation causes the full backup to fail rather than silently omit history. `--application-only` explicitly excludes the logger and is not a full recovery backup.

**Security:** ZIPs are mode 0600 and are NOT encrypted. They may contain account password hashes, private household data and local HomeWizard access credentials. Never serve them from a web directory, send through ordinary public file shares, or upload them to ChatGPT. Keep encrypted off-server copies. Test recovery on a separate server before relying on them.

## 5. Restore and move to another server

Use the trusted release package's restore tool, or the already installed v0.5.32 script. Prepare an Ubuntu server with Apache and PHP 8.3 (including PDO SQLite and FPM) plus HTTPS and any required parent-site access rules. These dependencies and the domain's configuration are not installed/restored by the backup script. The destination must use the documented paths, and its local network must reach the same HomeWizard meter to reuse that connection. A different meter needs explicit new pairing. Existing unrelated websites are not touched.

From the extracted release folder:

```bash
sudo python3 ops/backup_energy_planner.py verify --archive /path/to/backup.zip
sudo python3 ops/backup_energy_planner.py restore --archive /path/to/backup.zip --dry-run
sudo python3 ops/backup_energy_planner.py restore --archive /path/to/backup.zip
```

If replacing an existing v0.2 installation, add `--replace` to both restore commands. The restore checks its destination layout and makes a rollback snapshot before replacing. If keeping a destination's existing logger, use `--skip-logger` consciously (restoring application DB alone will not restore historical measurements). A full restore does replace the app's associated logger configuration/history; stop if that is not intended. The old standalone register JSON is retained as a separate archive member, not restored as a running independent service. Prior backups made by the old utility are not converted to the new format; keep the tools that created them. The pre-upgrade full ZIP can restore its original schema-7 layout to an empty compatible host. Do not attempt to overlay a schema-7 backup onto the v0.2 layout: restore refuses a mixed layout. For downgrade of the production server, retain the pre-upgrade recovery folder and plan a deliberate rollback; post-upgrade account/app edits are not merged into the old DB.

After restore, verify login and each property, planner data, register, and the live chart. If the meter/network is different, configure the destination logger and pair again.

## 6a. Retire only the old standalone Phase Register

Use this dedicated script if the aim is to deregister and remove only the standalone Phase Register, without cleaning anything else. It works after a successful v0.2.0, v0.2.1, v0.2.2, v0.4.0, v0.5.0, v0.5.1, v0.5.2, v0.5.3, v0.5.4, v0.5.5, v0.5.6, v0.5.7, v0.5.8, v0.5.9, v0.5.10, v0.5.11, v0.5.12, v0.5.13, v0.5.14, v0.5.15, v0.5.16, v0.5.17, v0.5.18, v0.5.19, v0.5.20, v0.5.21, v0.5.22, v0.5.23, v0.5.24, v0.5.25, v0.5.26 or v0.5.27 migration. First verify the old register was imported into the intended property (see section 3). The dry run refuses if the old JSON does not exactly match the import checksum, the actual service paths differ, or Apache still references the old instance.

```bash
cd /home/nonroot/SHARE/energy_planner_v0.5.32
sudo python3 retire_phase_register.py
```

When the dry run passes, make a **new** verified full backup containing the original register:

```bash
BACKUP="/var/backups/energy-planner/before-phase-retirement-$(date +%Y%m%d-%H%M%S).zip"
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py backup --output "$BACKUP"
sudo python3 retire_phase_register.py --apply --backup "$BACKUP"
```

Only phase-register.service is stopped and disabled. Its old unit, known service-specific drop-in and installation directory are removed from active paths and held in a root-only recovery directory under /var/backups/energy-planner/retired-phase-register-*. Systemd is reloaded and the unit's deregistration verified. Other services, websites, HomeWizard logger, history, database and shared install packages are not removed. Keep the recovery directory and the full backup until you have verified the merged register; no irreversible destruction of recovery data is performed. If the import is missing, use the integrated register's import workflow first.

## 6. Cleanup of obsolete installations

Only after the upgrade, import/link verification and creation of a new verified full backup:

```bash
cd /home/nonroot/SHARE/energy_planner_v0.5.32
sudo python3 cleanup_previous_installations.py
```

This is a dry run. The script searches known exact paths and verifies recognizable old application artifacts, never broad wildcards or unrelated websites. Inspect the printed list. When satisfied:

```bash
sudo python3 cleanup_previous_installations.py --apply \
  --backup /var/backups/energy-planner/my-full-backup.zip
```

To also retire the old running Phase Register, first verify that the import used its current unmodified JSON and that the full backup was taken afterwards:

```bash
sudo python3 cleanup_previous_installations.py --retire-phase-register
sudo python3 cleanup_previous_installations.py --retire-phase-register --apply \
  --backup /var/backups/energy-planner/my-full-backup.zip
```

The second command stops/disables ONLY the obsolete phase-register service if present, after verifying the exact import checksum and backup. It moves the named files to `/var/backups/energy-planner/cleanup-quarantine-*` with a manifest of original paths rather than deleting them. Keep that quarantine until you are satisfied with the new system. The HomeWizard logger, log files/exports, active Energy Planner, database, priv folder, all other websites and the pre-upgrade rollback remain untouched. Unrecognized or referenced old paths are left in place for manual review.

## 7. Clean installation without previous data

On an existing compatible Apache/PHP 8.3 HTTPS host, extract outside the web root:

```bash
sudo bash install_update.sh --fresh --dry-run
sudo bash install_update.sh --fresh
```

Register/sign in through the new URL. Follow local logger and pairing steps above if needed. The installer refuses to overwrite an existing app. An existing complete backup is restored using section 5 instead, not by running fresh install first. Optional climate normals can be imported with the existing import_smhi_normals.py utility; restoring a backup retains the installed dataset if present.

## Verification included in the release

The installer runs PHP lint, isolated PHP backend and demo-isolation fixtures, and export tests before changing app files. It also checks the actual private export socket as www-data after starting the bridge; failed installation checks trigger rollback. It also tests the database migration on a private copy and checks Apache configuration. Python fixture tests cover backup, integrity checking, tampering, traversal rejection, scoped alias conversion and live-data parsing. A browser fixture is provided in tests/test_browser.py for a machine with Playwright/Chromium. See RELEASE_NOTES.md for the v0.5.11 test results and limitations. The target PHP and production Apache/systemd/meter checks remain required.
