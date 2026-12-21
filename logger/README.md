# HomeWizard Data Logger v1.0.0

Standalone Ubuntu/systemd collector for evaluating the existing 25 A main fuse versus 16 A or 20 A. Does not modify Energy Planner or control any electrical equipment. Python 3.9+ (Ubuntu 22.04/24.04 or compatible), systemd, tzdata. No pip dependencies, cloud credentials, inbound listening port or subscription required for local logging.

## 1. Prepare the P1 Meter

Find the P1 Meter's IP address in the router's connected devices list. In the Archer AX3000 router, reserve its IP address (DHCP address reservation) to prevent the meter address changing. Server and meter must be reachable on the same local network; do not expose the meter to the Internet.

**API v1 (simple initial setup):** HomeWizard app > Settings > Devices/Meters > P1 Meter > Local API, enable it. Check from Ubuntu using `curl http://METER_IP/api/v1/data` (replace METER_IP). It should return JSON. v1 is unencrypted and unauthenticated on the LAN, so only use it on a trusted network.

**API v2 (alternative, recommended if available and you prefer authentication):** Choose v2 during installation. The setup prompts you to briefly press the P1 Meter's button once, then obtains a token and pins the meter's HTTPS certificate. The initial certificate is trusted on first use; verify the IP address belongs to your meter. Token stored in root/service-readable config only; never included in exports. If the certificate changes, verify the meter then rerun setup. v2 can be used without enabling v1. The setup will stop with an error if the selected API is unavailable. Follow the v2 pairing instructions at https://api-documentation.homewizard.com/docs/v2/authorization/.

## 2. Install

Copy the ZIP to Ubuntu, for example to `/home/nonroot/SHARE/`, then:

```bash
cd /home/nonroot/SHARE
unzip homewizard-logger-v1.0.0.zip
cd homewizard-logger
sudo bash install.sh
```

Enter the meter IP, API version (default v1), and interval (default one second). The installer tests the selected API and prints the current measurements, including a warning if any phase current is unavailable. It installs and enables the systemd service. Running the installer again retains the existing configuration and logged data. If setup failed, correct the settings and run it again.

## 3. Check operation

```bash
sudo systemctl status homewizard-logger --no-pager
sudo systemctl is-enabled homewizard-logger
sudo homewizard-logger probe
sudo journalctl -u homewizard-logger -n 30 --no-pager
sudo ls -lh /var/lib/homewizard-logger/
```

Check that each phase has a current reading in A. Apparent current is preferred for fuse analysis when supplied; active current and apparent current are stored separately and should not be assumed equivalent. Do not treat blank as zero. The meter may not expose all fields; confirm the first export. Polling every second does not guarantee a fresh smart-meter reading every second. Source timestamp is saved when available; v1 may lack it.

Service starts on boot and restarts 5 seconds after an unexpected exit. Temporary Wi-Fi or meter outages are handled by automatic retries (up to 30 seconds between attempts). A stopped server cannot record data: timestamp gaps and session IDs expose those periods, and failed polls are recorded as error rows. No fabricated or backfilled readings. Daily files use Stockholm dates with UTC and local timestamps including offset. Data is flushed after every sample and synced to disk roughly every 5 seconds, plus on graceful stop. A sudden power loss can lose recent samples; a torn last record is repaired when that file reopens.

## 4. Export for ChatGPT

```bash
# From the directory where you want the ZIP to appear:
cd /home/nonroot/SHARE
sudo homewizard-logger export --output homewizard-first.zip

# Or specify an inclusive Stockholm-local date range:
sudo homewizard-logger export --start 2026-12-15 --end 2026-12-31 --output homewizard-december.zip
```

The exporter creates a consistent ZIP snapshot of daily CSVs and metadata while the service continues logging. It does not include credentials. Existing ZIPs are never overwritten. Upload the ZIP here for analysis. Start with a short test export (e.g. after 15–30 minutes) to validate availability of phase current. Use weekly or monthly exports thereafter. For copying through a share, the exported ZIP is owned by the invoking sudo user and has private permissions; copy it to your PC as that user.

## 5. Storage and maintenance

- Code: `/opt/homewizard-logger/logger.py`
- Config: `/etc/homewizard-logger/config.json` (contains secret token for v2; do not share)
- Service: `/etc/systemd/system/homewizard-logger.service`
- Measurements: `/var/lib/homewizard-logger/p1_YYYY-MM-DD.csv` (today), `.csv.gz` (completed days)
- Daily compression occurs on the first write of a new day and when the collector restarts; old files are not automatically deleted. Export contains ordinary CSVs inside ZIP.
- At 1 sample/sec expect ~86,400 polls/day if healthy. Size depends on field availability; monitor actual storage with `sudo du -sh /var/lib/homewizard-logger` and `df -h /var/lib/homewizard-logger`. Keep regular copies of exported ZIPs. Local storage avoids a delayed/unavailable network share preventing service startup.
- Data stored: total W, import/export kWh, phase A, apparent A, V, W, VA, var, power factor if available, frequency, meter metadata, UTC/local time, optional source timestamp, run ID and monotonic elapsed time, API status/error and request duration. Missing optional values remain empty. No estimated currents or outside temperatures; weather can be joined retrospectively.

```bash
sudo systemctl restart homewizard-logger
sudo journalctl -u homewizard-logger -f
# Stop and disable auto-start only if intentionally stopping collection:
sudo systemctl disable --now homewizard-logger
# Resume auto-start and collection:
sudo systemctl enable --now homewizard-logger
```

To change IP or API version / re-pair, use this command (replace METER_IP; use v1 or v2 as appropriate):

```bash
sudo systemctl stop homewizard-logger
sudo homewizard-logger setup --host METER_IP --api v1 --interval 1
sudo systemctl start homewizard-logger
```

If setup fails, prior configuration remains (unless the v2 token was replaced by a pairing attempt); resolve the error and restart. Do not use manual setup and a running logger simultaneously.

## 6. Fuse analysis limitations

The logger is read-only and not a protective device. A sampled peak may miss faster transients, and active current can differ from actual RMS current. The installed meter's resolution, fuse type/time-current characteristics, maximum sustained load, normal winter use and reserve capacity matter. Do not deliberately overload any circuit. A qualified electrician should assess and perform the actual fuse change. No recommendation to change the fuse is made by this software.

References: https://api-documentation.homewizard.com/docs/getting-started/ ; https://api-documentation.homewizard.com/docs/v1/measurement/ ; https://api-documentation.homewizard.com/docs/v2/measurement/ .
