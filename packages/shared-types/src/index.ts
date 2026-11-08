/**
 * PowerPulse shared data contracts.
 *
 * Single source of truth for the device <-> backend <-> mobile message shapes.
 * Every payload that crosses a trust boundary is validated with these schemas.
 *
 * Terminology follows the product spec:
 *  - "power state" describes public electricity (what the user cares about)
 *  - "connectivity state" describes whether the device is reachable (separate concept)
 *  - "measurement quality" describes how trustworthy a voltage reading is
 */
export * from "./ids.js";
export * from "./enums.js";
export * from "./telemetry.js";
export * from "./heartbeat.js";
export * from "./registration.js";
export * from "./device.js";
