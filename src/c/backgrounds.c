#include "backgrounds.h"

// Tangent's backgrounds, apart from the painted rainbow: the same maps and the same arithmetic, so
// they look the same, except that the rose isn't darkened at the bottom (as in Loupe).

#ifdef PBL_COLOR
// ---- Background pictures (colour watches) -----------------------------------------------------
// Each picture is a "map" resource made by tools/make_backgrounds.py: one byte per pixel saying
// where that pixel sits along the colours picked in settings (PicColor1-4), not what colour it
// is. At draw time a 256-entry table turns map bytes into colours, which are then dithered to
// the 64 Pebble colours, so any colours can be chosen without new images. (The same arithmetic
// is in make_backgrounds.py and modifications.js - keep all three in step.)
//
// Map resource: 8-byte header 'T', mode, width (LE16), height (LE16), kind, 0; for rainbows
// (kind 1) a 256 x 3-byte table (position, whiteness, value) follows; then width*height bytes.
// Modes: 0 = full size, 1 = half size smoothed back up, 2 = half size in 2x2 blocks, 3 = a tile.

#define PICTURE_STOPS BACKGROUND_COLOURS
#define PICTURE_HEADER_SIZE 8
#define PICTURE_TABLE_SIZE 768
#define PICTURE_MAX_ROW 260

// BackgroundStyle -> resource. 2 rose rainbow, 3.. the finishes.
static uint32_t prv_picture_resource(int style) {
  switch (style) {
    case 2: return RESOURCE_ID_BG_ROSE;
    case 3: return RESOURCE_ID_BG_SUNBURST;
    case 4: return RESOURCE_ID_BG_HAMMERED;
    case 6: return RESOURCE_ID_BG_FUME;
    case 7: return RESOURCE_ID_BG_ENAMEL;
    case 9: return RESOURCE_ID_BG_TEXTURED;
    default: return 0;   // includes 1, 5 and 8 (painted rainbow, wave and lacquer: not in Monologue): flat colour
  }
}

typedef struct { int r, g, b; } PicRGB;

static PicRGB prv_pic_rgb(GColor c) {
  PicRGB o = { ((c.argb >> 4) & 3) * 85, ((c.argb >> 2) & 3) * 85, (c.argb & 3) * 85 };
  return o;
}

// a + (b - a) * num / den, rounding towards a
static int prv_pic_step(int a, int b, int num, int den) {
  return b >= a ? a + (b - a) * num / den : a - (a - b) * num / den;
}

// Integer HSV: h 0..1535 (6 x 256), s and v 0..255
static void prv_pic_to_hsv(PicRGB c, int *h, int *s, int *v) {
  int mx = c.r > c.g ? (c.r > c.b ? c.r : c.b) : (c.g > c.b ? c.g : c.b);
  int mn = c.r < c.g ? (c.r < c.b ? c.r : c.b) : (c.g < c.b ? c.g : c.b);
  int d = mx - mn;
  *v = mx;
  *s = mx ? d * 255 / mx : 0;
  if (d == 0) { *h = 0; return; }
  int hh;
  if (mx == c.r)      { hh = c.g >= c.b ? 256 * (c.g - c.b) / d : 1536 - 256 * (c.b - c.g) / d; }
  else if (mx == c.g) { hh = c.b >= c.r ? 512 + 256 * (c.b - c.r) / d : 512 - 256 * (c.r - c.b) / d; }
  else                { hh = c.r >= c.g ? 1024 + 256 * (c.r - c.g) / d : 1024 - 256 * (c.g - c.r) / d; }
  *h = hh % 1536;
}

static PicRGB prv_pic_from_hsv(int h, int s, int v) {
  int region = h / 256, f = h % 256;
  int p = v * (255 - s) / 255;
  int q = v * (255 - s * f / 256) / 255;
  int t = v * (255 - s * (256 - f) / 256) / 255;
  PicRGB o;
  switch (region) {
    case 0:  o.r = v; o.g = t; o.b = p; break;
    case 1:  o.r = q; o.g = v; o.b = p; break;
    case 2:  o.r = p; o.g = v; o.b = t; break;
    case 3:  o.r = p; o.g = q; o.b = v; break;
    case 4:  o.r = t; o.g = p; o.b = v; break;
    default: o.r = v; o.g = p; o.b = q; break;
  }
  return o;
}

// num/den of the way from colour a to b, going round the colour wheel the short way
static PicRGB prv_pic_blend(PicRGB a, PicRGB b, int num, int den) {
  int ha, sa, va, hb, sb, vb;
  prv_pic_to_hsv(a, &ha, &sa, &va);
  prv_pic_to_hsv(b, &hb, &sb, &vb);
  if (sa == 0) { ha = hb; }
  if (sb == 0) { hb = ha; }
  int dh = hb - ha;
  if (dh > 768) { dh -= 1536; } else if (dh < -768) { dh += 1536; }
  int h = dh >= 0 ? ha + dh * num / den : ha - (-dh) * num / den;
  h = (h + 1536) % 1536;
  return prv_pic_from_hsv(h, prv_pic_step(sa, sb, num, den), prv_pic_step(va, vb, num, den));
}

// Fills lut[256][3] with each map byte's colour as 0..48 per channel (ready to dither).
static bool prv_build_picture_lut(uint8_t (*lut)[3], int style, const GColor *colours, ResHandle handle) {
  PicRGB stops[PICTURE_STOPS];
  for (int i = 0; i < PICTURE_STOPS; i++) { stops[i] = prv_pic_rgb(colours[i]); }
  // finishes ramp shadow -> main -> highlight; the shadow is black, except for sunburst, whose
  // colour 2 is its shadow (it only runs shadow -> main)
  PicRGB shadow = { 0, 0, 0 };
  if (style == 3) { shadow = stops[1]; }
  uint8_t chunk[48];   // rainbow table, read 16 entries at a time
  for (int b = 0; b < 256; b++) {
    PicRGB c;
    if (style >= 3) {
      // finishes: shadow (0) -> main colour (128) -> highlight (255)
      if (b <= 128) {
        c.r = prv_pic_step(shadow.r, stops[0].r, b, 128);
        c.g = prv_pic_step(shadow.g, stops[0].g, b, 128);
        c.b = prv_pic_step(shadow.b, stops[0].b, b, 128);
      } else {
        c.r = prv_pic_step(stops[0].r, stops[1].r, b - 128, 127);
        c.g = prv_pic_step(stops[0].g, stops[1].g, b - 128, 127);
        c.b = prv_pic_step(stops[0].b, stops[1].b, b - 128, 127);
      }
    } else {
      if (b % 16 == 0 &&
          resource_load_byte_range(handle, PICTURE_HEADER_SIZE + b * 3, chunk, sizeof(chunk)) != sizeof(chunk)) {
        return false;
      }
      int pos = chunk[(b % 16) * 3], white = chunk[(b % 16) * 3 + 1], value = chunk[(b % 16) * 3 + 2];
      // rose: left side via stop2, right side via stop3, to stop4
      PicRGB mid = pos >= 128 ? stops[2] : stops[1];
      int q = pos & 127;
      c = (2 * q <= 127) ? prv_pic_blend(stops[0], mid, 2 * q, 127)
                         : prv_pic_blend(mid, stops[3], 2 * q - 127, 127);
      c.r = (c.r + (255 - c.r) * white / 255) * value / 255;
      c.g = (c.g + (255 - c.g) * white / 255) * value / 255;
      c.b = (c.b + (255 - c.b) * white / 255) * value / 255;
    }
    lut[b][0] = (c.r * 48 + 127) / 255;
    lut[b][1] = (c.g * 48 + 127) / 255;
    lut[b][2] = (c.b * 48 + 127) / 255;
  }
  return true;
}

static const uint8_t PICTURE_BAYER[4][4] = { { 0, 8, 2, 10 }, { 12, 4, 14, 6 }, { 3, 11, 1, 9 }, { 15, 7, 13, 5 } };

// Draws background picture `style` straight into the frame buffer, one row at a time. The
// colour table and two row buffers (~1.2KB) are allocated here and freed before returning, so
// nothing is held while the text layers need fctx's full-screen buffer. Returns false (and the
// caller fills with the flat colour) if the resource is missing or wrong, or memory is short.
bool background_draw(GContext *ctx, int style, const GColor *colours, GRect area) {
  uint32_t resource_id = prv_picture_resource(style);
  ResHandle handle = resource_id ? resource_get_handle(resource_id) : NULL;
  if (!handle) {
    return false;
  }
  uint8_t header[PICTURE_HEADER_SIZE];
  if (resource_load_byte_range(handle, 0, header, sizeof(header)) != sizeof(header) || header[0] != 'T') {
    return false;
  }
  int mode = header[1];
  int sw = header[2] | (header[3] << 8);
  int sh = header[4] | (header[5] << 8);
  uint32_t data_offset = PICTURE_HEADER_SIZE + (header[6] ? PICTURE_TABLE_SIZE : 0);
  if (sw <= 0 || sh <= 0 || sw > PICTURE_MAX_ROW || resource_size(handle) != data_offset + (uint32_t)(sw * sh)) {
    APP_LOG(APP_LOG_LEVEL_WARNING, "background %d: bad picture resource", style);
    return false;
  }

  uint8_t (*lut)[3] = malloc(256 * 3);
  uint8_t *row_a = malloc(sw);
  uint8_t *row_b = malloc(sw);
  bool ok = lut && row_a && row_b && prv_build_picture_lut(lut, style, colours, handle);
  GBitmap *fb = ok ? graphics_capture_frame_buffer(ctx) : NULL;
  if (fb) {
    GRect fb_bounds = gbitmap_get_bounds(fb);
    int w = fb_bounds.size.w;
    int h = fb_bounds.size.h;
    int y_start = area.origin.y < 0 ? 0 : area.origin.y;
    int y_end = area.origin.y + area.size.h < h ? area.origin.y + area.size.h : h;
    for (int y = y_start; y < y_end; y++) {
      GBitmapDataRowInfo row = gbitmap_get_data_row_info(fb, y);
      int x0 = row.min_x;
      int x1 = row.max_x < w - 1 ? row.max_x : w - 1;
      if (x1 < x0) {
        continue;
      }
      // the source row(s) this screen row comes from
      int py = y;
      int src_y = mode == 0 ? py : (mode == 3 ? py % sh : py >> 1);
      if (src_y >= sh) { src_y = sh - 1; }
      resource_load_byte_range(handle, data_offset + src_y * sw, row_a, sw);
      if (mode == 1) {
        int k2 = (py & 1) ? src_y + 1 : src_y - 1;
        if (k2 < 0) { k2 = 0; }
        if (k2 >= sh) { k2 = sh - 1; }
        resource_load_byte_range(handle, data_offset + k2 * sw, row_b, sw);
      }
      const uint8_t *bayer = PICTURE_BAYER[y & 3];
      for (int x = x0; x <= x1; x++) {
        int s;
        if (mode == 0) {
          s = row_a[x < sw ? x : sw - 1];
        } else if (mode == 2) {
          int j = x >> 1;
          s = row_a[j < sw ? j : sw - 1];
        } else if (mode == 3) {
          s = row_a[x % sw];
        } else {   // mode 1: half size, smoothed back up (weights 3:1 each way)
          int j = x >> 1;
          if (j >= sw) { j = sw - 1; }
          int j2 = (x & 1) ? j + 1 : j - 1;
          if (j2 < 0) { j2 = 0; }
          if (j2 >= sw) { j2 = sw - 1; }
          int near = 3 * row_a[j] + row_b[j];
          int far = 3 * row_a[j2] + row_b[j2];
          s = (3 * near + far + 8) >> 4;
        }
        int t = bayer[x & 3];
        const uint8_t *e = lut[s];
        row.data[x] = 0xC0 | (((e[0] + t) >> 4) << 4) | (((e[1] + t) >> 4) << 2) | ((e[2] + t) >> 4);
      }
    }
    graphics_release_frame_buffer(ctx, fb);
  }
  free(row_b);
  free(row_a);
  free(lut);
  return fb != NULL;
}
#endif
