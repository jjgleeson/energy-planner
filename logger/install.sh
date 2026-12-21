#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
if [[ $EUID -ne 0 ]]; then echo "Run: sudo bash install.sh"; exit 1; fi
command -v python3 >/dev/null
command -v systemctl >/dev/null
python3 -c 'import sys, zoneinfo; assert sys.version_info >= (3,9); zoneinfo.ZoneInfo("Europe/Stockholm")'
if ! getent passwd homewizard-logger >/dev/null; then
  useradd --system --user-group --no-create-home --shell /usr/sbin/nologin homewizard-logger
fi
install -d -m 0755 /opt/homewizard-logger
install -d -m 0750 -o root -g homewizard-logger /etc/homewizard-logger
install -d -m 0750 -o homewizard-logger -g homewizard-logger /var/lib/homewizard-logger
touch /var/lib/homewizard-logger/.lock
chown homewizard-logger:homewizard-logger /var/lib/homewizard-logger/.lock
chmod 0640 /var/lib/homewizard-logger/.lock
# Keep old configuration and data when reinstalling.
if [[ ! -s /etc/homewizard-logger/config.json ]]; then
  read -r -p 'P1 Meter IP address or local hostname: ' host
  read -r -p 'API version (v1 or v2) [v1]: ' api
  api=${api:-v1}
  read -r -p 'Polling interval in seconds [1]: ' interval
  interval=${interval:-1}
  umask 0027
  python3 logger.py setup --host "$host" --api "$api" --interval "$interval"
else
  echo 'Existing configuration retained.'
fi
chown root:homewizard-logger /etc/homewizard-logger/config.json
chmod 0640 /etc/homewizard-logger/config.json
install -m 0755 logger.py /opt/homewizard-logger/logger.py
install -m 0644 homewizard-logger.service /etc/systemd/system/homewizard-logger.service
ln -sfn /opt/homewizard-logger/logger.py /usr/local/bin/homewizard-logger
systemctl daemon-reload
systemctl enable homewizard-logger.service
systemctl restart homewizard-logger.service
systemctl is-active homewizard-logger.service
systemctl is-enabled homewizard-logger.service
printf '\nInstalled. Check: sudo journalctl -u homewizard-logger -n 30 --no-pager\n'
