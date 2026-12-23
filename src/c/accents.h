#pragma once
#include <pebble.h>

// Accented letters for the fctx fonts, added as a font is loaded: only the ones asked for, as all of
// them would fill the memory. The files are made by tools/add_accents.py.

#ifndef PBL_PLATFORM_APLITE
#include "fctx/ffont.h"

#define ACCENTS_MAX 32

// Adds the letters in `text` that aren't plain ASCII to `codes` (sorted, each once). Returns how many
// there are now.
int accents_collect(const char *text, uint16_t *codes, int count);

// The font, with those of `codes` it hasn't got and the accents file has. NULL if there's no memory.
FFont *accents_load_font(uint32_t font_resource, uint32_t accents_resource, const uint16_t *codes, int count);
#endif
