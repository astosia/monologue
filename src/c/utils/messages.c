#include "messages.h"

static uint32_t s_inbox, s_outbox;
static int s_tries;

static void prv_open(void *data) {
  AppMessageResult result = app_message_open(s_inbox, s_outbox);
  if (result == APP_MSG_OK || result == APP_MSG_INVALID_STATE) { return; }   // (INVALID_STATE: already open)
  if (++s_tries <= 10) {
    APP_LOG(APP_LOG_LEVEL_WARNING, "messages: open failed (%d), trying again", (int)result);
    app_timer_register(100 * s_tries, prv_open, NULL);
  } else {
    APP_LOG(APP_LOG_LEVEL_ERROR, "messages: couldn't open (%d)", (int)result);
  }
}

void messages_open(uint32_t inbox_size, uint32_t outbox_size) {
  s_inbox = inbox_size;
  s_outbox = outbox_size;
  s_tries = 0;
  prv_open(NULL);
}

bool messages_request(uint32_t key, uint8_t value) {
  DictionaryIterator *iter = NULL;
  // (no iterator if a message is still in flight or the outbox isn't open: writing anyway would
  // go through a stray pointer)
  if (app_message_outbox_begin(&iter) != APP_MSG_OK || !iter) { return false; }
  dict_write_uint8(iter, key, value);
  return app_message_outbox_send() == APP_MSG_OK;
}

int messages_tuple_int(const Tuple *t) {
  if (!t) { return 0; }
  if (t->type == TUPLE_CSTRING) { return atoi(t->value->cstring); }
  switch (t->length) {
    case 1: return t->type == TUPLE_INT ? t->value->int8 : t->value->uint8;
    case 2: return t->type == TUPLE_INT ? t->value->int16 : t->value->uint16;
    default: return t->value->int32;
  }
}

void messages_tuple_text(const Tuple *t, char *out, size_t size) {
  if (!out || size == 0) { return; }
  out[0] = '\0';
  if (!t || t->type != TUPLE_CSTRING) { return; }
  strncpy(out, t->value->cstring, size - 1);
  out[size - 1] = '\0';
  // cut in the middle of a character (UTF-8: 2-4 bytes)? drop the part left over, so the font
  // code never meets half a character
  size_t len = strlen(out);
  if (len == 0) { return; }
  size_t i = len;
  while (i > 0 && ((uint8_t)out[i - 1] & 0xC0) == 0x80) { i--; }   // back over continuation bytes
  if (i == 0) { out[0] = '\0'; return; }
  uint8_t lead = (uint8_t)out[i - 1];
  size_t need = lead >= 0xF0 ? 4 : lead >= 0xE0 ? 3 : lead >= 0xC0 ? 2 : 1;
  if (len - (i - 1) < need) { out[i - 1] = '\0'; }
}
