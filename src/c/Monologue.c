#include <pebble.h>
#include "Monologue.h"
#include "layout.h"
#include "backgrounds.h"
#include "utils/weekday.h"
#include "utils/month.h"
#include "utils/MathUtils.h"
#include "utils/messages.h"

// How each watch draws text:
//  - colour watches: fctx, anti-aliased, at any size
//  - diorite, flint: bitmap fonts at 100% size (they look best), fctx at any other size
//  - aplite: bitmap fonts only, so its positions are always 100%
#ifdef PBL_BW
#define HAS_BITMAP_TEXT
#endif
#ifndef PBL_PLATFORM_APLITE
#define HAS_FCTX
#include "fctx/fctx.h"
#include "fctx/ffont.h"
#include "fctx/fctx_text.h"
#endif

#define HAND_SHADOW 2                // px down and right
#define TICK_LENGTH 16               // the major ticks'; the minor ones are half that
#define RECT_TICK_OVERRUN 10         // rectangular dial: ticks run this far off the screen's edge
#define PHONE_LOST_MIN_SECONDS 10    // shorter drops than this don't get a reconnect buzz

// The setting a colour comes from: the colour watches' or the black & white ones'
#define COLOUR(c, bw) PBL_IF_COLOR_ELSE(settings.c, settings.bw)

static Window *s_window;
static Layer *s_bg_layer;      // background and ticks
static Layer *s_icons_layer;   // Bluetooth and Quiet Time
static Layer *s_text_layer;    // the four positions
static Layer *s_hand_layer;
static GRect bounds;

static ClaySettings settings;
static bool s_have_settings;   // false until this watch has settings of its own (see prv_load_settings)
static struct tm s_now;

static GFont s_icon_font;
#ifdef HAS_BITMAP_TEXT
static GFont s_bitmap_font[ROLE_COUNT];
static int s_bitmap_font_loaded;   // FONT_..., 0 = none
#endif
#ifdef HAS_FCTX
static FFont *s_ffont;
static int s_ffont_loaded;
#endif

// ---------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------

static void prv_save_settings(void) {
  persist_write_data(SETTINGS_KEY, &settings, sizeof(settings));
  s_have_settings = true;
}

static void prv_default_settings(void) {
  memset(&settings, 0, sizeof(settings));
  strcpy(settings.PosLeft, "hr");
  strcpy(settings.PosRight, "ap");
  strcpy(settings.PosTop, "lo");
  strcpy(settings.PosBottom, "dt");
  settings.EnableBattery = true;
  settings.EnableBatteryLine = true;
  strcpy(settings.LogoText, "monologue");
  settings.showMajorTick = true;
  settings.showMinorTick = true;
  settings.MinorTickCount = 60;
  settings.DigitalHour = true;
  settings.ForegroundShape = true;
  settings.Font = FONT_CONTHRAX;
  settings.CentreSize = layout.centre;
  settings.InnerCentreSize = layout.inner_centre;
  settings.HandThickness = 2;
  settings.BackSize = 4;
  settings.BackLen = layout.back_len;
  // The White themes' colours (as in src/pkjs/themes.js), until the phone sends the chosen ones
  settings.BackgroundColor1 = GColorWhite;
  settings.MinuteHandShadowColor = GColorBabyBlueEyes;
  settings.MinorTickColor = GColorBabyBlueEyes;
  settings.MajorTickColor = GColorCobaltBlue;
  settings.DateColor = GColorDarkGray;
  settings.HourDigitsColor = GColorCobaltBlue;
  settings.MinutesHandColor = GColorCobaltBlue;
  settings.BatteryLineColor = GColorOrange;
  settings.BTQTColor = GColorDarkGray;
  settings.BWBackgroundColor1 = GColorWhite;
  settings.BWMinuteHandShadowColor = GColorDarkGray;
  settings.BWMinHandBatLineColor = GColorBlack;
  settings.BWHourDigitsColor = GColorBlack;
  settings.BWMajorTickColor = GColorBlack;
  settings.BWDateColor = GColorBlack;
  settings.BWBTQTColor = GColorBlack;
  settings.ShadowOn = true;
  settings.BWShadowOn = true;
  for (int i = 0; i < SLOT_COUNT; i++) { settings.SlotSize[i] = 100; }
  strcpy(settings.VibeMode, "0");
  strcpy(settings.DateLanguage, "auto");   // (DateFormat: all DATE_WEEKDAY_DAY, 0)
  settings.ReconnectBuzz = true;
  settings.ShowBTQTIcons = true;
}

// Until 2.3 the date and logo had on / off settings. Off is now a choice for the position.
static void prv_update_old_position(char shows[4]) {
  if (strcmp(shows, "dt") == 0 && !settings.EnableDate) { strcpy(shows, "em"); }
  if (strcmp(shows, "lo") != 0) { return; }
  if (!settings.EnableLogo) {
    strcpy(shows, "ba");
  } else if (!settings.EnableBattery && !settings.EnableBatteryLine) {
    strcpy(shows, "lg");
  }
}

static void prv_load_settings(void) {
  prv_default_settings();
  if (persist_exists(SETTINGS_KEY)) {
    // (fields added since they were saved keep their defaults)
    persist_read_data(SETTINGS_KEY, &settings, sizeof(settings));
    s_have_settings = true;
  } else if (persist_get_size(OLD_SETTINGS_KEY) == OLD_SETTINGS_SIZE) {
    // Saved by 2.1 or older: the same fields in the same places
    persist_read_data(OLD_SETTINGS_KEY, &settings, OLD_SETTINGS_SIZE);
    strcpy(settings.VibeMode, settings.VibeOn ? "1" : "0");
    prv_update_old_position(settings.PosTop);
    prv_update_old_position(settings.PosRight);
    prv_update_old_position(settings.PosBottom);
    prv_update_old_position(settings.PosLeft);
    s_have_settings = true;
  }
  // Otherwise it's new, or updated from 2.2 or 2.3, whose saved settings are laid out differently:
  // defaults for now, and the phone sends its own copy when it starts (OnlyIfNew, below).
  // 2.1.0's settings page had no default here and saved a blank, which lost the AM/PM marker
  // ("Empty" is "em", so a blank was never chosen)
  if (settings.PosRight[0] == '\0') { strcpy(settings.PosRight, "ap"); }
}

static const char *prv_slot_shows(int slot) {
  switch (slot) {
    case SLOT_TOP:    return settings.PosTop;
    case SLOT_RIGHT:  return settings.PosRight;
    case SLOT_BOTTOM: return settings.PosBottom;
    default:          return settings.PosLeft;
  }
}

// ---------------------------------------------------------------------------------------------
// Fonts
// ---------------------------------------------------------------------------------------------

#ifdef HAS_BITMAP_TEXT
// By font, then digits / battery and AM/PM / date / logo: the sizes in layout.text_size
static const uint32_t BITMAP_FONT_IDS[2][ROLE_COUNT] = {
  { RESOURCE_ID_FONT_CONTHRAX_24, RESOURCE_ID_FONT_CONTHRAX_10, RESOURCE_ID_FONT_CONTHRAX_9, RESOURCE_ID_FONT_CONTHRAX_8 },
  { RESOURCE_ID_FONT_JOHNSTON_24, RESOURCE_ID_FONT_JOHNSTON_10, RESOURCE_ID_FONT_JOHNSTON_9, RESOURCE_ID_FONT_JOHNSTON_8 },
};
// From the top of the text box to the middle of its capitals, in half pixels, as the fonts come
// out of the build (tools/font_metrics.py prints them)
static const int8_t BITMAP_CAP_MIDDLE[2][ROLE_COUNT] = { { 31, 13, 11, 10 }, { 29, 12, 11, 10 } };

static void prv_unload_bitmap_fonts(void) {
  if (!s_bitmap_font_loaded) { return; }
  for (int i = 0; i < ROLE_COUNT; i++) { fonts_unload_custom_font(s_bitmap_font[i]); }
  s_bitmap_font_loaded = 0;
}
#endif

#ifdef HAS_FCTX
static void prv_unload_ffont(void) {
  if (s_ffont) { ffont_destroy(s_ffont); }
  s_ffont = NULL;
  s_ffont_loaded = 0;
}

// Whether a position is drawn with fctx rather than bitmap fonts
static bool prv_slot_uses_fctx(int slot) {
#ifdef HAS_BITMAP_TEXT
  return s_ffont && settings.SlotSize[slot] != 100;
#else
  return s_ffont != NULL;
#endif
}
#endif

// Loads the chosen font (only that one is kept in memory). Does nothing if it already is.
static void prv_load_fonts(void) {
  int font = settings.Font == FONT_JOHNSTON ? FONT_JOHNSTON : FONT_CONTHRAX;
#ifdef HAS_BITMAP_TEXT
  if (s_bitmap_font_loaded != font) {
    prv_unload_bitmap_fonts();
    for (int i = 0; i < ROLE_COUNT; i++) {
      s_bitmap_font[i] = fonts_load_custom_font(resource_get_handle(BITMAP_FONT_IDS[font - 1][i]));
    }
    s_bitmap_font_loaded = font;
  }
#endif
#ifdef HAS_FCTX
  bool wanted = true;
#ifdef HAS_BITMAP_TEXT
  wanted = false;   // (diorite, flint: only for positions that aren't at 100%)
  for (int i = 0; i < SLOT_COUNT; i++) { if (settings.SlotSize[i] != 100) { wanted = true; } }
#endif
  if (!wanted) {
    prv_unload_ffont();
  } else if (s_ffont_loaded != font) {
    prv_unload_ffont();
    s_ffont = ffont_create_from_resource(font == FONT_JOHNSTON ? RESOURCE_ID_FONT_JOHNSTON_FCTX : RESOURCE_ID_FONT_CONTHRAX_FCTX);
    s_ffont_loaded = s_ffont ? font : 0;
  }
#endif
}

// ---------------------------------------------------------------------------------------------
// What the positions say
// ---------------------------------------------------------------------------------------------

#define TEXT_MAX 20

// The hour or, with the hour on the hand, the minutes
static void prv_digits_text(char *out) {
  if (!settings.DigitalHour) {
    snprintf(out, TEXT_MAX, "%02d", s_now.tm_min);
  } else if (clock_is_24h_style()) {
    snprintf(out, TEXT_MAX, settings.RemoveZero24h ? "%d" : "%02d", s_now.tm_hour);
  } else {
    int hour = s_now.tm_hour % 12;
    snprintf(out, TEXT_MAX, settings.AddZero12h ? "%02d" : "%d", hour ? hour : 12);
  }
}

// The language for weekday and month names: the date language setting, or the watch's own
static const char *prv_date_language(void) {
  return strcmp(settings.DateLanguage, "auto") == 0 ? i18n_get_system_locale() : settings.DateLanguage;
}

static void prv_weekday_text(int weekday, char *out) {
  fetchwday(weekday, prv_date_language(), out);
}

// ISO week number: weeks start on Monday and week 1 is the one with the year's first Thursday
static bool prv_is_leap(int year) { return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0; }
static int prv_weeks_in_year(int year) {   // 53 if 1 January is a Thursday, or a Wednesday in a leap year
  int y = year - 1;
  int jan1 = (1 + 5 * (y % 4) + 4 * (y % 100) + 6 * (y % 400)) % 7;   // 0 = Sunday
  return (jan1 == 4 || (jan1 == 3 && prv_is_leap(year))) ? 53 : 52;
}
static int prv_iso_week(const struct tm *t) {
  int year = t->tm_year + 1900;
  int week = (t->tm_yday - (t->tm_wday + 6) % 7 + 10) / 7;
  if (week < 1) { return prv_weeks_in_year(year - 1); }
  return week > prv_weeks_in_year(year) ? 1 : week;
}

// "Week" as each date language shortens it before a week number (no full stop where it's optional)
static const char *prv_week_word(const char *lang) {
  static const char words[][8] = {   // language, then its word
    "esSEM", "frSEM", "ptSEM", "itSETT", "deKW", "svV", "daUGE", "noUKE", "nbUKE", "fiVK", "nlWK",
  };
  for (size_t i = 0; i < ARRAY_LENGTH(words); i++) {
    if (strncmp(lang, words[i], 2) == 0) { return words[i] + 2; }
  }
  return "WK";   // English, and any other language
}

// A date in one of the formats (DATE_...), names in the date language. (DATE_WEEKDAY_DAY is drawn as
// two pieces, so it isn't here.)
static void prv_date_text(int format, bool short_month, int weekday, int month, int day, int week, char *out) {
  char name[12];
  fetchmonth(month, prv_date_language(), name);
  if (short_month) {   // three letters (an accented one is two bytes)
    int end = 0;
    for (int letters = 0; name[end] && letters < 3; letters++) {
      do { end++; } while (((uint8_t)name[end] & 0xC0) == 0x80);
    }
    name[end] = '\0';
  }
  switch (format) {
    case DATE_MONTH_DAY: snprintf(out, TEXT_MAX, "%s %d", name, day); break;
    case DATE_DAY_MONTH: snprintf(out, TEXT_MAX, "%d %s", day, name); break;
    case DATE_DAY:       snprintf(out, TEXT_MAX, "%d", day); break;
    case DATE_DAY2:      snprintf(out, TEXT_MAX, "%02d", day); break;
    case DATE_WEEK:      snprintf(out, TEXT_MAX, "%s %d", prv_week_word(prv_date_language()), week); break;
    case DATE_MONTH:     snprintf(out, TEXT_MAX, "%s", name); break;
    default:             prv_weekday_text(weekday, out); break;
  }
}

// The weekday and day, closer together in Johnston: it's narrower, so the gap would look wide
static int prv_date_x(const SlotLayout *l, bool day) {
  int closer = settings.Font == FONT_JOHNSTON ? layout.text_size[ROLE_DATE] / PBL_IF_COLOR_ELSE(4, 8) : 0;
  return day ? l->day_x - closer : l->weekday_x + closer;
}

static void prv_logo_text(char *out) {
  snprintf(out, TEXT_MAX, "%s", settings.LogoText);
  if (settings.Font == FONT_JOHNSTON) {   // Johnston has capitals only
    for (char *c = out; *c; c++) { if (*c >= 'a' && *c <= 'z') { *c -= 'a' - 'A'; } }
  }
}

// ---------------------------------------------------------------------------------------------
// Where the positions' text goes
// ---------------------------------------------------------------------------------------------

#ifndef HAS_FCTX   // (fctx's fixed point: 16ths of a pixel)
typedef int32_t fixed_t;
#define FIX1 16
#define INT_TO_FIXED(a) ((a) * FIX1)
#define FIXED_TO_INT(a) ((a) / FIX1)
#endif

static fixed_t prv_em(int role) { return INT_TO_FIXED(layout.text_size[role]); }

// The middle of the capitals at 100%, for a y from the layout table. Placing every font by it
// keeps Johnston level with Conthrax.
#define CONTHRAX_EM 1152
#define CONTHRAX_CAP_MIDDLE_FROM_TOP 519     // of the em: ascent 922 - half the 806 cap height
#define CONTHRAX_CAP_MIDDLE_FROM_MIDDLE 58   // half the ascent - half the cap height
static fixed_t prv_cap_middle(int role, int y, bool from_middle) {
#ifdef HAS_BITMAP_TEXT
  return INT_TO_FIXED(y) + BITMAP_CAP_MIDDLE[0][role] * FIX1 / 2;
#else
  return INT_TO_FIXED(y) + prv_em(role) * (from_middle ? CONTHRAX_CAP_MIDDLE_FROM_MIDDLE : CONTHRAX_CAP_MIDDLE_FROM_TOP) / CONTHRAX_EM;
#endif
}

#ifdef HAS_FCTX
// Splits a logo that's too long for one line at a space. Returns the second line, or NULL.
static char *prv_wrap_logo(char *text) {
  if ((int)strlen(text) <= layout.logo_wrap) { return NULL; }
  for (int i = layout.logo_wrap; i > 0; i--) {
    if (text[i] == ' ') { text[i] = '\0'; return text + i + 1; }
  }
  return NULL;
}

#endif

static bool prv_shows_battery(int slot) { return strcmp(prv_slot_shows(slot), "lo") == 0 || strcmp(prv_slot_shows(slot), "ba") == 0; }
static bool prv_shows_logo(int slot) { return strcmp(prv_slot_shows(slot), "lo") == 0 || strcmp(prv_slot_shows(slot), "lg") == 0; }

#ifdef HAS_BITMAP_TEXT
// Bitmap fonts: the logo wraps to this. A single word gets more room, or it would be cut in two
static int prv_logo_width(int slot, const char *text) {
  bool one_word = !strchr(text, ' ');
  if (slot == SLOT_TOP || slot == SLOT_BOTTOM) { return one_word ? 100 : 68; }
  return one_word ? bounds.size.w / 2 : bounds.size.w / 2 - 8;
}
#endif

// How far a logo's second line goes below its first, or 0 if it fits on one
static fixed_t prv_logo_second_line(int slot) {
  char text[TEXT_MAX];
  prv_logo_text(text);
#ifdef HAS_FCTX
  if (prv_slot_uses_fctx(slot)) { return prv_wrap_logo(text) ? INT_TO_FIXED(layout.text_size[ROLE_LOGO] + 2) : 0; }
#endif
#ifdef HAS_BITMAP_TEXT
  GRect room = GRect(0, 0, prv_logo_width(slot, text), 40);
  int one = graphics_text_layout_get_content_size("M", s_bitmap_font[ROLE_LOGO], room, GTextOverflowModeWordWrap, GTextAlignmentCenter).h;
  int all = graphics_text_layout_get_content_size(text, s_bitmap_font[ROLE_LOGO], room, GTextOverflowModeWordWrap, GTextAlignmentCenter).h;
  return INT_TO_FIXED(all - one);
#else
  return 0;
#endif
}

// The top and bottom of a position's battery and / or logo, at 100%
static void prv_battery_logo_extent(int slot, const SlotLayout *l, fixed_t *top, fixed_t *bottom) {
  int cap_pct = settings.Font == FONT_JOHNSTON ? 78 : 70;   // the capitals' height, of the em
  bool value = prv_shows_battery(slot) && settings.EnableBattery, line = prv_shows_battery(slot) && settings.EnableBatteryLine;
  bool logo = prv_shows_logo(slot);
  *top = *bottom = INT_TO_FIXED(l->line_y + 1);
  if (value) {
    fixed_t middle = prv_cap_middle(ROLE_BATTERY, line ? l->battery_y : l->battery_alone_y, false), half = prv_em(ROLE_BATTERY) * cap_pct / 200;
    *top = middle - half;
    if (!line) { *bottom = middle + half; }
  }
  if (line) {
    *bottom += FIX1;
    if (!value) { *top -= FIX1; }
  }
  if (logo) {
    fixed_t middle = prv_cap_middle(ROLE_LOGO, l->logo_y, false), half = prv_em(ROLE_LOGO) * cap_pct / 200;
    if (!value && !line) { *top = middle - half; }
    *bottom = middle + half + prv_logo_second_line(slot);
  }
}

#ifdef HAS_FCTX
static fixed_t prv_text_width(int role, const char *text) {
  FContext measure;   // (only its scale is used)
  fctx_set_scale(&measure, FPoint(s_ffont->units_per_em, s_ffont->units_per_em), FPoint(prv_em(role), prv_em(role)));
  return fctx_string_width(&measure, text, s_ffont);
}
#endif

// layout.slot, with a battery or logo that's on its own moved to the middle of its position, and
// dates to where they fit
static SlotLayout s_slot[SLOT_COUNT];
static uint8_t s_date_role[SLOT_COUNT];   // the size each position's date is drawn at,
static bool s_short_month[SLOT_COUNT];    // and whether its month is cut to three letters

static fixed_t prv_width(int slot, int role, const char *text) {
#ifdef HAS_FCTX
  if (prv_slot_uses_fctx(slot)) { return prv_text_width(role, text); }
#endif
#ifdef HAS_BITMAP_TEXT
  return INT_TO_FIXED(graphics_text_layout_get_content_size(text, s_bitmap_font[role], GRect(0, 0, 144, 40),
                                                            GTextOverflowModeWordWrap, GTextAlignmentLeft).w);
#else
  return 0;
#endif
}

// The widest a position's date gets, so that nothing moves or changes size with the date
static fixed_t prv_widest_date(int slot, int role) {
  char text[TEXT_MAX];
  fixed_t widest = 0;
  for (int i = 0; i < 12; i++) {
    prv_date_text(settings.DateFormat[slot], s_short_month[slot], i % 7, i, 30, 30, text);
    fixed_t width = prv_width(slot, role, text);
    if (width > widest) { widest = width; }
  }
  return widest;
}

// Left and right have less room, between the hand's centre and the ticks. A date that's too long
// there (Finnish months) has its month shortened, then is drawn at the logo's size, and moves over
// if it has to.
static void prv_place_date(int slot, SlotLayout *l) {
  s_date_role[slot] = ROLE_DATE;
  s_short_month[slot] = false;
  if (settings.DateFormat[slot] == DATE_WEEKDAY_DAY || slot == SLOT_TOP || slot == SLOT_BOTTOM) { return; }
  int half = bounds.size.w / 2;
  int inner = settings.CentreSize + 3;   // from the middle of the screen
  int outer = PBL_IF_ROUND_ELSE(half - TICK_LENGTH, settings.ForegroundShape ? half - 3 : layout.major_w) - 1;
  int width = FIXED_TO_INT(prv_widest_date(slot, ROLE_DATE)) + 1;
  if (width > outer - inner) {
    s_short_month[slot] = true;
    width = FIXED_TO_INT(prv_widest_date(slot, ROLE_DATE)) + 1;
  }
  if (width > outer - inner) {
    s_date_role[slot] = ROLE_LOGO;
    width = FIXED_TO_INT(prv_widest_date(slot, ROLE_LOGO)) + 1;
  }
  int from_middle = slot == SLOT_RIGHT ? l->x - half : half - l->x;
  if (from_middle - width / 2 < inner) { from_middle = inner + width / 2; }
  if (from_middle + width / 2 > outer) { from_middle = outer - width / 2; }
  l->x = slot == SLOT_RIGHT ? half + from_middle : half - from_middle;
}

static void prv_place_slot(int slot) {
  SlotLayout *l = &s_slot[slot];
  *l = layout.slot[slot];
  if (strcmp(prv_slot_shows(slot), "dt") == 0) {
    prv_place_date(slot, l);
    return;
  }
  if (prv_shows_battery(slot) == prv_shows_logo(slot)) { return; }   // both, or neither
  fixed_t top, bottom;
  prv_battery_logo_extent(slot, l, &top, &bottom);
  fixed_t move = prv_cap_middle(ROLE_BATTERY, l->ampm_y, true) - (top + bottom) / 2;
  int px = FIXED_TO_INT(move + (move < 0 ? -FIX1 / 2 : FIX1 / 2));
  l->battery_y += px;
  l->battery_alone_y += px;
  l->line_y += px;
  l->logo_y += px;
  // Level with the hand's centre, a logo only just fits on the 144px wide watches: clear of the centre
  if (bounds.size.w == 144 && prv_shows_logo(slot)) { l->x += slot == SLOT_RIGHT ? 2 : slot == SLOT_LEFT ? -2 : 0; }
}

// ---------------------------------------------------------------------------------------------
// Sizes: each position grows and shrinks about its own middle (fctx watches)
// ---------------------------------------------------------------------------------------------

#ifdef HAS_FCTX
// Everything here is in fctx's fixed point (16ths of a pixel)
typedef struct { int16_t pct, dx, dy; } SlotFit;   // the size it's drawn at, and px it moves to fit
static SlotFit s_fit[SLOT_COUNT];

static fixed_t prv_cap_height(int role) {
  return s_ffont->cap_height * prv_em(role) / s_ffont->units_per_em;
}

static fixed_t prv_max(fixed_t a, fixed_t b) { return a > b ? a : b; }

typedef struct { fixed_t cx, cy, left, top, right, bottom; } SlotBox;   // the middle, and distances from it
static SlotBox s_box[SLOT_COUNT];

// The room a position takes at 100%, for the widest thing it can say (so its size doesn't change
// with the time). False if it's empty.
static bool prv_slot_box(int slot, SlotBox *box) {
  const SlotLayout *l = &s_slot[slot];
  const char *shows = prv_slot_shows(slot);
  box->cx = INT_TO_FIXED(l->x);
  if (strcmp(shows, "hr") == 0 || strcmp(shows, "ap") == 0) {
    bool digits = shows[0] == 'h';
    int role = digits ? ROLE_DIGITS : ROLE_BATTERY;
    box->cy = prv_cap_middle(role, digits ? l->digits_y : l->ampm_y, true);
    box->left = box->right = prv_text_width(role, digits ? "00" : "AM") / 2;
    box->top = box->bottom = prv_cap_height(role) / 2;
    return true;
  }
  if (strcmp(shows, "dt") == 0 && settings.DateFormat[slot] != DATE_WEEKDAY_DAY) {
    box->cy = prv_cap_middle(s_date_role[slot], l->date_y, false);
    box->left = box->right = prv_widest_date(slot, s_date_role[slot]) / 2;
    box->top = box->bottom = prv_cap_height(s_date_role[slot]) / 2;
    return true;
  }
  if (strcmp(shows, "dt") == 0) {
    char text[TEXT_MAX];
    fixed_t weekday = 0, day = prv_text_width(ROLE_DATE, "30");
    for (int i = 0; i < 7; i++) {
      prv_weekday_text(i, text);
      weekday = prv_max(weekday, prv_text_width(ROLE_DATE, text));
    }
    fixed_t from = INT_TO_FIXED(prv_date_x(l, false)) - weekday / 2, to = INT_TO_FIXED(prv_date_x(l, true)) + day / 2;
    box->cx = (from + to) / 2;
    box->cy = prv_cap_middle(ROLE_DATE, l->date_y, false);
    box->left = box->right = (to - from) / 2;
    box->top = box->bottom = prv_cap_height(ROLE_DATE) / 2;
    return true;
  }
  bool battery = prv_shows_battery(slot), logo = prv_shows_logo(slot);
  if (battery || logo) {
    char text[TEXT_MAX];
    fixed_t width = battery && settings.EnableBatteryLine ? INT_TO_FIXED(layout.battery_line) : 0;
    if (battery && settings.EnableBattery) { width = prv_max(width, prv_text_width(ROLE_BATTERY, "100")); }
    if (logo) {
      prv_logo_text(text);
      char *line2 = prv_wrap_logo(text);
      width = prv_max(width, prv_text_width(ROLE_LOGO, text));
      if (line2) { width = prv_max(width, prv_text_width(ROLE_LOGO, line2)); }
    }
    // together, about the battery line; on their own, about the middle
    box->cy = battery && logo ? INT_TO_FIXED(l->line_y + 1) : prv_cap_middle(ROLE_BATTERY, l->ampm_y, true);
    fixed_t top, bottom;
    prv_battery_logo_extent(slot, l, &top, &bottom);
    box->top = box->cy - top;
    box->bottom = bottom - box->cy;
    box->left = box->right = width / 2;
    return true;
  }
  return false;
}

static bool prv_hits_icon(int icon_x, int icon_y, fixed_t l, fixed_t t, fixed_t r, fixed_t b) {
  // (the icons are 16px, from the top of their box; 1px clear above and below)
  return r > INT_TO_FIXED(icon_x - 8) && l < INT_TO_FIXED(icon_x + 8) &&
         b > INT_TO_FIXED(icon_y - 1) && t < INT_TO_FIXED(icon_y + 17);
}

static bool prv_slot_empty(int slot) { return strcmp(prv_slot_shows(slot), "em") == 0; }

// Whether a box is clear of the ticks, the hand's centre, the icons and the other positions' room
static bool prv_box_fits(int slot, fixed_t l, fixed_t t, fixed_t r, fixed_t b) {
  int w = bounds.size.w, h = bounds.size.h;
  fixed_t cx = INT_TO_FIXED(w) / 2, cy = INT_TO_FIXED(h) / 2;
  if (l < INT_TO_FIXED(2) || t < INT_TO_FIXED(2) || r > INT_TO_FIXED(w - 2) || b > INT_TO_FIXED(h - 2)) { return false; }
  // inside the ticks
  bool round_dial = PBL_IF_ROUND_ELSE(true, settings.ForegroundShape);
  if (round_dial) {
    int radius = h / 2 - (settings.showMajorTick ? TICK_LENGTH : settings.showMinorTick ? TICK_LENGTH / 2 : 0) - 1;
    int x = FIXED_TO_INT(prv_max(cx - l, r - cx)), y = FIXED_TO_INT(prv_max(cy - t, b - cy));
    if (x * x + y * y > radius * radius) { return false; }
  } else if (settings.showMajorTick || settings.showMinorTick) {
    int half_w = settings.showMajorTick ? layout.major_w : layout.minor_w;
    int half_h = settings.showMajorTick ? layout.major_h : layout.minor_h;
    if (prv_max(cx - l, r - cx) > INT_TO_FIXED(half_w - 1) || prv_max(cy - t, b - cy) > INT_TO_FIXED(half_h - 1)) { return false; }
  }
  // outside the hand's centre
  fixed_t hub = INT_TO_FIXED(settings.CentreSize + 2);
  if ((slot == SLOT_TOP && b > cy - hub) || (slot == SLOT_BOTTOM && t < cy + hub) ||
      (slot == SLOT_LEFT && r > cx - hub) || (slot == SLOT_RIGHT && l < cx + hub)) { return false; }
  // Left and right have the middle fifth of the screen, top and bottom the rest, so each can be
  // sized without looking at the others (an empty one's room is free to use)
  fixed_t side = INT_TO_FIXED(h) / 10;
  if (slot == SLOT_TOP || slot == SLOT_BOTTOM) {
    bool sides_empty = prv_slot_empty(SLOT_LEFT) && prv_slot_empty(SLOT_RIGHT);
    if (!sides_empty && (slot == SLOT_TOP ? b > cy - side : t < cy + side)) { return false; }
  } else if ((!prv_slot_empty(SLOT_TOP) && t < cy - side) || (!prv_slot_empty(SLOT_BOTTOM) && b > cy + side)) {
    return false;
  }
  // clear of the icons (whether or not they're showing right now, so nothing moves when they do)
  if (settings.ShowBTQTIcons && (prv_hits_icon(layout.bt_x, layout.bt_y, l, t, r, b) ||
                                 prv_hits_icon(layout.qt_x, layout.qt_y, l, t, r, b))) { return false; }
  return true;
}

// The size each position is drawn at: what was asked for, or, past 100%, the biggest that fits
// (moving it a little towards or away from the middle if that helps). At 100% nothing moves.
#define FIT_STEP 5
#define FIT_MOVE_MAX 16
static void prv_fit_slot(int slot) {
  SlotFit *fit = &s_fit[slot];
  int wanted = settings.SlotSize[slot];
  *fit = (SlotFit) { .pct = wanted < 100 ? wanted : 100 };
  if (!s_ffont || !prv_slot_box(slot, &s_box[slot]) || wanted <= 100) { return; }
  SlotBox box = s_box[slot];
  bool sideways = slot == SLOT_LEFT || slot == SLOT_RIGHT;
  for (int pct = wanted; pct > 100; pct -= FIT_STEP) {
    for (int i = 0; i <= 2 * FIT_MOVE_MAX; i++) {
      int move = (i + 1) / 2 * (i % 2 ? 1 : -1);   // 0, 1, -1, 2, -2...
      int dx = sideways ? move : 0, dy = sideways ? 0 : move;
      fixed_t x = box.cx + INT_TO_FIXED(dx), y = box.cy + INT_TO_FIXED(dy);
      if (prv_box_fits(slot, x - box.left * pct / 100, y - box.top * pct / 100,
                       x + box.right * pct / 100, y + box.bottom * pct / 100)) {
        *fit = (SlotFit) { .pct = pct, .dx = dx, .dy = dy };
        return;
      }
    }
  }
}
#endif

// After anything that changes what the positions show or how big they are
static void prv_update_layout(void) {
  prv_load_fonts();
  for (int i = 0; i < SLOT_COUNT; i++) { prv_place_slot(i); }
#ifdef HAS_FCTX
  for (int i = 0; i < SLOT_COUNT; i++) { prv_fit_slot(i); }
#endif
}

// ---------------------------------------------------------------------------------------------
// Drawing the positions
// ---------------------------------------------------------------------------------------------

typedef struct {
  GContext *ctx;
  int slot;
#ifdef HAS_FCTX
  bool use_fctx;
  FContext fctx;
#endif
} TextDraw;

// One piece of text of the position being drawn, centred on x. y is the layout table's.
static void prv_draw_text(TextDraw *d, int role, const char *text, int x, int y, bool from_middle, GColor colour) {
#ifdef HAS_FCTX
  if (d->use_fctx) {
    const SlotFit *fit = &s_fit[d->slot];
    const SlotBox *box = &s_box[d->slot];
    fixed_t em = prv_em(role) * fit->pct / 100;
    fixed_t dx = INT_TO_FIXED(x) - box->cx, dy = prv_cap_middle(role, y, from_middle) - box->cy;
    fctx_set_fill_color(&d->fctx, colour);
    fctx_set_scale(&d->fctx, FPoint(s_ffont->units_per_em, -s_ffont->units_per_em), FPoint(em, em));
    FPoint middle = FPoint(box->cx + INT_TO_FIXED(fit->dx) + dx * fit->pct / 100,
                                     box->cy + INT_TO_FIXED(fit->dy) + dy * fit->pct / 100);
    fctx_text_fill(&d->fctx, s_ffont, text, GTextAlignmentCenter, FTextAnchorCapMiddle, 0, middle);
    return;
  }
#endif
#ifdef HAS_BITMAP_TEXT
  int font = s_bitmap_font_loaded - 1;
  bool logo = prv_shows_logo(d->slot) && role == ROLE_LOGO;
  int width = logo ? prv_logo_width(d->slot, text) : 120;   // (only the logo wraps)
  GRect box = GRect(x - width / 2, y + (BITMAP_CAP_MIDDLE[0][role] - BITMAP_CAP_MIDDLE[font][role]) / 2, width, 40);
  graphics_context_set_text_color(d->ctx, colour);
  graphics_draw_text(d->ctx, text, s_bitmap_font[role], box, GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
#endif
}

static void prv_draw_battery_line(TextDraw *d, int percent) {
  int x = s_slot[d->slot].x, y = s_slot[d->slot].line_y;
  int width = percent * layout.battery_line / 100;
#ifdef HAS_FCTX
  if (d->use_fctx) {   // (it gets longer, not thicker)
    fixed_t cy = s_box[d->slot].cy, middle = cy + (INT_TO_FIXED(y + 1) - cy) * s_fit[d->slot].pct / 100;
    x += s_fit[d->slot].dx;
    y = FIXED_TO_INT(middle + FIX1 / 2) - 1 + s_fit[d->slot].dy;
    width = width * s_fit[d->slot].pct / 100;
  }
#endif
  graphics_context_set_fill_color(d->ctx, COLOUR(BatteryLineColor, BWMinHandBatLineColor));
  graphics_fill_rect(d->ctx, GRect(x - width / 2, y, width, 2), 1, GCornersBottom);
}

static void prv_draw_slot(TextDraw *d, int percent) {
  const SlotLayout *l = &s_slot[d->slot];
  const char *shows = prv_slot_shows(d->slot);
  char text[TEXT_MAX];

  if (strcmp(shows, "hr") == 0) {
    prv_digits_text(text);
    prv_draw_text(d, ROLE_DIGITS, text, l->x, l->digits_y, true, COLOUR(HourDigitsColor, BWHourDigitsColor));

  } else if (strcmp(shows, "ap") == 0 && !clock_is_24h_style()) {
    strftime(text, sizeof(text), "%p", &s_now);
    prv_draw_text(d, ROLE_BATTERY, text, l->x, l->ampm_y, true, COLOUR(HourDigitsColor, BWHourDigitsColor));

  } else if (strcmp(shows, "dt") == 0 && settings.DateFormat[d->slot] != DATE_WEEKDAY_DAY) {
    prv_date_text(settings.DateFormat[d->slot], s_short_month[d->slot], s_now.tm_wday, s_now.tm_mon, s_now.tm_mday, prv_iso_week(&s_now), text);
    prv_draw_text(d, s_date_role[d->slot], text, l->x, l->date_y, false, COLOUR(DateColor, BWDateColor));

  } else if (strcmp(shows, "dt") == 0) {
    prv_weekday_text(s_now.tm_wday, text);
    prv_draw_text(d, ROLE_DATE, text, prv_date_x(l, false), l->date_y, false, COLOUR(DateColor, BWDateColor));
    snprintf(text, sizeof(text), "%d", s_now.tm_mday);
    prv_draw_text(d, ROLE_DATE, text, prv_date_x(l, true), l->date_y, false, COLOUR(DateColor, BWDateColor));

  } else {
    if (prv_shows_battery(d->slot) && settings.EnableBattery) {
      snprintf(text, sizeof(text), "%d", percent);
      prv_draw_text(d, ROLE_BATTERY, text, l->x, settings.EnableBatteryLine ? l->battery_y : l->battery_alone_y, false,
                    COLOUR(DateColor, BWDateColor));
    }
    if (prv_shows_logo(d->slot)) {
      prv_logo_text(text);
#ifdef HAS_FCTX
      char *line2 = d->use_fctx ? prv_wrap_logo(text) : NULL;   // (graphics_draw_text wraps by itself)
      if (line2) {
        prv_draw_text(d, ROLE_LOGO, line2, l->x, l->logo_y + layout.text_size[ROLE_LOGO] + 2, false, COLOUR(DateColor, BWDateColor));
      }
#endif
      prv_draw_text(d, ROLE_LOGO, text, l->x, l->logo_y, false, COLOUR(DateColor, BWDateColor));
    }
    if (prv_shows_battery(d->slot) && settings.EnableBatteryLine) { prv_draw_battery_line(d, percent); }
  }
}

static void prv_text_update_proc(Layer *layer, GContext *ctx) {
  static TextDraw d;   // (off the stack: it's only ever drawn once at a time)
  d.ctx = ctx;
  int percent = battery_state_service_peek().charge_percent;
  graphics_context_set_antialiased(ctx, true);
#ifdef HAS_FCTX
  bool any_fctx = false;
  for (int i = 0; i < SLOT_COUNT; i++) { any_fctx = any_fctx || prv_slot_uses_fctx(i); }
  if (any_fctx) {
    if (!fctx_text_begin(&d.fctx, ctx)) { return; }   // no memory at all: skip this minute's text
    fctx_set_pivot(&d.fctx, FPointZero);
  }
#endif
  for (d.slot = 0; d.slot < SLOT_COUNT; d.slot++) {
#ifdef HAS_FCTX
    d.use_fctx = prv_slot_uses_fctx(d.slot);
#endif
    prv_draw_slot(&d, percent);
  }
#ifdef HAS_FCTX
  if (any_fctx) { fctx_deinit_context(&d.fctx); }
#endif
}

// ---------------------------------------------------------------------------------------------
// Background, icons and hand
// ---------------------------------------------------------------------------------------------

static GPoint prv_centre(void) { return GPoint(bounds.size.w / 2, bounds.size.h / 2); }

// (angles here are in Pebble's units: TRIG_MAX_ANGLE is a full turn, from 3 o'clock)
static void prv_draw_tick(GContext *ctx, int angle, bool major, GColor colour) {
  GPoint centre = prv_centre();
  GPoint from, to;
  if (PBL_IF_ROUND_ELSE(true, settings.ForegroundShape)) {
    int length = major ? TICK_LENGTH : TICK_LENGTH / 2;
    from = polar_to_point_offset(centre, angle, bounds.size.h / 2 - length);
    to = polar_to_point_offset(centre, angle, bounds.size.h / 2);
  } else {
    from = angle_to_rounded_rect_edge(centre, angle, major ? layout.major_w : layout.minor_w,
                                      major ? layout.major_h : layout.minor_h, layout.dial_corner);
    to = point_from_edge(centre, angle, GRect(0, 0, bounds.size.w, bounds.size.h), -RECT_TICK_OVERRUN);
  }
  graphics_context_set_stroke_color(ctx, colour);
  graphics_context_set_stroke_width(ctx, major ? 3 : 1);
  graphics_draw_line(ctx, from, to);
}

static void prv_bg_update_proc(Layer *layer, GContext *ctx) {
  GRect screen = GRect(0, 0, bounds.size.w, bounds.size.h);
#ifdef PBL_COLOR
  if (!settings.BackgroundStyle || !background_draw(ctx, settings.BackgroundStyle, settings.PicColor, screen))
#endif
  {
    graphics_context_set_fill_color(ctx, COLOUR(BackgroundColor1, BWBackgroundColor1));
    graphics_fill_rect(ctx, screen, 0, GCornerNone);
  }
  graphics_context_set_antialiased(ctx, true);
  if (settings.showMinorTick) {
    int count = settings.MinorTickCount;
    for (int i = 0; i < count; i++) {
      prv_draw_tick(ctx, i * TRIG_MAX_ANGLE / count, false, COLOUR(MinorTickColor, BWMajorTickColor));
    }
  }
  if (settings.showMajorTick) {   // 12, 3, 6 and 9 in the major colour, the other hours in the minor
    for (int i = 0; i < 12; i++) {
      prv_draw_tick(ctx, DEG_TO_TRIGANGLE(i * 30 - 90), true, i % 3 ? COLOUR(MinorTickColor, BWMajorTickColor) : COLOUR(MajorTickColor, BWMajorTickColor));
    }
  }
}

static void prv_draw_icon(GContext *ctx, const char *icon, int x, int y) {
  graphics_draw_text(ctx, icon, s_icon_font, GRect(x - 16, y, 32, 20), GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

// Reads both states as it draws. (It's drawn every minute at least, which is how it notices
// Quiet Time starting or ending: nothing tells the face.)
static void prv_icons_update_proc(Layer *layer, GContext *ctx) {
  if (!settings.ShowBTQTIcons) { return; }
  bool lost = !connection_service_peek_pebble_app_connection(), quiet = quiet_time_is_active();
  bool alone = layout.icon_alone_x && lost != quiet;
  graphics_context_set_text_color(ctx, COLOUR(BTQTColor, BWBTQTColor));
  if (lost) { prv_draw_icon(ctx, "z", alone ? layout.icon_alone_x : layout.bt_x, layout.bt_y); }
  if (quiet) { prv_draw_icon(ctx, "\U0000E061", alone ? layout.icon_alone_x : layout.qt_x, layout.qt_y); }
}

static void prv_hand_update_proc(Layer *layer, GContext *ctx) {
  int minutes = s_now.tm_min;
  int angle = DEG_TO_TRIGANGLE(settings.DigitalHour ? minutes * 6 - 90 : (s_now.tm_hour % 12) * 30 + minutes / 2 - 90);
  GPoint centre = prv_centre();
  GPoint back = polar_to_point_offset(centre, angle + TRIG_MAX_ANGLE / 2, settings.BackLen);
  GPoint shadow = GPoint(HAND_SHADOW, HAND_SHADOW);
  GPoint tip, shadow_tip;
  if (PBL_IF_ROUND_ELSE(true, settings.ForegroundShape)) {
    tip = polar_to_point_offset(centre, angle, bounds.size.w / 2 - layout.hand_inset);
    shadow_tip = add_points(tip, shadow);
  } else {
    tip = angle_to_rounded_rect_edge(centre, angle, bounds.size.w / 2 - 10, bounds.size.h / 2 - 10, layout.dial_corner);
    shadow_tip = add_points(tip, shadow);
  }
  GPoint shadow_back = add_points(back, shadow), shadow_centre = add_points(centre, shadow);
  GColor background = COLOUR(BackgroundColor1, BWBackgroundColor1);
  // (with the shadow off, it's drawn in the background colour: a thin gap round the hand. Not on a
  // pattern, where it would show.)
  bool draw_shadow = COLOUR(ShadowOn, BWShadowOn) || PBL_IF_COLOR_ELSE(!settings.BackgroundStyle, true);
  GColor shadow_colour = COLOUR(ShadowOn, BWShadowOn) ? COLOUR(MinuteHandShadowColor, BWMinuteHandShadowColor) : background;
  GColor colour = COLOUR(MinutesHandColor, BWMinHandBatLineColor);

  graphics_context_set_antialiased(ctx, true);
  if (draw_shadow) {
    graphics_context_set_fill_color(ctx, shadow_colour);
#ifdef PBL_COLOR
    graphics_context_set_stroke_color(ctx, shadow_colour);
    graphics_context_set_stroke_width(ctx, settings.HandThickness);
    graphics_draw_line(ctx, shadow_back, shadow_tip);
#else   // lines can't be grey on black & white watches, but filled shapes can
    int dx = shadow_tip.x - shadow_back.x, dy = shadow_tip.y - shadow_back.y;
    int length_squared = dx * dx + dy * dy, length = 1;
    while (length * length < length_squared) { length++; }
    int px = dy * settings.HandThickness / length, py = dx * settings.HandThickness / length;
    GPoint points[4] = {
      GPoint(shadow_back.x - px, shadow_back.y + py), GPoint(shadow_back.x + px, shadow_back.y - py),
      GPoint(shadow_tip.x + px, shadow_tip.y - py), GPoint(shadow_tip.x - px, shadow_tip.y + py),
    };
    GPathInfo info = { .num_points = 4, .points = points };
    GPath *path = gpath_create(&info);
    if (path) {
      gpath_draw_filled(ctx, path);
      gpath_destroy(path);
    }
#endif
    graphics_fill_circle(ctx, shadow_back, settings.BackSize);
    graphics_fill_circle(ctx, shadow_centre, settings.CentreSize);
  }

  graphics_context_set_stroke_color(ctx, colour);
  graphics_context_set_stroke_width(ctx, settings.HandThickness);
  graphics_draw_line(ctx, back, tip);
  graphics_context_set_fill_color(ctx, colour);
  graphics_fill_circle(ctx, back, settings.BackSize);
  graphics_fill_circle(ctx, centre, settings.CentreSize);
  graphics_context_set_fill_color(ctx, background);
  graphics_fill_circle(ctx, centre, settings.InnerCentreSize);
}

// ---------------------------------------------------------------------------------------------
// Bluetooth
// ---------------------------------------------------------------------------------------------

static bool prv_vibe_allowed(void) {
  if (strcmp(settings.VibeMode, "2") == 0) { return false; }
  if (strcmp(settings.VibeMode, "1") == 0) { return true; }
  return !quiet_time_is_active();
}

// Notes when the phone goes away. True when it comes back after being gone long enough to count
// (not after a blip). Kept in storage, so it works across the face closing and opening.
static bool prv_phone_back_after_outage(bool connected) {
  time_t lost = persist_exists(PHONE_LOST_KEY) ? (time_t)persist_read_int(PHONE_LOST_KEY) : 0;
  if (!connected) {
    if (!lost) { persist_write_int(PHONE_LOST_KEY, (int32_t)time(NULL)); }   // (the first drop only)
    return false;
  }
  if (!lost) { return false; }
  persist_delete(PHONE_LOST_KEY);
  return time(NULL) - lost >= PHONE_LOST_MIN_SECONDS;
}

static void prv_connection_handler(bool connected) {
  layer_mark_dirty(s_icons_layer);
  bool outage_over = prv_phone_back_after_outage(connected);
  if (!prv_vibe_allowed()) { return; }
  if (!connected) {
#if defined(PBL_PLATFORM_DIORITE) || defined(PBL_PLATFORM_FLINT)
    vibes_short_pulse();
#else
    vibes_double_pulse();
#endif
  } else if (outage_over && settings.ReconnectBuzz) {
    vibes_short_pulse();
  }
}

// ---------------------------------------------------------------------------------------------
// Settings from the phone
// ---------------------------------------------------------------------------------------------

static void prv_get_bool(DictionaryIterator *iter, uint32_t key, bool *out) {
  Tuple *t = dict_find(iter, key);
  if (t) { *out = messages_tuple_int(t) != 0; }
}

static int prv_int(DictionaryIterator *iter, uint32_t key, int current, int min, int max) {
  Tuple *t = dict_find(iter, key);
  int value = t ? messages_tuple_int(t) : current;
  return value < min ? min : value > max ? max : value;
}

static void prv_get_colour(DictionaryIterator *iter, uint32_t key, GColor *out) {
  Tuple *t = dict_find(iter, key);
  if (t) { *out = GColorFromHEX(messages_tuple_int(t)); }
}

static void prv_get_code(DictionaryIterator *iter, uint32_t key, char out[4]) {   // a dropdown's value
  Tuple *t = dict_find(iter, key);
  if (t && t->type == TUPLE_CSTRING && t->length > 1) { messages_tuple_text(t, out, 4); }
}

static void prv_inbox_received_handler(DictionaryIterator *iter, void *context) {
  // The phone's copy of the settings, sent once per watch after an update: only for a watch that
  // couldn't read its own
  if (dict_find(iter, MESSAGE_KEY_OnlyIfNew) && s_have_settings) { return; }

  prv_get_code(iter, MESSAGE_KEY_PosTop, settings.PosTop);
  prv_get_code(iter, MESSAGE_KEY_PosRight, settings.PosRight);
  prv_get_code(iter, MESSAGE_KEY_PosBottom, settings.PosBottom);
  prv_get_code(iter, MESSAGE_KEY_PosLeft, settings.PosLeft);
#ifndef PBL_PLATFORM_APLITE
  const uint32_t size_keys[SLOT_COUNT] = { MESSAGE_KEY_SizeTop, MESSAGE_KEY_SizeRight, MESSAGE_KEY_SizeBottom, MESSAGE_KEY_SizeLeft };
  for (int i = 0; i < SLOT_COUNT; i++) {
    settings.SlotSize[i] = prv_int(iter, size_keys[i], settings.SlotSize[i], 50, 200);
  }
#endif
  settings.Font = prv_int(iter, MESSAGE_KEY_Font, settings.Font, FONT_CONTHRAX, FONT_JOHNSTON);

  const uint32_t date_keys[SLOT_COUNT] = { MESSAGE_KEY_DateTop, MESSAGE_KEY_DateRight, MESSAGE_KEY_DateBottom, MESSAGE_KEY_DateLeft };
  for (int i = 0; i < SLOT_COUNT; i++) {
    settings.DateFormat[i] = prv_int(iter, date_keys[i], settings.DateFormat[i], 0, DATE_LAST);
  }
  Tuple *language_t = dict_find(iter, MESSAGE_KEY_DateLanguage);
  if (language_t) { messages_tuple_text(language_t, settings.DateLanguage, sizeof(settings.DateLanguage)); }

  prv_get_bool(iter, MESSAGE_KEY_ForegroundShape, &settings.ForegroundShape);
  prv_get_bool(iter, MESSAGE_KEY_DigitalHour, &settings.DigitalHour);
  prv_get_bool(iter, MESSAGE_KEY_AddZero12h, &settings.AddZero12h);
  prv_get_bool(iter, MESSAGE_KEY_RemoveZero24h, &settings.RemoveZero24h);
  prv_get_bool(iter, MESSAGE_KEY_EnableBattery, &settings.EnableBattery);
  prv_get_bool(iter, MESSAGE_KEY_EnableBatteryLine, &settings.EnableBatteryLine);
  prv_get_bool(iter, MESSAGE_KEY_showMajorTick, &settings.showMajorTick);
  prv_get_bool(iter, MESSAGE_KEY_showMinorTick, &settings.showMinorTick);
  int ticks = prv_int(iter, MESSAGE_KEY_MinorTickCount, settings.MinorTickCount, 0, 60);
  settings.MinorTickCount = ticks == 24 || ticks == 48 ? ticks : 60;
  Tuple *logo_t = dict_find(iter, MESSAGE_KEY_LogoText);
  if (logo_t) { messages_tuple_text(logo_t, settings.LogoText, sizeof(settings.LogoText)); }
  if (!settings.LogoText[0]) { strcpy(settings.LogoText, "monologue"); }   // left blank

  settings.HandThickness = prv_int(iter, MESSAGE_KEY_HandThickness, settings.HandThickness, 1, 5);
  settings.CentreSize = prv_int(iter, MESSAGE_KEY_CentreSize, settings.CentreSize, 0, 20);
  settings.InnerCentreSize = prv_int(iter, MESSAGE_KEY_InnerCentreSize, settings.InnerCentreSize, 0, 20);
  settings.BackSize = prv_int(iter, MESSAGE_KEY_BackSize, settings.BackSize, 0, 20);
  settings.BackLen = prv_int(iter, MESSAGE_KEY_BackLen, settings.BackLen, 0, 60);

  prv_get_code(iter, MESSAGE_KEY_VibeMode, settings.VibeMode);
  prv_get_bool(iter, MESSAGE_KEY_ReconnectBuzz, &settings.ReconnectBuzz);
  prv_get_bool(iter, MESSAGE_KEY_ShowBTQTIcons, &settings.ShowBTQTIcons);

  // The colours: the phone sends the chosen theme's, or the custom ones
#ifdef PBL_COLOR
  prv_get_bool(iter, MESSAGE_KEY_ShadowOn, &settings.ShadowOn);
  prv_get_colour(iter, MESSAGE_KEY_BackgroundColor1, &settings.BackgroundColor1);
  prv_get_colour(iter, MESSAGE_KEY_MinuteHandShadowColor, &settings.MinuteHandShadowColor);
  prv_get_colour(iter, MESSAGE_KEY_MajorTickColor, &settings.MajorTickColor);
  prv_get_colour(iter, MESSAGE_KEY_MinorTickColor, &settings.MinorTickColor);
  prv_get_colour(iter, MESSAGE_KEY_HourDigitsColor, &settings.HourDigitsColor);
  prv_get_colour(iter, MESSAGE_KEY_MinutesHandColor, &settings.MinutesHandColor);
  prv_get_colour(iter, MESSAGE_KEY_DateColor, &settings.DateColor);
  prv_get_colour(iter, MESSAGE_KEY_BatteryLineColor, &settings.BatteryLineColor);
  prv_get_colour(iter, MESSAGE_KEY_BTQTColor, &settings.BTQTColor);
  settings.BackgroundStyle = prv_int(iter, MESSAGE_KEY_BackgroundStyle, settings.BackgroundStyle, 0, 9);
  const uint32_t pic_keys[BACKGROUND_COLOURS] = { MESSAGE_KEY_PicColor1, MESSAGE_KEY_PicColor2, MESSAGE_KEY_PicColor3,
    MESSAGE_KEY_PicColor4 };
  for (int i = 0; i < BACKGROUND_COLOURS; i++) { prv_get_colour(iter, pic_keys[i], &settings.PicColor[i]); }
#else
  prv_get_bool(iter, MESSAGE_KEY_BWShadowOn, &settings.BWShadowOn);
  prv_get_colour(iter, MESSAGE_KEY_BWBackgroundColor1, &settings.BWBackgroundColor1);
  prv_get_colour(iter, MESSAGE_KEY_BWMinuteHandShadowColor, &settings.BWMinuteHandShadowColor);
  prv_get_colour(iter, MESSAGE_KEY_BWMajorTickColor, &settings.BWMajorTickColor);
  prv_get_colour(iter, MESSAGE_KEY_BWMinHandBatLineColor, &settings.BWMinHandBatLineColor);
  prv_get_colour(iter, MESSAGE_KEY_BWHourDigitsColor, &settings.BWHourDigitsColor);
  prv_get_colour(iter, MESSAGE_KEY_BWDateColor, &settings.BWDateColor);
  prv_get_colour(iter, MESSAGE_KEY_BWBTQTColor, &settings.BWBTQTColor);
#endif

  prv_save_settings();
  prv_update_layout();
  layer_mark_dirty(s_bg_layer);   // (Pebble redraws the whole window)
}

// ---------------------------------------------------------------------------------------------
// The app
// ---------------------------------------------------------------------------------------------

static void prv_read_time(void) {
  time_t now = time(NULL);
  s_now = *localtime(&now);
}

static void prv_tick_handler(struct tm *tick_time, TimeUnits units_changed) {
  s_now = *tick_time;
  layer_mark_dirty(s_bg_layer);
}

static Layer *prv_add_layer(Layer *parent, LayerUpdateProc draw) {
  Layer *layer = layer_create(bounds);
  layer_set_update_proc(layer, draw);
  layer_add_child(parent, layer);
  return layer;
}

static void prv_window_load(Window *window) {
  prv_read_time();
  Layer *root = window_get_root_layer(window);
  bounds = layer_get_bounds(root);

  s_icon_font = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_DRIPICONS_16));
  prv_update_layout();

  s_bg_layer = prv_add_layer(root, prv_bg_update_proc);
  s_icons_layer = prv_add_layer(root, prv_icons_update_proc);
  s_text_layer = prv_add_layer(root, prv_text_update_proc);
  s_hand_layer = prv_add_layer(root, prv_hand_update_proc);

  // (opening the face without the phone doesn't buzz: that's only for when it goes away. An outage
  // that ended while another app was open is forgotten.)
  prv_phone_back_after_outage(connection_service_peek_pebble_app_connection());
  connection_service_subscribe((ConnectionHandlers) { .pebble_app_connection_handler = prv_connection_handler });
  tick_timer_service_subscribe(MINUTE_UNIT, prv_tick_handler);
}

static void prv_window_unload(Window *window) {
  connection_service_unsubscribe();
  tick_timer_service_unsubscribe();
  layer_destroy(s_hand_layer);
  layer_destroy(s_text_layer);
  layer_destroy(s_icons_layer);
  layer_destroy(s_bg_layer);
#ifdef HAS_FCTX
  prv_unload_ffont();
#endif
#ifdef HAS_BITMAP_TEXT
  prv_unload_bitmap_fonts();
#endif
  fonts_unload_custom_font(s_icon_font);
}

static void prv_init(void) {
  prv_load_settings();

  s_window = window_create();
  window_set_window_handlers(s_window, (WindowHandlers) {
    .load = prv_window_load,
    .unload = prv_window_unload,
  });
  window_stack_push(s_window, true);

  app_message_register_inbox_received(prv_inbox_received_handler);
  // Inbox: the biggest settings message is ~560 bytes (colour watches, 17-letter logo).
  // Outbox: the watch never sends anything, so as small as it goes.
  messages_open(PBL_IF_COLOR_ELSE(768, 640), MESSAGES_OUTBOX_INT32S(1));
}

static void prv_deinit(void) {
  window_destroy(s_window);
}

int main(void) {
  prv_init();
  app_event_loop();
  prv_deinit();
}
