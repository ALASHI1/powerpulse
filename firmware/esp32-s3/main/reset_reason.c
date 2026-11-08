#include "reset_reason.h"

const char *pp_reset_reason_string(pp_reset_cause_t cause)
{
    switch (cause) {
    case PP_RST_POWERON:
        return "power_on";
    case PP_RST_SW:
        return "software";
    case PP_RST_PANIC:
    case PP_RST_INT_WDT:
    case PP_RST_TASK_WDT:
    case PP_RST_WDT:
        return "watchdog";
    case PP_RST_BROWNOUT:
        return "brownout";
    default:
        /* External reset, deep sleep wake, USB/JTAG, SDIO, unknown: not a power-on event. */
        return "other";
    }
}
