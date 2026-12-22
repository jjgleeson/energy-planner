<div align="center">

# Energy Planner

**Property energy management and analysis**

*Understand your electricity consumption. Explore different operating scenarios. Compare estimates with real measurements.*

<img src="public/landing-house.webp" alt="Illustration of electricity distribution, heating and appliances in a house" width="900">

### [Try Energy Planner — Live Demo](https://79.76.50.230/)

[Sample PDF Report](https://github.com/user-attachments/files/36714760/Energiplanerare.v1.1.1.Energihantering.och.analys.for.fastigheter.pdf)

Explore the application without installing anything or creating an account

[Features](#features) · [Get started](#get-started) · [Installation](#installation) · [Documentation](#documentation) · [License](#license)

**v1.1.1 · English & Svenska · Self-hosted · HomeWizard compatible**

</div>

## About Energy Planner

Energy Planner is a self-hosted application for homeowners who want to understand where electricity is used, how heating and operating schedules affect consumption, and how changes might influence their electricity costs.

It combines an appliance inventory, energy modelling, scenario comparison and optional live meter monitoring in one workspace. It can be used without a smart meter: begin with estimates, then refine your model against measured consumption as data becomes available.

Designed with Swedish homes and electricity tariff structures in mind. The interface and user guide are available in English and Swedish.

## Features

| | |
| --- | --- |
| **Property and appliance register** | Organize buildings, rooms, combined spaces and appliances. Record model information, categories, maximum configured electrical power, phases and distribution-board group numbers. |
| **Energy and cost modelling** | Estimate hourly, daily, monthly and annual electricity consumption using operating schedules, climate and configured tariffs. |
| **Heating analysis** | Model heat pumps, resistance heaters and electric underfloor heating using temperature targets, heat loss, thermal mass and COP where applicable. |
| **Scenario comparison** | Save alternative configurations and compare energy use, operating schedules and modelled variable network costs while retaining one shared property inventory. |
| **Measured vs modelled** | Enter or import monthly electricity readings; use historical weather to compare measured and modelled usage and refine thermal assumptions. |
| **Live HomeWizard monitoring** | View total and three-phase power and current, inspect observed loads and export meter readings for further analysis. |
| **Configuration review and reporting** | Find missing inputs and inconsistencies, create printable PDF reports, and export or back up configurations. |

### Choose the right level of modelling

Not every appliance needs a thermal model.

| Model | Typical use | Example |
| --- | --- | --- |
| Fixed power | Constant or scheduled electrical loads | Fridge, ventilation, projector |
| Consumption per cycle | Discrete appliance programs | Dishwasher or washing machine |
| Thermal model | Temperature-controlled heating | Heat pump, electric radiator, floor heating |
| No energy model | Inventory without a consumption estimate | An unmeasured or non-electrical appliance |

Fixed power supports a continuous baseline and timed overrides. Cycle and electrical thermal models also support optional standby power.

### Live electricity monitoring

<p align="center">
  <img src="public/landing-live-en.png" alt="Illustrative HomeWizard power chart with total and three electrical phases" width="540">
</p>

<p align="center"><em>Illustrative phase-load chart — not actual household meter data.</em></p>

HomeWizard P1 integration supports local logging and a separate outbound HTTPS connector for a meter located on another network. Record appliance phase assignments and inspect measured loads alongside your modelled consumption. A HomeWizard meter is optional.

## Get started

1. **Try the built-in Demo** from the sign-in page of an installed instance. Explore a fictional home and two operating scenarios without registering or connecting a real meter.
2. **Configure your property** with location, electricity rates and tariffs.
3. **Register spaces and appliances** and select the appropriate energy model for each.
4. **Create operating schedules**, review the configuration and inspect the resulting consumption estimates.
5. **Compare scenarios** and refine assumptions using observed energy data.

The application includes contextual **?** links with practical examples throughout the interface.

## Installation

The current release is intended for self-hosting on a compatible Ubuntu server with Apache 2, PHP 8.3 CLI and FPM (PDO SQLite), Python 3, systemd and an existing HTTPS configuration.

Clone or download the repository on the server, outside the document root:

```bash
git clone https://github.com/jjgleeson/energy-planner.git
cd energy-planner
sudo bash install.sh --fresh --dry-run
```

Read the preflight output. If all checks pass and this is a genuinely new installation:

```bash
sudo bash install.sh --fresh
```

The installer deploys only the Energy Planner application to its documented server paths. It does not configure the entire operating system, domain or TLS certificates. For upgrading an existing installation, use the separate upgrade procedure rather than the fresh-install option.

See the [installation and administration guide](docs/ADMINISTRATION.md) for deployment, upgrades, HomeWizard connection, backups and recovery.

## Documentation

Open **Documentation / Dokumentation** in the application and choose English or Swedish. The searchable guide contains a quick start, step-by-step user guide, model reference and worked examples.

- [Bilingual documentation source](public/documentation.html) — open the installed version in a browser to read the interactive guide.
- [Installation and administration](docs/ADMINISTRATION.md)
- [Local HomeWizard logger guide](logger/README.md)
- [Release notes](RELEASE_NOTES.md)

## Architecture and data

- **Frontend:** HTML, CSS and JavaScript.
- **Backend:** PHP and SQLite.
- **Meter integration and deployment:** Python and Linux services.
- **Privacy:** Data belongs to the account that registers the property. Administrators can access the underlying database and backups. Account deletion removes account-owned records from the active database. Protected full restores use an independent deletion journal and revoke restored credentials; preserve the latest journal and follow the administration guide. Separate logger files, exports and historical backups have their own retention requirements.

This is an energy planning and analysis tool, not a billing system or electrical safety device. Modelled consumption and costs are estimates based on assumptions and configured inputs; measured data are shown separately. Electrical protection and fuse-sizing decisions require appropriate verification.

Version 1.1.1 adds an annual category breakdown to Long-term and the PDF report, improves schedule graphics and print pagination. Version 1.1.0 adds monthly date ranges and an optional measured hourly HomeWizard overlay to Daily overview. Version 1.0.0 was the first stable self-hosting release. Registration, account deletion, demo sessions, recovery, storage limits and scheduled maintenance have been hardened; multi-household production hosting still requires capacity and operational testing.

## License

Copyright © 2026 John Jarlath Gleeson.

Energy Planner is made available under the **PolyForm Noncommercial License 1.0.0**. See [LICENSE](LICENSE) and [NOTICE](NOTICE) for the applicable terms and copyright notice.

The source is available for permitted noncommercial use, modification and redistribution under the terms of the license. Separate permission is required for use not covered by the license.

---

<div align="center">

**Energy Planner / Energiplanerare**  
Property energy management and analysis · Energihantering och analys för fastigheter

</div>
