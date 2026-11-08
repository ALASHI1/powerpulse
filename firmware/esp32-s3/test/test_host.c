/* Host tests for the firmware logic that must agree with the server. Build and run:
 *   cc -Wall -Wextra -Werror -I../main ../main/reset_reason.c ../main/command.c test_host.c -o t && ./t
 */
#include <stdio.h>
#include <string.h>
#include "reset_reason.h"
#include "command.h"

static int failures = 0;
#define CHECK(cond, name) do { if (cond) { printf("PASS %s\n", name); } else { printf("FAIL %s\n", name); failures++; } } while (0)

int main(void)
{
    /* Reset reasons */
    CHECK(strcmp(pp_reset_reason_string(PP_RST_POWERON), "power_on") == 0, "power-on reset is power_on");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_BROWNOUT), "brownout") == 0, "brownout reset is brownout");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_SW), "software") == 0, "software reset is software");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_TASK_WDT), "watchdog") == 0, "task watchdog is watchdog");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_PANIC), "watchdog") == 0, "panic is treated as a crash (watchdog)");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_EXT), "other") == 0, "external reset is other, not power_on");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_DEEPSLEEP), "other") == 0, "deep sleep wake is other");
    CHECK(strcmp(pp_reset_reason_string(PP_RST_UNKNOWN), "other") == 0, "unknown reset is other");

    /* Commands */
    pp_command_t cmd;
    const char *good = "{\"type\": \"read_now\", \"request_id\": \"9a1e0c3bdeadbeef\"}";
    CHECK(pp_parse_command(good, strlen(good), &cmd) == 1 && cmd.kind == PP_CMD_READ_NOW
          && strcmp(cmd.request_id, "9a1e0c3bdeadbeef") == 0, "valid read_now parses");

    const char *compact = "{\"type\":\"read_now\",\"request_id\":\"abcdef0123456789\"}";
    CHECK(pp_parse_command(compact, strlen(compact), &cmd) == 1, "compact JSON parses");

    const char *unknown = "{\"type\": \"reboot\", \"request_id\": \"9a1e0c3bdeadbeef\"}";
    CHECK(pp_parse_command(unknown, strlen(unknown), &cmd) == 0, "unknown command type is ignored");

    const char *no_id = "{\"type\": \"read_now\"}";
    CHECK(pp_parse_command(no_id, strlen(no_id), &cmd) == 0, "missing request_id is ignored");

    const char *bad_id = "{\"type\": \"read_now\", \"request_id\": \"not-hex-!!\"}";
    CHECK(pp_parse_command(bad_id, strlen(bad_id), &cmd) == 0, "non-hex request_id is rejected");

    const char *short_id = "{\"type\": \"read_now\", \"request_id\": \"abc\"}";
    CHECK(pp_parse_command(short_id, strlen(short_id), &cmd) == 0, "too-short request_id is rejected");

    char huge[300];
    memset(huge, 'a', sizeof huge - 1);
    huge[sizeof huge - 1] = '\0';
    char big_msg[400];
    snprintf(big_msg, sizeof big_msg, "{\"type\": \"read_now\", \"request_id\": \"%s\"}", huge);
    CHECK(pp_parse_command(big_msg, strlen(big_msg), &cmd) == 0, "oversized request_id is rejected without overflow");

    const char *escaped = "{\"type\": \"read_now\", \"request_id\": \"abcdef\\\"0123\"}";
    CHECK(pp_parse_command(escaped, strlen(escaped), &cmd) == 0, "escaped quote in request_id is rejected");

    CHECK(pp_parse_command(good, 5, &cmd) == 0, "truncated payload is ignored");
    CHECK(pp_parse_command("", 0, &cmd) == 0, "empty payload is ignored");
    CHECK(pp_parse_command(NULL, 0, &cmd) == 0, "NULL payload is ignored");

    printf("%s (%d failure%s)\n", failures ? "FAILED" : "ALL PASSED", failures, failures == 1 ? "" : "s");
    return failures ? 1 : 0;
}
