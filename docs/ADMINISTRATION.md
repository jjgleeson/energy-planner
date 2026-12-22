# Installation and administration

This guide is for Energy Planner v1.1.1 (database schema 15). Direct upgrades from supported earlier versions, including v0.5.32, preserve the existing data and schema. Day-to-day operation and model configuration are covered by the bilingual in-app documentation. The repository's initial commit and [release notes](../RELEASE_NOTES.md) retain the earlier development history.

## Requirements and layout

- Ubuntu with Apache 2, PHP 8.3 CLI and PHP-FPM, including the PDO SQLite extension.
- Python 3, systemd and an existing HTTPS host. Node.js is useful for running JavaScript regression tests and is optional for the installer.
- Administrative privileges on the destination server and persistent storage.
- The application installer assumes the following layout:

| Purpose | Path |
| --- | --- |
| Public application | `/var/www/html/priv/energyplanner` |
| Private PHP and operational scripts | `/usr/local/share/energy-planner` |
| Active database | `/var/lib/energy-planner/energy.sqlite` |
| Full backups | `/var/backups/energy-planner` |
| Independent deletion journal | `/var/lib/energy-planner-recovery/deletions.jsonl` |
| Optional administrator quota settings | `/etc/energy-planner-limits.json` |

Configure the domain, TLS and any parent-site access rules before installation. The installer does not install or overwrite unrelated websites, global OS configuration or TLS certificates. Only the public folder should be served; the database, private PHP and backups must not be web-accessible.

## Fresh installation

From a trusted checkout or extracted source archive outside the document root:

```bash
sudo bash install.sh --fresh --dry-run
```

Read the preflight output and resolve any errors. On a new compatible host only, continue:

```bash
sudo bash install.sh --fresh
```

The installer refuses to overwrite an existing application. Open `https://YOUR-HOST/priv/energyplanner/` using the host you configured. Create the initial account or select Demo. For optional Swedish climate normals, use the `ops/import_smhi_normals.py` utility; consult its help and dataset requirements. It is not necessary to connect a meter to use the planner.

An existing complete installation backup is restored using the restore procedure below, not by running fresh install first.

## Upgrade an existing server

Use a trusted source package or checkout of the intended release. Do not run `--fresh` on an existing installation. Check the source installer for the exact supported legacy versions; the release must recognize the installed layout and database schema.

```bash
sudo bash install.sh --dry-run
```

**Read the dry-run output.** Stop if any test fails or the current layout/version differs. Make sure nobody is editing Energy Planner while upgrading.

```bash
sudo bash install.sh
```

The installer creates a verified full pre-upgrade ZIP and retains original code, database snapshot and application Apache configuration under `/var/backups/energy-planner/`. It automatically rolls back application changes on an installation failure. Preserve recovery files. After upgrade, sign in and check saved configurations, properties, rooms, notes, dashboards, phase register and permissions. Reload every already-open planner tab after upgrade; existing sessions may require a new login. If the parent site has special access restrictions, check that access still works.

### Repair an inconsistent legacy appliance inventory

The application shares physical appliance input values, room assignments, categories and monitor metadata across scenarios for the same property. Status and schedules remain configuration-specific. When migrating divergent older appliance lists, the application deliberately does not choose an authoritative source automatically.

Review `ops/copy_property_appliances.py --help` and explicitly select the intended property and source configuration with `--property` and `--source`. Use a dry run first, inspect appliance counts and unmatched IDs, and only then run with `--apply`. The script's original defaults are specific to an older installation; do not rely on them. If using a different database path, specify `--db`. It creates a verified database backup and snapshot backups. The optional `--match-exact-name-room` remaps only uniquely matching name/room pairs; `--allow-unmatched` is destructive to unmatched target entries, so review carefully. Do not edit the application during migration.

## Demo and public registration

Click **Demo** beside Sign in on the landing page. There is also a Demo button in the login card. No email, password or registration is required. Each guest receives a separate disposable SQLite database, with one modelled 55 m² sample property, three rooms and five appliances: a 1,100 W electrical-input air-source heat pump and 100 W LED TV in the 30 m² living room, an 800 W electric radiator in the 15 m² bedroom, and a fridge-freezer and cooker in the 10 m² kitchen. Sample schedules, climate and electricity rates are illustrative. All five appliances appear in the phase register with illustrative assignments; there is no real HomeWizard connection or historical export in Demo. The simulated phase chart uses local synthetic readings, and the alternative sample scenario uses the same physical appliances with different temperature schedules.

Guests can edit the example, use the normal planner views and save configurations for their session. Demo sessions expire after two hours or sign-out. Expired databases are inaccessible and cleared by the scheduled maintenance timer or the next demo creation/access; no demo user or configuration is put into the real database. Full backups exclude the disposable demo-sessions directory. Rate limits and a cap of 40 concurrent demos limit storage/CPU abuse. The normal user database and login are unchanged.

Before opening registration to customers, validate privacy and retention procedures, review the configured quotas below, monitor resources, verify third-party API usage limits, and complete multi-account integration testing. A private instance can close new registrations by setting `ENERGY_REGISTRATION=closed` in the application PHP environment after creating required accounts. Always verify the actual configuration on the destination.

## Local HomeWizard connection

If your existing logger is running, run on the server:

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py
```

Select the appropriate property in Energy Planner. Open **HomeWizard Live Monitor**, click **Connect to HomeWizard**, and paste the short-lived single-use code shown in your terminal. It expires in 10 minutes. No HomeWizard cloud login is needed. The local meter identity is verified and bound to that property. If a meter is already assigned, disconnect it from the previous property first. Only the server administrator should create pairing codes. Do not share codes publicly.

The live chart offers W/A, the L1 (red), L2 (green), L3 (blue) and total lines, clickable line toggles, 16/20/25 A per-phase references and baseline comparison. By default, the chart fills with samples from that authorization onward. With historical authorization the current 15-minute window may include earlier samples; older household measurements remain in the logger history. Samples refresh approximately every 5 seconds; missing/stale readings are not estimated. The chart is read-only and not an electrical protective device. The Appliance Register shows the property-wide appliances, room assignments, phase assignments and categories regardless of the selected configuration. No independent monitored-only appliances can be created. Unsaved planner changes are not synced until saved. Model estimates remain separate from measured meter data; phase increments cannot automatically identify a particular appliance without additional evidence.

For a fresh server or another local meter: first install/configure the bundled logger from `logger/` according to the [logger guide](../logger/README.md). If a logger is already installed, do not reinstall it merely to pair. The server must have local network access to the meter; enable the meter's local API via HomeWizard, and complete device authorization if API v2 is used. Pair by the same CLI/UI procedure. If replacing the meter, disconnect the old assignment before changing the logger configuration. Old measurements are retained; do not combine histories from different meters for analysis without distinguishing them.

### Authorize existing history

If all old measurements stored by the current logger belong to this same property and meter, pair using:

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py --include-existing-history
```

This authorizes the existing daily CSV/CSV.gz files under /var/lib/homewizard-logger for the property selected during pairing; no duplicate copies, database conversion or destructive import. If already paired, the command prints the existing property ID. Rerun with that ID explicitly, e.g. (replace 123 with the displayed ID):

```bash
sudo python3 /usr/local/share/energy-planner/ops/connect_homewizard.py --include-existing-history --property-id 123
```

If different meters/properties have used the same logger folder, **do not grant the entire history**. Use --history-from YYYY-MM-DD (Stockholm date) instead, only from a date verified to belong to the correct property. New pairing without historical authorization grants access only to samples from the connection time. The historical authorization is saved in the property's database record and backed up normally.

### Recover missing raw logger files

Only use this if a previous raw logger ZIP or original p1_YYYY-MM-DD.csv file contains complete historical days that are absent from /var/lib/homewizard-logger. It is not necessary for ordinary upgrades. Never import resampled 10-second exports into the raw logger history.

```bash
sudo python3 /usr/local/share/energy-planner/ops/import_homewizard_history.py /path/to/old-raw-export.zip
```

Check the proposed missing days and confirm all source data is from this same meter/property. If correct:

```bash
sudo python3 /usr/local/share/energy-planner/ops/import_homewizard_history.py /path/to/old-raw-export.zip --apply --confirm-original-complete-days
```

Different existing days cause a refusal. Identical days are skipped. The importer adds only missing historical days with original logger headers and timestamps and compresses them without modifying measurement values. It cannot prove a file has every expected observation; you must verify original provenance/coverage. Today's live file is never imported. After importing, take another full backup.

## Remote HomeWizard connector (pilot)

1. Create/sign into a normal account, save a property, open HomeWizard Live Monitor and choose Connect to HomeWizard → Remote P1 meter.
2. Create a connection. Copy the one-time connector token and the HTTPS ingest URL shown on screen. Download `remote-connector.py`.
3. On an always-running Windows, Linux or macOS computer on the P1 meter's LAN, install Python 3.9+ if required. Enable the meter's local API in HomeWizard. On Windows use `python` instead of `python3`.

```bash
python3 remote-connector.py setup
python3 remote-connector.py run
```

Setup asks for the server URL, one-time connector token and meter address/API version. v2 uses local physical-button enrolment and certificate pinning. Protect the local config (typically ~/.energy-planner-connector.json) and offline SQLite queue; keep the computer awake. No inbound port forwarding or premium cloud login is used. Do not run two connectors using one token. A Windows phone/mobile background app and automatic service installation are not included. Long running users should configure a service/task via their OS.

Server-side tokens are SHA-256 hashed, bound to one property, revocable and never returned again. The connector uses verified HTTPS to the server and rejects redirects. The current meter connection can be revoked in the monitor; after revocation the remaining remote CSV history is available under Previous remote connections. A new connection gets a fresh ID/token and never accesses another customer's records. Remote raw observations are 10-second slots; 30-day server history is intentionally bounded, cleanup runs every 15 minutes independently of ingestion, with additional bounded cleanup during ingestion; the export age limit always applies. Offline buffer retains one day. A remote CSV contains means, observed maxima, counter last values and sample counts (no imputation), at 10s–1 day resolution. The existing local logger supports its normal 1-second export and unchanged historical storage. Remote data are not an energy bill and do not automatically identify individual appliances.

**Pilot limitation:** SQLite telemetry has not been load-tested with many concurrent households. A production rollout needs capacity, abuse, retention and monitoring review. The customer-side meter token/config is not included in server backups; keep it private in the customer environment. Protected full restores revoke all restored connector tokens and local authorizations; pair or issue fresh tokens after restoring.

## Storage quotas and scheduled maintenance

Limits are enforced on the server in the same transaction as the change. Existing records above a limit are kept; further growth beyond that limit is rejected with a conflict error. An account can delete saved revisions without increasing its quota. A configuration deletion normally generates a backup, so if the backup quota is full, first delete an unneeded revision or ask the administrator to raise the quota. Existing per-property room, appliance, dataset and connector validation continues to apply.

These are the initial **per-account** limits unless indicated otherwise:

| Setting | Default | Scope |
| --- | ---: | --- |
| `properties` | 20 | Properties per account |
| `configurations` | 100 | Saved configurations across all properties |
| `backup_revisions` | 2,000 | Configuration and property-energy-settings revisions combined |
| `storage_bytes` | 134,217,728 (128 MiB) | Logical saved model/backup/room/category/measurement JSON and text payloads |
| `room_records` | 4,000 | Room records including deleted room identifiers |
| `active_remote_connectors` | 10 | Active remote meters per account |
| `retain_revisions` | **0 (disabled)** | If positive, newest N revisions per original configuration and separately per property's energy settings |
| `accounts` | 1,000 | Registered accounts per installation, not demos |

The logical-byte quota is not a physical filesystem limit: SQLite overhead, journals, remote meter observations, separate local logger files and full backup ZIPs are not counted. Remote observations are instead bounded by 30-day retention, connector limits and input validation. Monitor actual disk usage, including separate logger history, and choose appropriate limits for the host. A small public instance should use considerably lower account/connector limits or closed registration until capacity is tested.

To override limits, copy the example to the root-owned system configuration and edit it. An omitted setting uses the built-in default. All values are positive integers except `retain_revisions`, where zero disables automatic pruning.

```bash
sudo install -o root -g root -m 0644 private/limits.example.json /etc/energy-planner-limits.json
sudoedit /etc/energy-planner-limits.json
```

On an installed server the example is in `/usr/local/share/energy-planner/limits.example.json`. Back up this operator policy separately; restores do not overwrite it. **Keep `retain_revisions: 0` to preserve all saved revisions.** To retain the latest 100 revisions per configuration and per property's energy settings, set `"retain_revisions": 100`. The next save or scheduled maintenance applies that policy, deleting older revisions permanently from the active database. Make a protected full backup first; changing back to zero does not recreate revisions already pruned. Full backup ZIPs and local logger files are never automatically deleted by this feature.

The installer and protected restore enable `energy-planner-maintenance.timer`. It runs every 15 minutes even when no meters are submitting data. It removes expired 30-day remote observations in short batches, expired remember-token hashes, pairing codes, rate-limit entries and demo sessions; expired external-data caches are also pruned. Configuration revision pruning runs only if explicitly enabled. SQLite reuses freed pages; physical file size may not shrink immediately. Verify and run maintenance manually if needed:

```bash
systemctl list-timers energy-planner-maintenance.timer
sudo systemctl start energy-planner-maintenance.service
sudo journalctl -u energy-planner-maintenance.service -n 40 --no-pager
```

## External data sources

Weather, postcode, municipality and electricity-price requests pass through an authenticated, CSRF-protected same-origin server relay. Open the Daily Dashboard from the signed-in planner; its static HTML file no longer contacts providers directly. The relay accepts only the endpoints and parameters used by the app; arbitrary URLs, redirects and credentials are not forwarded. A private shared SQLite cache limits repeat requests. It keeps at most 256 responses and 32 MiB of response bodies; expiry ranges from five minutes for electricity prices to 30 days for postcode lookups. The cache and rate counters are excluded from full ZIP backups. Location data can be present in responses, so protect the data directory. Municipality reverse lookups use approximate coordinates and are informational, not inputs to tax calculations.

Limits apply across all accounts and demo sessions on a single installation. Nominatim calls have a minimum interval of 1.1 seconds and rolling limits of 30 per minute and 500 per day; Open-Meteo's conservative weighted budget is 200 per minute and 3,000 per day across its endpoints; other providers each have 60 per minute and 1,500 per day. Each account (or demo IP) also has 120 weighted calls per minute and 600 per day across providers. Large historical weather ranges count more heavily. Cached responses do not consume upstream budgets. Provider failures or exhausted budgets produce a retryable error or use the existing fallback providers, without overwriting property settings.

See the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/) and [Open-Meteo terms](https://open-meteo.com/en/terms). The software license does not grant use of external APIs: the operator must separately comply with each provider's terms and attribution requirements. The free Open-Meteo endpoint is intended for noncommercial use. Use `ENERGY_WEATHER_MODE=disabled` in the PHP environment to disable weather forecast/archive requests, including the Daily Dashboard; historical CSV import remains available. Use `ENERGY_NOMINATIM_MODE=disabled` to disable Nominatim and use configured fallback providers. Set `ENERGY_EXTERNAL_USER_AGENT` to an identifying application name/contact if operating a fork or separate deployment. For multiple hosts, rate limits must be coordinated centrally before sharing any provider allowance.

## Full backup

The normal Backups tab is still for planner/configuration backups. The following **full installation backup** additionally includes the entire application, current database (accounts, properties, rooms, schedules, model inputs, register, connections and existing configuration backups), installed web/private assets, the app's Apache configuration, bridge and runtime configuration, plus the HomeWizard logger program, its config, service and logged measurement history if the logger is present. It also archives the old register JSON separately if present. It does not back up the independent recovery journal, operator quota policy, external response cache or rate counters, unrelated websites, global OS configuration, system packages, TLS keys/certificates or the parent site's .htaccess. Those remain the responsibility of your normal server backup.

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

## Independent recovery journal

Before account self-deletion commits, Energy Planner durably records the intent in a **separate** installation-specific journal, then records successful completion. The journal stores numeric account IDs and random operation/installation IDs, not emails or passwords. It is intentionally outside the active database and full backup ZIPs so that restoring an old database cannot roll the journal back. Do not remove or truncate it. Account removal through direct SQL or an older release bypasses this protection; use My profile for account deletion.

The installer creates the journal for a first hardened installation and refuses to silently recreate a missing journal on upgrade. Export a protected, coherent independent copy **after every account deletion** and as part of your backup routine. If the original server is lost, the latest independent journal is essential. For example, use a unique timestamped export:

```bash
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py export-journal \
  --output /var/backups/energy-planner/deletions-$(date -u +%Y%m%dT%H%M%SZ).jsonl
```

Transfer the latest export to access-controlled, encrypted off-server storage independent of the full database ZIP. Do not roll back this journal to an earlier revision or use a copy from another installation. The archive's checkpoint detects a journal older than the archive or belonging to a different installation, but **cannot prove that a copied journal contains deletions which happened after that archive**. The operator must preserve the latest journal. The live database is also used to reconcile missing accounts during a same-host restore. If the journal has unresolved intents because the process or host crashed, restore stops rather than guessing. Only while the original authoritative database is still present, run:

```bash
sudo python3 /usr/local/share/energy-planner/ops/backup_energy_planner.py reconcile-deletions
```

Investigate corruption or partial journal writes before proceeding; do not make manual guesses or restore without the journal. Existing historical ZIPs may still contain deleted personal data. Apply your backup retention/deletion policy independently; no secure erasure of old archives, local logs or downloads is implied.

## Restore and move to another server

Use the trusted **hardened** release's restore tool. Prepare an Ubuntu server with Apache and PHP 8.3 (including PDO SQLite and FPM) plus HTTPS and any required parent-site access rules. Existing unrelated websites are not touched. On the existing installation the independent live journal remains in place. On a replacement server do **not** fresh-install a new lineage first. Copy the original installation's latest independent journal to the protected path before restoring:

```bash
sudo install -d -o root -g www-data -m 0750 /var/lib/energy-planner-recovery
sudo install -o root -g www-data -m 0660 /secure/path/latest-deletions.jsonl \
  /var/lib/energy-planner-recovery/deletions.jsonl
```

Do not overwrite an existing journal from a different installation. The following commands verify the ZIP and plan the restore on a **new host** (use the explicit confirmation only if the independent journal is current):

```bash
sudo python3 ops/backup_energy_planner.py verify --archive /path/to/backup.zip
sudo python3 ops/backup_energy_planner.py restore --archive /path/to/backup.zip --dry-run --confirm-current-journal
sudo python3 ops/backup_energy_planner.py restore --archive /path/to/backup.zip --confirm-current-journal
```

For the same existing installation, use `--replace` instead of `--confirm-current-journal` on both restore commands. The tool verifies its archive and journal checkpoint, locks the application, makes a rollback snapshot, removes deleted accounts from the staged database and invalidates **all** restored sessions, remembered-login tokens, pairing codes, local meter assignments and remote connector tokens before exposing the service. Remote historical samples for retained accounts remain subject to normal retention. Existing current password hashes are preserved on same-host restore; on a new host the backup's password hashes are restored, so reset any passwords changed since the snapshot using the administrator reset command before permitting access. The maintenance timer is enabled.

A full restore also replaces associated logger configuration/history unless `--skip-logger` is selected; do not use full restore to merge histories. After restore, sign in again, verify property/configuration data and pair local meters or issue new remote connector tokens. The local logger remains a separate service.

**Legacy archives:** ZIPs made before this hardening remain verifiable and recoverable offline, but the hardened tool deliberately refuses a full live restore of them. They lack the journal checkpoint and would replace protection code. To recover such a ZIP, use an isolated offline environment and a documented administrator-reviewed migration/reconciliation before deploying current code. Do not run legacy restore tools on a hardened live host. The installer-internal rollback during the first upgrade remains available if that upgrade fails.

## Verification

Run the installer dry run before every upgrade or fresh installation. Its preflight includes PHP lint, backend and demo/account fixtures, migration and Apache checks. Source regression tests are included under `tests/` and `logger/`. For a fully verified deployment run the browser fixture with Playwright and Chromium, actual PHP/HTTPS integration, local/remote meter tests as applicable and a backup/restore test on a separate server. Review the current code review findings before enabling a public multi-user service.


## v1.1.0 hourly history and deployment

The schema-15 upgrade creates the property-owned remote hourly counter summary and backfills still-retained raw observations transactionally. Raw remote measurements still expire after 30 days; summaries expire after 400 days. Earlier deleted data cannot be recovered. Revoking a connector removes it from the overlay; deleting its property/account cascades to its summaries. The local bridge maintains a private, meter-scoped derived SQLite cache at `/var/lib/energy-planner-hw/hourly.sqlite`, populated automatically from the current and previous month's available logger files at startup and updated hourly. Other days are backfilled on demand, and cached summaries are retained for 400 days. Raw logger files are not changed. The cache is derived: a restore can rebuild it from retained raw logger files. Connection history authorization applies to every returned interval.

Deploy the Git-verified release from a clean checkout: `sudo ./install.sh --dry-run` then `sudo ./install.sh`. The installer performs its backup, staged file replacement and database migration, and reports the recovery directory. Verify the two periods, hourly overlay, no unknown-as-zero values, and the meter connection on the test host before pushing the commit and deploying exactly that commit on production. Use the existing recovery procedure if validation fails; do not copy schema-15 data into a schema-14 installation.
