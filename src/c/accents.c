#include "accents.h"

#ifndef PBL_PLATFORM_APLITE

typedef struct __attribute__((__packed__)) {
  uint16_t code;
  uint16_t base;             // the plain letter under the mark, or 0: the outline is the whole letter
  uint16_t offset, length;   // the outline's bytes, from the end of this table
  int16_t dx, dy;            // where the mark goes (dx: a whole letter's width)
} Accent;

int accents_collect(const char *text, uint16_t *codes, int count) {
  for (const uint8_t *c = (const uint8_t *)text; *c; c++) {
    if ((*c & 0xE0) != 0xC0 || (c[1] & 0xC0) != 0x80) { continue; }   // (two-byte letters: up to U+07FF)
    uint16_t code = (*c & 0x1F) << 6 | (c[1] & 0x3F);
    int at = 0;
    while (at < count && codes[at] < code) { at++; }
    if ((at < count && codes[at] == code) || count >= ACCENTS_MAX) { continue; }
    memmove(codes + at + 1, codes + at, (count - at) * sizeof(codes[0]));
    codes[at] = code;
    count++;
  }
  return count;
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

FFont *accents_load_font(uint32_t font_resource, uint32_t accents_resource, const uint16_t *codes, int count) {
  if (!count) { return ffont_create_from_resource(font_resource); }
  ResHandle font = resource_get_handle(font_resource), file = resource_get_handle(accents_resource);

  // the font's header, and its index: ranges of letters, then a table of them all
  FFont head;
  resource_load_byte_range(font, 0, (uint8_t *)&head, sizeof(head));
  int ranges = head.glyph_index_length, letters = head.glyph_table_length;
  int index_size = ranges * sizeof(FGlyphRange) + letters * sizeof(FGlyph);
  int outlines_size = resource_size(font) - sizeof(head) - index_size;
  uint8_t *index = malloc(index_size);
  Accent *found = malloc(count * sizeof(Accent));
  if (!index || !found) {
    free(index);
    free(found);
    return ffont_create_from_resource(font_resource);
  }
  resource_load_byte_range(font, sizeof(head), index, index_size);
  FGlyphRange *range = (FGlyphRange *)index;
  FGlyph *letter = (FGlyph *)(index + ranges * sizeof(FGlyphRange));

  // the letters to add (both lists are sorted)
  uint16_t total;
  resource_load_byte_range(file, 0, (uint8_t *)&total, sizeof(total));
  int adding = 0, added_size = 0;
  Accent block[16];
  for (int i = 0, n = 0; i < total && n < count; i++) {
    if (i % 16 == 0) { resource_load_byte_range(file, sizeof(total) + i * sizeof(Accent), (uint8_t *)block, sizeof(block)); }
    const Accent *a = &block[i % 16];
    while (n < count && codes[n] < a->code) { n++; }
    if (n >= count || codes[n] != a->code) { continue; }
    found[adding] = *a;
    added_size += a->length;
    for (int r = 0, t = 0; a->base && r < ranges; t += range[r].end - range[r].begin, r++) {
      if (a->base >= range[r].begin && a->base < range[r].end) { added_size += letter[t + a->base - range[r].begin].path_data_length; }
    }
    adding++;
  }

  // the same font with them in it
  uint8_t *data = malloc(sizeof(head) + index_size + adding * (sizeof(FGlyphRange) + sizeof(FGlyph)) + outlines_size + added_size);
  if (!data) {
    free(index);
    free(found);
    return ffont_create_from_resource(font_resource);
  }
  FFont *out = (FFont *)data;
  *out = head;
  out->glyph_index_length = ranges + adding;
  out->glyph_table_length = letters + adding;
  FGlyphRange *out_range = (FGlyphRange *)(data + sizeof(head));
  FGlyph *out_letter = (FGlyph *)(out_range + ranges + adding);
  uint8_t *outlines = (uint8_t *)(out_letter + letters + adding);
  resource_load_byte_range(font, sizeof(head) + index_size, outlines, outlines_size);
  int end = outlines_size;
  for (int r = 0, a = 0, t = 0; r < ranges || a < adding;) {
    if (a < adding && (r >= ranges || found[a].code < range[r].begin)) {
      const Accent *add = &found[a++];
      *out_range++ = (FGlyphRange) { add->code, add->code + 1 };
      FGlyph glyph = { .path_data_offset = end, .horiz_adv_x = add->dx };
      for (int i = 0, n = 0; add->base && i < ranges; n += range[i].end - range[i].begin, i++) {
        if (add->base < range[i].begin || add->base >= range[i].end) { continue; }
        const FGlyph *base = &letter[n + add->base - range[i].begin];
        memcpy(outlines + end, outlines + base->path_data_offset, base->path_data_length);
        end += base->path_data_length;
        glyph.horiz_adv_x = base->horiz_adv_x;
      }
      resource_load_byte_range(file, sizeof(total) + total * sizeof(Accent) + add->offset, outlines + end, add->length);
      if (add->base) { prv_move_outline((int16_t *)(outlines + end), add->length / 2, add->dx, add->dy); }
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
