sudo sed -i 's/SetEnv ENERGY_REGISTRATION open/SetEnv ENERGY_REGISTRATION closed/' /etc/apache2/sites-available/energy-planner-site.conf
sudo apache2ctl configtest && sudo systemctl reload apache2