#include "accents.h"

#ifndef PBL_PLATFORM_APLITE

typedef struct __attribute__((__packed__)) {
  uint16_t code;
  uint16_t base;     // the plain letter under the mark, or 0: the outline is the whole letter
  uint16_t offset;   // where the outline is, from the end of this table
  uint16_t length;   // its size unpacked, in bytes
  int16_t dx, dy;    // where the mark goes (dx: a whole letter's width)
} Accent;

typedef struct __attribute__((__packed__)) {
  uint16_t count;
  uint16_t grid;     // the outlines' units, in the font's: 1, or more for icons (which are centred on y = 0)
} AccentsHead;

int accents_collect(const char *text, uint16_t *codes, int count) {
  for (const uint8_t *c = (const uint8_t *)text; *c; c++) {
    uint16_t code;
    if ((*c & 0xE0) == 0xC0 && (c[1] & 0xC0) == 0x80) {
      code = (*c & 0x1F) << 6 | (c[1] & 0x3F);
    } else if ((*c & 0xF0) == 0xE0 && (c[1] & 0xC0) == 0x80 && (c[2] & 0xC0) == 0x80) {
      code = (*c & 0x0F) << 12 | (c[1] & 0x3F) << 6 | (c[2] & 0x3F);
    } else {
      continue;
    }
    int at = 0;
    while (at < count && codes[at] < code) { at++; }
    if ((at < count && codes[at] == code) || count >= ACCENTS_MAX) { continue; }
    memmove(codes + at + 1, codes + at, (count - at) * sizeof(codes[0]));
    codes[at] = code;
    count++;
  }
  return count;
}

// ---- Packed outlines (tools/pack_fonts.py says how)

typedef struct {
  ResHandle file;
  uint32_t next;       // the byte after the ones in the buffer
  uint8_t at, count;
  uint8_t buffer[64];
} Reader;

static uint8_t prv_byte(Reader *r) {
  if (r->at >= r->count) {
    r->count = resource_load_byte_range(r->file, r->next, r->buffer, sizeof(r->buffer));
    r->next += r->count;
    r->at = 0;
    if (!r->count) { return 0; }   // (past the end: a damaged file)
  }
  return r->buffer[r->at++];
}

static int16_t prv_coordinate(Reader *r, int16_t *last) {
  int8_t step = prv_byte(r);
  if (step == -128) {
    uint8_t low = prv_byte(r);
    *last = low | prv_byte(r) << 8;
  } else {
    *last += step;
  }
  return *last;
}

// Unpacks `words` 16 bit numbers' worth of outlines
static void prv_unpack(Reader *r, int16_t *out, int words, int grid) {
  int16_t x = 0, y = 0;
  for (int i = 0; i < words;) {
    char command = prv_byte(r);
    if (command == 'P') {   // a polygon
      int points = prv_byte(r);
      if (i + 3 * points + 1 > words) { return; }
      for (int n = 0; n < points; n++) {
        out[i++] = n ? 'L' : 'M';
        out[i++] = prv_coordinate(r, &x) * grid;
        out[i++] = prv_coordinate(r, &y) * grid;
      }
      out[i++] = 'Z';
      continue;
    }
    out[i++] = command;
    int coordinates = command == 'C' ? 6 : command == 'Q' || command == 'S' ? 4 : command == 'M' || command == 'L' || command == 'T' ? 2 : 0;
    if (command == 'H' && i < words) { out[i++] = prv_coordinate(r, &x) * grid; }
    if (command == 'V' && i < words) { out[i++] = prv_coordinate(r, &y) * grid; }
    for (int n = 0; n < coordinates && i < words; n++) { out[i++] = prv_coordinate(r, n % 2 ? &y : &x) * grid; }
  }
}

// Moves an outline (fctx's: a letter, then its coordinates, all 16 bit)
static void prv_move_outline(int16_t *data, int words, int16_t dx, int16_t dy) {
  for (int i = 0; i < words;) {
    int16_t command = data[i++];
    int coordinates = command == 'C' ? 6 : command == 'Q' || command == 'S' ? 4 : command == 'M' || command == 'L' || command == 'T' ? 2 : 0;
    if (command == 'H') { data[i++] += dx; }
    if (command == 'V') { data[i++] += dy; }
    for (int n = 0; n < coordinates && i < words; n++, i++) { data[i] += n % 2 ? dy : dx; }
  }
}

typedef struct {
  Accent accent;
  uint32_t resource;
  uint32_t outline;   // where it is in the file
  uint16_t grid;
} Found;

FFont *accents_load_font(uint32_t font_resource, const uint32_t *files, int file_count, const uint16_t *codes, int count) {
  // the font's header, and its index: ranges of letters, then a table of them all
  ResHandle font = resource_get_handle(font_resource);
  FFont head;
  if (resource_load_byte_range(font, 0, (uint8_t *)&head, sizeof(head)) != sizeof(head)) { return NULL; }
  int ranges = head.glyph_index_length, letters = head.glyph_table_length;
  int index_size = ranges * sizeof(FGlyphRange) + letters * sizeof(FGlyph);
  uint8_t *index = malloc(index_size);
  if (!index) { return NULL; }
  resource_load_byte_range(font, sizeof(head), index, index_size);
  FGlyphRange *range = (FGlyphRange *)index;
  FGlyph *letter = (FGlyph *)(index + ranges * sizeof(FGlyphRange));
  int outlines_size = letter[letters - 1].path_data_offset + letter[letters - 1].path_data_length;

  // the letters to add (all the lists are sorted)
  Found *found = count ? malloc(count * sizeof(Found)) : NULL;   // (no memory: the font without them)
  int adding = 0, added_size = 0;
  for (int f = 0, n = 0; found && f < file_count; f++) {
    ResHandle file = resource_get_handle(files[f]);
    AccentsHead file_head;
    resource_load_byte_range(file, 0, (uint8_t *)&file_head, sizeof(file_head));
    Accent block[16];
    for (int i = 0; i < file_head.count && n < count; i++) {
      if (i % 16 == 0) { resource_load_byte_range(file, sizeof(file_head) + i * sizeof(Accent), (uint8_t *)block, sizeof(block)); }
      const Accent *a = &block[i % 16];
      while (n < count && codes[n] < a->code) { n++; }
      if (n >= count || codes[n] != a->code) { continue; }
      found[adding] = (Found) { .accent = *a, .resource = files[f], .grid = file_head.grid,
                                .outline = sizeof(file_head) + file_head.count * sizeof(Accent) + a->offset };
      added_size += a->length;
      for (int r = 0, t = 0; a->base && r < ranges; t += range[r].end - range[r].begin, r++) {
        if (a->base >= range[r].begin && a->base < range[r].end) { added_size += letter[t + a->base - range[r].begin].path_data_length; }
      }
      adding++;
    }
  }

  // the same font with them in it (or without, if they won't fit)
  uint8_t *data = malloc(sizeof(head) + index_size + adding * (sizeof(FGlyphRange) + sizeof(FGlyph)) + outlines_size + added_size);
  if (!data && adding) {
    adding = 0;
    data = malloc(sizeof(head) + index_size + outlines_size);
  }
  if (!data) {
    free(index);
    free(found);
    return NULL;
  }
  FFont *out = (FFont *)data;
  *out = head;
  out->glyph_index_length = ranges + adding;
  out->glyph_table_length = letters + adding;
  FGlyphRange *out_range = (FGlyphRange *)(data + sizeof(head));
  FGlyph *out_letter = (FGlyph *)(out_range + ranges + adding);
  uint8_t *outlines = (uint8_t *)(out_letter + letters + adding);
  Reader reader = { .file = font, .next = sizeof(head) + index_size };
  for (int i = 0; i < letters; i++) {
    prv_unpack(&reader, (int16_t *)(outlines + letter[i].path_data_offset), letter[i].path_data_length / 2, 1);
  }
  int end = outlines_size;
  for (int r = 0, a = 0, t = 0; r < ranges || a < adding;) {
    if (a < adding && (r >= ranges || found[a].accent.code < range[r].begin)) {
      const Found *from = &found[a++];
      const Accent *add = &from->accent;
      *out_range++ = (FGlyphRange) { add->code, add->code + 1 };
      FGlyph glyph = { .path_data_offset = end, .horiz_adv_x = add->dx };
      for (int i = 0, n = 0; add->base && i < ranges; n += range[i].end - range[i].begin, i++) {
        if (add->base < range[i].begin || add->base >= range[i].end) { continue; }
        const FGlyph *base = &letter[n + add->base - range[i].begin];
        memcpy(outlines + end, outlines + base->path_data_offset, base->path_data_length);
        end += base->path_data_length;
        glyph.horiz_adv_x = base->horiz_adv_x;
      }
      int16_t *outline = (int16_t *)(outlines + end);
      reader = (Reader) { .file = resource_get_handle(from->resource), .next = from->outline };
      prv_unpack(&reader, outline, add->length / 2, from->grid);
      if (add->base) { prv_move_outline(outline, add->length / 2, add->dx, add->dy); }
      if (from->grid > 1) { prv_move_outline(outline, add->length / 2, 0, head.cap_height / 2); }   // an icon: level with the capitals
      end += add->length;
      glyph.path_data_length = end - glyph.path_data_offset;
      *out_letter++ = glyph;
    } else {
      int size = range[r].end - range[r].begin;
      memcpy(out_letter, letter + t, size * sizeof(FGlyph));
      out_letter += size;
      t += size;
      *out_range++ = range[r++];
    }
  }
  free(index);
  free(found);
  return out;
}

#endif
