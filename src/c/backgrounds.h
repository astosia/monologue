#pragma once
#include <pebble.h>

#define BACKGROUND_COLOURS 4

// Fills `area` with background `style` in these colours. False if it couldn't (the caller then
// fills with the flat colour). Colour watches only.
bool background_draw(GContext *ctx, int style, const GColor *colours, GRect area);
