#pragma once
#include <pebble.h>

// Loads the fctx fonts, which are packed (tools/pack_fonts.py), with only the accented letters and weather
// icons that are asked for: all of them would fill the memory. Those are in files of their own, made by
// tools/add_accents.py and tools/weather_icons.py.

#ifndef PBL_PLATFORM_APLITE
#include "fctx/ffont.h"

#define ACCENTS_MAX 32

// Adds the letters in `text` that aren't plain ASCII to `codes` (sorted, each once). Returns how many
// there are now.
int accents_collect(const char *text, uint16_t *codes, int count);

// The font, with those of `codes` it hasn't got and one of the `files` has. (Each file's characters come
// after the one before's.) NULL if there's no memory.
FFont *accents_load_font(uint32_t font_resource, const uint32_t *files, int file_count, const uint16_t *codes, int count);
#endif
