#pragma once
#include <pebble.h>

// Watch-side messaging with the fixes from Tangent 5.3 (see the watchfaces skill).
//
//   messages_open(inbox_size, MESSAGES_OUTBOX_INT32S(3));   // in init, after registering handlers
//   messages_request(0, 0);            // "send me weather": safe if the outbox is busy or not open
//   int v = messages_tuple_int(t);     // a select ("1") or a slider (1): Clay sends both kinds
//   messages_tuple_text(t, buf, sizeof buf);   // copies and drops a cut-off UTF-8 character

// The outbox for n int32 values. dict_calc_buffer_size takes one size PER VALUE: given one size
// for three values it reads the other two from whatever is in the registers, and can ask for an
// outbox too big to allocate, so nothing opens and every phone message is NACKed.
// (dict_calc_buffer_size's own sum: a 1-byte header, then 7 bytes of key/type/length per value)
#define MESSAGES_OUTBOX_INT32S(n) (1 + (n) * (7 + sizeof(int32_t)))

// Opens AppMessage. If it fails (a previous app's inbox can still be registered for a moment
// right after launch), tries again after 100ms, 200ms ... up to 10 times (~5.5 s), with a log line.
void messages_open(uint32_t inbox_size, uint32_t outbox_size);

// Sends {key: value}. False (and nothing written) if the outbox can't be had right now.
bool messages_request(uint32_t key, uint8_t value);

// A setting as a number, whether Clay sent it as text ("1", selects) or a number (sliders, toggles)
int messages_tuple_int(const Tuple *t);

// A setting as text, cut to fit `size` without leaving half a UTF-8 character at the end
void messages_tuple_text(const Tuple *t, char *out, size_t size);
