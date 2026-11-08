# Hardware open questions

Status: **Planned.** No hardware has been tested. Every electrical value below is **unconfirmed**. Do not design the PCB, select fuses, or size the transformer from this list until the specification is confirmed from datasheets and physical measurement.

## Blocking (must be answered before any hardware work)

| # | Question | Why it matters | Source needed |
|---|---|---|---|
| H1 | Exact ESP32-S3 module or board: vendor, part number, flash (≥ 8 MB required, 16 MB preferred), PSRAM, antenna type | Pinout, RF clearance, flash partitioning, secure boot and encryption support | Vendor datasheet |
| H2 | Transformer: certified enclosed isolated 230 V AC → 9 V AC adapter. Rated VA, regulation under load, certification marks | Must supply Wi-Fi transmit peaks; output voltage drifts with load | Certified datasheet and test report |
| H3 | Fuse rating and type on the low-voltage AC side | Protects the rectifier and wiring. **Not chosen in this repo** | Calculation against transformer VA and rectifier ratings |
| H4 | Bridge rectifier: part, voltage and current ratings, forward drop | Determines DC bus voltage and dissipation | Datasheet |
| H5 | Regulator: 5 V output, input range, current limit, thermal limits, dropout | Must supply ESP32 peak current | Datasheet and thermal calculation |
| H6 | Voltage divider and ADC input protection values | Keeps ADS1115 AIN0 within its absolute maximum rating at startup, faults, and power-down | Calculated against the ADS1115 datasheet |
| H7 | ADS1115 reference and gain setting, and its effect on resolution | Sets measurable voltage range | Datasheet |

## Non-blocking (needed before production)

| # | Question |
|---|---|
| H8 | Enclosure and USB recovery port placement (must be reachable without opening the enclosure) |
| H9 | Antenna clearance and placement inside the enclosure |
| H10 | Regulatory and safety requirements for the target market (Nigeria) and intended certification path |
| H11 | Factory test procedure and calibration jig |
| H12 | Thermal behaviour in an enclosed outlet box |

## Calibration (must be measured, not assumed)

The estimated voltage depends on the divider ratio, the transformer's loaded output, and the rectifier. The firmware reports an **estimate**, and the calibration model must be fitted from logged ADC data against a reference meter.

Calibration procedure to be written in `docs/hardware/calibration.md` once Phase 5 starts. It must cover:
1. Reference measurement equipment and its calibration.
2. Readings at several mains voltages, including sag and surge conditions, under no load and under Wi-Fi transmit load.
3. Fitting the model and recording its residual error.
4. Recording the calibration version on the device.

No accuracy claim is made until this is done.

## Assumptions in the current design

- The ADC measures a **scaled, rectified DC bus**, not the AC waveform. This is an estimate and must be presented as one.
- A single mains plug powers the entire device. No battery, no second adapter, no cellular module.
- Public electricity only. The device is never connected to a generator or inverter output.
