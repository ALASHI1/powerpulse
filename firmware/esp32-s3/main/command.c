#include "command.h"
#include <string.h>

/* Finds `"key"` followed by a colon and a double-quoted string value, and copies the value into
 * dst (bounded). Returns 1 on success. Only plain ASCII ids are accepted. */
static int extract_string(const char *json, size_t length, const char *key, char *dst, size_t dst_size)
{
    char needle[40];
    size_t key_len = strlen(key);
    if (key_len + 4 > sizeof needle) {
        return 0;
    }
    needle[0] = '"';
    memcpy(&needle[1], key, key_len);
    needle[1 + key_len] = '"';
    needle[2 + key_len] = '\0';

    const char *end = json + length;
    const char *p = json;
    while (p < end) {
        const char *hit = NULL;
        for (const char *q = p; q + strlen(needle) <= end; q++) {
            if (memcmp(q, needle, strlen(needle)) == 0) { hit = q; break; }
        }
        if (!hit) return 0;
        p = hit + strlen(needle);
        while (p < end && (*p == ' ' || *p == '\t')) p++;
        if (p >= end || *p != ':') continue;
        p++;
        while (p < end && (*p == ' ' || *p == '\t')) p++;
        if (p >= end || *p != '"') return 0;
        p++;
        size_t n = 0;
        while (p < end && *p != '"') {
            unsigned char c = (unsigned char)*p;
            if (c < 0x20 || c > 0x7e || c == '\\') return 0;   /* reject escapes and control chars */
            if (n + 1 >= dst_size) return 0;                    /* too long */
            dst[n++] = (char)c;
            p++;
        }
        if (p >= end) return 0;
        dst[n] = '\0';
        return 1;
    }
    return 0;
}

static int is_hex_id(const char *s)
{
    size_t n = strlen(s);
    if (n < 8 || n > PP_REQUEST_ID_MAX) return 0;
    for (size_t i = 0; i < n; i++) {
        char c = s[i];
        int ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
        if (!ok) return 0;
    }
    return 1;
}

int pp_parse_command(const char *payload, size_t length, pp_command_t *out)
{
    if (!payload || !out) return 0;
    out->kind = PP_CMD_INVALID;
    out->request_id[0] = '\0';

    char type[16];
    if (!extract_string(payload, length, "type", type, sizeof type)) return 0;
    if (strcmp(type, "read_now") != 0) return 0;

    if (!extract_string(payload, length, "request_id", out->request_id, sizeof out->request_id)) return 0;
    if (!is_hex_id(out->request_id)) return 0;

    out->kind = PP_CMD_READ_NOW;
    return 1;
}
