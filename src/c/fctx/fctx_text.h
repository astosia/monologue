#pragma once
#include <pebble.h>
#include "fctx.h"
#include "ffont.h"

// Memory-safe fctx text, from Tangent's prv_fctx_begin and prv_fill_text (see references/fctx-fonts.md).
//
//   FContext fctx;
//   if (!fctx_text_begin(&fctx, ctx)) return;     // no memory even for B&W: skip this frame's text
//   fctx_set_fill_color(&fctx, colour);
//   fctx_set_text_em_height(&fctx, font, 28);
//   fctx_text_fill(&fctx, font, "10:08", GTextAlignmentCenter, FTextAnchorMiddle, 0, FPointI(72, 84));
//   fctx_deinit_context(&fctx);

// fctx_init_context, but never a crash: it takes the anti-aliasing buffer for as many rows as
// there's memory for (halving down to 8; the vendored fctx), and only if not even 8 rows fit falls
// back to black & white (1 bit per pixel) for this frame. False if even that fails.
bool fctx_text_begin(FContext *fctx, GContext *ctx);

// One piece of text, turned by `rot` (TRIG_MAX_ANGLE = a full turn) about `offset`: in one go
// if the buffer covers the screen, else measured and then drawn band by band. Same picture.
void fctx_text_fill(FContext *fctx, FFont *font, const char *text, GTextAlignment align,
                    FTextAnchor anchor, uint32_t rot, FPoint offset);
