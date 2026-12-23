#include <pebble.h>
#if !(defined(PBL_PLATFORM_APLITE) && defined(FCTX_NO_APLITE))
#include "fctx_text.h"

bool fctx_text_begin(FContext *fctx, GContext *ctx) {
#ifdef PBL_COLOR
  fctx_enable_aa(true);
#endif
  fctx_init_context(fctx, ctx);
  if (!fctx->flag_buffer) {
    fctx->gctx = NULL;   // so a stray fctx_deinit_context won't free a buffer that doesn't exist
#ifdef PBL_COLOR
    APP_LOG(APP_LOG_LEVEL_WARNING, "fctx: no memory for anti-aliased text (%d bytes free), drawing without",
            (int)heap_bytes_free());
    fctx_enable_aa(false);
    fctx_init_context(fctx, ctx);
    if (!fctx->flag_buffer) {
      fctx->gctx = NULL;
      fctx_enable_aa(true);
      return false;
    }
#else
    return false;
#endif
  }
  fctx_set_color_bias(fctx, 0);
  return true;
}

void fctx_text_fill(FContext *fctx, FFont *font, const char *text, GTextAlignment align,
                    FTextAnchor anchor, uint32_t rot, FPoint offset) {
  fctx_set_rotation(fctx, rot);
  fctx_set_offset(fctx, offset);
  int band = fctx_band_rows(fctx), h = fctx->flag_bounds.size.h;
  if (band >= h) {
    fctx_begin_fill(fctx);
    fctx_draw_string(fctx, text, font, align, anchor);
    fctx_end_fill(fctx);
    return;
  }
  fctx->band_y = 0;
  fctx->measuring = true;   // its extent, without drawing
  fctx_begin_fill(fctx);
  fctx_draw_string(fctx, text, font, align, anchor);
  fctx->measuring = false;
  int top = FIXED_TO_INT(fctx->extent_min.y) - 1, bottom = FIXED_TO_INT(fctx->extent_max.y) + 1;
  if (top < 0) { top = 0; }
  if (bottom > h - 1) { bottom = h - 1; }
  for (int y = top; y <= bottom; y += band) {
    fctx->band_y = y;
    fctx_begin_fill(fctx);
    fctx_draw_string(fctx, text, font, align, anchor);
    fctx_end_fill(fctx);
  }
  fctx->band_y = 0;
}
#endif
