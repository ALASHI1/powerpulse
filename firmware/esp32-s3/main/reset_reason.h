/* Maps an ESP-IDF reset cause to the server's reset_reason vocabulary.
 * The enum values mirror esp_reset_reason_t so this file builds without ESP-IDF;
 * the ESP-IDF wrapper passes esp_reset_reason() straight through. */
#ifndef PP_RESET_REASON_H
#define PP_RESET_REASON_H

typedef enum {
    PP_RST_UNKNOWN = 0,
    PP_RST_POWERON,
    PP_RST_EXT,
    PP_RST_SW,
    PP_RST_PANIC,
    PP_RST_INT_WDT,
    PP_RST_TASK_WDT,
    PP_RST_WDT,
    PP_RST_DEEPSLEEP,
    PP_RST_BROWNOUT,
    PP_RST_SDIO,
    PP_RST_USB,
    PP_RST_JTAG
} pp_reset_cause_t;

/* Returns one of: "power_on", "software", "watchdog", "brownout", "other".
 * Only "power_on" means the mains came back; the server creates a restoration candidate for it. */
const char *pp_reset_reason_string(pp_reset_cause_t cause);

#endif
