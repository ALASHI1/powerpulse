/* Parses the server's "read now" command. Format (from the MQTT topic powerpulse/<id>/command):
 *   {"type": "read_now", "request_id": "<hex id>"}
 * Parsing is deliberately strict and bounded: a malformed command is ignored, never trusted. */
#ifndef PP_COMMAND_H
#define PP_COMMAND_H

#include <stddef.h>

#define PP_REQUEST_ID_MAX 64

typedef enum {
    PP_CMD_INVALID = 0,
    PP_CMD_READ_NOW
} pp_command_kind_t;

typedef struct {
    pp_command_kind_t kind;
    char request_id[PP_REQUEST_ID_MAX + 1];
} pp_command_t;

/* Returns 1 and fills `out` for a valid read_now command, 0 otherwise. Never writes past `out`. */
int pp_parse_command(const char *payload, size_t length, pp_command_t *out);

#endif
