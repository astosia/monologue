#include <pebble.h>
#include "Monologue.h"
#ifndef PBL_PLATFORM_APLITE
#include "tall_icons.h"
#endif
#include "layout.h"
#include "accents.h"
#include "Weather.h"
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
#define HAS_LINES   // weather, steps, the second time zone and the Pebble app's complications
#define HAS_FCTX
#if defined(PBL_PLATFORM_EMERY) || defined(PBL_PLATFORM_GABBRO)
#define HAS_SECOND_LINES   // under what the top and bottom positions show
#endif
#include "fctx/fctx.h"
#include "fctx/ffont.h"
#include "fctx/fctx_text.h"
#endif

#define TEXT_MAX 40                  // bytes: the longest text a position shows
#define HAND_SHADOW 2                // px down and right
#define TICK_LENGTH 16               // the major ticks'; the minor ones are half that
#define RECT_TICK_OVERRUN 10         // rectangular dial: ticks run this far off the screen's edge
#define PHONE_LOST_MIN_SECONDS 10    // shorter drops than this don't get a reconnect buzz

// The setting a colour comes from: the colour watches' or the black & white ones'
#define COLOUR(c, bw) PBL_IF_COLOR_ELSE(settings.c, settings.bw)
// The same for something in a position, which may have a colour of its own (OwnColour's index)
#define SLOT_COLOUR(i, c, bw) PBL_IF_COLOR_ELSE(settings.OwnColourOn[i] ? settings.OwnColour[i] : settings.c, settings.bw)
#define SECOND_COLOUR(slot) ((slot) == SLOT_BOTTOM ? 5 : 4)
_Static_assert(sizeof(ClaySettings) <= PERSIST_DATA_MAX_LENGTH, "the settings no longer fit in one save");

static Window *s_window;
static Layer *s_bg_layer;      // background and ticks
static Layer *s_icons_layer;   // Bluetooth and Quiet Time
static Layer *s_text_layer;    // the four positions
static Layer *s_hand_layer;
static GRect bounds;

static ClaySettings settings;
static bool s_have_settings;   // false until this watch has settings of its own (see prv_load_settings)
static struct tm s_now;
#ifdef HAS_LINES
static Readings s_readings;
static int32_t s_steps = -1;   // today's, -1 = not available
#endif

static GFont s_icon_font;
#ifdef HAS_BITMAP_TEXT
static GFont s_bitmap_font[ROLE_COUNT];
static int s_bitmap_font_loaded;   // FONT_..., 0 = none
#ifdef HAS_LINES
static GFont s_weather_font;       // the icons, while a position shows some
#endif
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
  settings.WeatherMinutes = 30;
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

// What a version before 3.0.0 saved. 2.3.0's come first: a watch that had 2.1 before it still has that one's
// settings too, which are out of date.
static bool prv_read_old_settings(void) {
  if (persist_exists(V23_SETTINGS_KEY)) {
    uint8_t saved[V23_SETTINGS_SIZE];
    if (persist_get_size(V23_SETTINGS_KEY) != V23_SETTINGS_SIZE) { return false; }
    persist_read_data(V23_SETTINGS_KEY, saved, V23_SETTINGS_SIZE);
    memcpy(&settings, saved, V23_TICKS_AT);
    memcpy((uint8_t *)&settings + V23_TICKS_AT, saved + V23_TICKS_AT + 4, V23_SETTINGS_SIZE - V23_TICKS_AT - 4);
    const char first = saved[V23_TICKS_AT];
    settings.MinorTickCount = first == '4' ? 48 : first == '2' ? 24 : 60;
    return true;
  }
  if (persist_get_size(OLD_SETTINGS_KEY) != OLD_SETTINGS_SIZE) { return false; }
  persist_read_data(OLD_SETTINGS_KEY, &settings, OLD_SETTINGS_SIZE);   // (the same fields in the same places)
  return true;
}

static void prv_load_settings(void) {
  prv_default_settings();
  if (persist_exists(SETTINGS_KEY)) {
    // (fields added since they were saved keep their defaults)
    persist_read_data(SETTINGS_KEY, &settings, sizeof(settings));
    s_have_settings = true;
  } else if (prv_read_old_settings()) {
    strcpy(settings.VibeMode, settings.VibeOn ? "1" : "0");
    prv_update_old_position(settings.PosTop);
    prv_update_old_position(settings.PosRight);
    prv_update_old_position(settings.PosBottom);
    prv_update_old_position(settings.PosLeft);
    s_have_settings = true;
  }
  // Otherwise it's new, or has settings laid out some other way: defaults for now, and the phone sends its
  // own copy when it starts (OnlyIfNew, below).
  // 2.1.0's settings page had no default here and saved a blank, which lost the AM/PM marker
  // ("Empty" is "em", so a blank was never chosen)
  if (settings.PosRight[0] == '\0') { strcpy(settings.PosRight, "ap"); }
  if (!settings.Logo[0]) { strcpy(settings.Logo, settings.LogoText); }   // saved before 3.4.2
}

static const char *prv_slot_shows(int slot) {
  switch (slot) {
    case SLOT_TOP:    return settings.PosTop;
    case SLOT_RIGHT:  return settings.PosRight;
    case SLOT_BOTTOM: return settings.PosBottom;
    default:          return settings.PosLeft;
  }
}

#ifdef HAS_LINES
// Weather, steps, the second time zone and the Pebble app's complications: a line of text each, placed
// and sized in the same way (prv_place_line)
static bool prv_is(const char *shows, const char *code) { return strcmp(shows, code) == 0; }
static bool prv_needs_weather(const char *shows) {
  return prv_is(shows, "we") || prv_is(shows, "wi") || prv_is(shows, "fi") || prv_is(shows, "wt") || prv_is(shows, "hl") || prv_is(shows, "fc");
}
static bool prv_needs_sun(const char *shows) { return prv_is(shows, "sn") || prv_is(shows, "ss") || prv_is(shows, "mo"); }
static bool prv_is_steps(const char *shows) { return strcmp(shows, "st") == 0; }
static bool prv_is_zone(const char *shows) { return strcmp(shows, "tz") == 0; }
static int prv_is_app(const char *shows) {   // 1 - 5, or 0
  return shows[0] == 'p' && shows[1] >= '1' && shows[1] <= '0' + APP_TEXT_COUNT ? shows[1] - '0' : 0;
}
static bool prv_shows_line(int slot) {
  const char *shows = prv_slot_shows(slot);
  return prv_is_steps(shows) || prv_is_zone(shows) || prv_is_app(shows) || prv_needs_weather(shows) || prv_needs_sun(shows);
}

// What a position's second line shows, or NULL if it hasn't one. (The time digits, and the battery
// and logo together, need all the room.)
static const char *prv_second_shows(int slot) {
#ifdef HAS_SECOND_LINES
  if (slot != SLOT_TOP && slot != SLOT_BOTTOM) { return NULL; }
  const char *first = prv_slot_shows(slot), *second = settings.Second[slot == SLOT_BOTTOM];
  if (!second[0] || strcmp(second, "em") == 0) { return NULL; }
  if (strcmp(first, "hr") == 0 || strcmp(first, "lo") == 0 || strcmp(first, "em") == 0) { return NULL; }
  return second;
#else
  return NULL;
#endif
}

static bool prv_any_line(void) {
  for (int i = 0; i < SLOT_COUNT; i++) { if (prv_shows_line(i) || prv_second_shows(i)) { return true; } }
  return false;
}

// Whether any position or second line shows what `test` is looking for
static bool prv_any_shows(bool (*test)(const char *shows)) {
  for (int i = 0; i < SLOT_COUNT; i++) {
    const char *second = prv_second_shows(i);
    if (test(prv_slot_shows(i)) || (second && test(second))) { return true; }
  }
  return false;
}
static bool prv_is_weather_now(const char *shows) { return prv_is(shows, "we") || prv_is(shows, "wi"); }
// (the ones that always have an icon to say the weather's old)
static bool prv_has_weather_icon(const char *shows) { return prv_needs_weather(shows) && !prv_is(shows, "wt"); }

// ---- Weather. The phone sends it when asked, after saving, and as the face opens if it's due.
#define SUNRISE_ICON    "\uF051"   // (WeatherIcons.ttf's; also in tools/weather_icons.py)
#define SUNSET_ICON     "\uF052"
#define STALE_ICON      "\uF03E"
#define REFRESHING_ICON "\uF04C"
#define STALE_AFTER (3 * SECONDS_PER_HOUR)

// The refreshing icon shows from a request until the weather comes: for a second at least, so it can be
// seen, and no longer than 15 if there's no answer
#define REFRESH_MIN_MS     1000
#define REFRESH_TIMEOUT_MS 15000
static bool s_awaiting_weather;
static AppTimer *s_refresh_min_timer, *s_refresh_timeout_timer;

static bool prv_refreshing(void) { return s_awaiting_weather || s_refresh_min_timer; }

// The icon that says the weather is being fetched, or is too old to say anything about now, or NULL
static const char *prv_weather_state_icon(void) {
  if (prv_refreshing()) { return REFRESHING_ICON; }
  bool fresh = s_readings.weather_time && time(NULL) - s_readings.weather_time < STALE_AFTER;
  return fresh ? NULL : STALE_ICON;
}

static bool prv_has_icon(const char *text) { return strchr(text, 0xEF) != NULL; }   // (how U+F000 - U+FFFF start)

typedef struct {
  uint8_t role;      // its text size
  uint8_t split;     // drawn on two lines, split at this space (1 = the first), or 0
  uint8_t pct;       // drawn at this much of that size to fit
  int16_t room;      // px it has to fit in
  int16_t step;      // px between two lines
} LineFit;
static LineFit s_line[SLOT_COUNT];
static bool s_narrow[SLOT_COUNT];   // a high and low that only fits without its spaces, or sunrise and sunset without AM and PM

static void prv_load_readings(void) {
  memset(&s_readings, 0, sizeof(s_readings));
  s_readings.tz_offset = TZ_UNKNOWN;
  s_readings.sunrise = s_readings.sunset = -1;
  if (persist_exists(READINGS_KEY)) { persist_read_data(READINGS_KEY, &s_readings, sizeof(s_readings)); }
}

// Reads the steps, if a position shows them. (Not while drawing: health calls are slow, and share
// memory with it.)
static void prv_read_steps(void) {
#ifdef PBL_HEALTH
  bool wanted = false;
  for (int i = 0; i < SLOT_COUNT; i++) {
    const char *second = prv_second_shows(i);
    wanted = wanted || prv_is_steps(prv_slot_shows(i)) || (second && prv_is_steps(second));
  }
  if (!wanted) { return; }
  time_t start = time_start_of_today(), now = time(NULL);
  bool available = health_service_metric_accessible(HealthMetricStepCount, start, now) & HealthServiceAccessibilityMaskAvailable;
  s_steps = available ? (int32_t)health_service_sum_today(HealthMetricStepCount) : -1;
#endif
}
#endif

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
#define ICON_MIDDLE 16   // the weather icons', the same way

static void prv_unload_bitmap_fonts(void) {
  if (!s_bitmap_font_loaded) { return; }
  for (int i = 0; i < ROLE_COUNT; i++) { fonts_unload_custom_font(s_bitmap_font[i]); }
  s_bitmap_font_loaded = 0;
#ifdef HAS_LINES
  if (s_weather_font) { fonts_unload_custom_font(s_weather_font); }
  s_weather_font = NULL;
#endif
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

#ifdef HAS_FCTX
static uint16_t s_accents[ACCENTS_MAX];   // the accented letters it was loaded with
static int s_accent_count;
static bool prv_weather_text(const char *shows, bool side, bool narrow, char *out);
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
  if (!s_weather_font && (prv_any_shows(prv_needs_weather) || prv_any_shows(prv_needs_sun))) {
    s_weather_font = fonts_load_custom_font(resource_get_handle(RESOURCE_ID_FONT_WEATHER_13));
  }
  wanted = false;   // (diorite, flint: only for positions that aren't at 100%)
  for (int i = 0; i < SLOT_COUNT; i++) { if (settings.SlotSize[i] != 100) { wanted = true; } }
#endif
  // the accented letters in what the wearer or the Pebble app wrote, and the weather icons
  char weather[TEXT_MAX];
  uint16_t accents[ACCENTS_MAX];
  int count = accents_collect(settings.Logo, accents, 0);
  count = accents_collect(settings.TZLabel, accents, count);
  for (int i = 0; i < SLOT_COUNT; i++) {
    const char *second = prv_second_shows(i);
    int app = prv_is_app(prv_slot_shows(i)), second_app = second ? prv_is_app(second) : 0;
    if (app) { count = accents_collect(s_readings.app[app - 1], accents, count); }
    if (second_app) { count = accents_collect(s_readings.app[second_app - 1], accents, count); }
    if (prv_weather_text(prv_slot_shows(i), i == SLOT_LEFT || i == SLOT_RIGHT, false, weather)) { count = accents_collect(weather, accents, count); }
    if (second && prv_weather_text(second, false, false, weather)) { count = accents_collect(weather, accents, count); }
  }
  if (!wanted) {
    prv_unload_ffont();
  } else if (s_ffont_loaded != font || count != s_accent_count || memcmp(accents, s_accents, count * sizeof(accents[0]))) {
    prv_unload_ffont();
    memcpy(s_accents, accents, count * sizeof(accents[0]));
    s_accent_count = count;
    const uint32_t files[] = { font == FONT_JOHNSTON ? RESOURCE_ID_JOHNSTON_ACCENTS : RESOURCE_ID_CONTHRAX_ACCENTS, RESOURCE_ID_WEATHER_ICONS };
    s_ffont = accents_load_font(font == FONT_JOHNSTON ? RESOURCE_ID_FONT_JOHNSTON_FCTX : RESOURCE_ID_FONT_CONTHRAX_FCTX,
                                files, ARRAY_LENGTH(files), accents, count);
    s_ffont_loaded = s_ffont ? font : 0;
  }
#endif
}

// ---------------------------------------------------------------------------------------------
// What the positions say
// ---------------------------------------------------------------------------------------------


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

#ifdef HAS_LINES
// A time in the watch's clock style, with the settings for leading zeros
static void prv_clock_text(int hour, int minute, bool am_pm, char *out, size_t size) {
  if (clock_is_24h_style()) {
    snprintf(out, size, settings.RemoveZero24h ? "%d:%02d" : "%02d:%02d", hour, minute);
  } else {
    int length = snprintf(out, size, settings.AddZero12h ? "%02d:%02d" : "%d:%02d", hour % 12 ? hour % 12 : 12, minute);
    if (am_pm) { snprintf(out + length, size - length, hour < 12 ? " AM" : " PM"); }
  }
}

// What a line about the weather, sun or moon says, or false if it isn't about those. side: for the left
// or right position, which are narrower. narrow: it didn't fit, so with what can be left out left out.
// Left and right have room for the tall icons at their full size: swaps a leading one for that copy
static void prv_full_size(char *text) {
  if ((uint8_t)text[0] != 0xEF) { return; }
  uint16_t code = 0xF000 | (((uint8_t)text[1] & 0x3F) << 6) | ((uint8_t)text[2] & 0x3F);
  for (size_t i = 0; i < ARRAY_LENGTH(TALL_ICONS); i++) {
    if (TALL_ICONS[i] == code) {
      text[1] += 0x20;   // (+ 0x800)
      return;
    }
  }
}

static bool prv_weather_text(const char *shows, bool side, bool narrow, char *out) {
  side = side || narrow;
  bool forecast = prv_is(shows, "fc"), on_side = side;
  if (!prv_needs_weather(shows) && !prv_needs_sun(shows)) { return false; }
  strcpy(out, "--");
  if (prv_is(shows, "we") || prv_is(shows, "wi")) {   // (an old temperature stays, beside the icon that says so)
    const char *icon = prv_weather_state_icon();
    bool temp = prv_is(shows, "we") && s_readings.weather_time;
    snprintf(out, TEXT_MAX, "%s%s%s%s", icon ? icon : safe_weather_condition(s_readings.icon), temp && side ? " " : "",
             temp ? s_readings.temp : "", temp ? "°" : "");

  } else if (prv_is(shows, "fi")) {
    const char *icon = prv_any_shows(prv_is_weather_now) ? NULL : prv_weather_state_icon();
    if (!icon && s_readings.weather_time) { icon = safe_weather_condition(s_readings.forecast_icon); }
    if (icon) { snprintf(out, TEXT_MAX, "%s", icon); }

  } else if (prv_is(shows, "wt")) {   // (it says it's old only if nothing with an icon does)
    const char *icon = prv_any_shows(prv_has_weather_icon) ? NULL : prv_weather_state_icon();
    if (s_readings.weather_time) {
      snprintf(out, TEXT_MAX, "%s%s%s°", icon ? icon : "", icon && side ? " " : "", s_readings.temp);
    } else if (icon) {
      snprintf(out, TEXT_MAX, "%s", icon);
    }

  } else if (prv_needs_weather(shows)) {   // (it says it's old or being fetched only if no position shows the weather now)
    const char *icon = prv_any_shows(prv_is_weather_now) ? NULL : prv_weather_state_icon();
    if (!icon) { icon = forecast && s_readings.weather_time ? safe_weather_condition(s_readings.forecast_icon) : ""; }
    if (!s_readings.weather_time && !icon[0]) { return true; }
    int length = snprintf(out, TEXT_MAX, side && icon[0] ? "%s " : "%s", icon);
    if (!s_readings.weather_time) { return true; }
    for (const char *c = s_readings.high_low; *c && length < TEXT_MAX - 1; c++) {
      if (*c != ' ' || !side) { out[length++] = *c; }
    }
    out[length] = '\0';

  } else if (prv_is(shows, "mo")) {
    if (s_readings.sun_time) { snprintf(out, TEXT_MAX, "%s", safe_moon_phase(s_readings.moon)); }

  } else if (s_readings.sun_time && s_readings.sunrise >= 0 && s_readings.sunset >= 0) {
    char rise[12], set[12];
    bool am_pm = settings.TZShowAMPM && !(narrow && prv_is(shows, "ss"));   // (which is which is plain with both)
    prv_clock_text(s_readings.sunrise / 60, s_readings.sunrise % 60, am_pm, rise, sizeof(rise));
    prv_clock_text(s_readings.sunset / 60, s_readings.sunset % 60, am_pm, set, sizeof(set));
    int now = s_now.tm_hour * 60 + s_now.tm_min;
    if (prv_is(shows, "ss")) {
      snprintf(out, TEXT_MAX, SUNRISE_ICON "%s " SUNSET_ICON "%s", rise, set);
    } else if (now < s_readings.sunrise || now >= s_readings.sunset) {
      snprintf(out, TEXT_MAX, "%s%s%s", SUNRISE_ICON, side ? " " : "", rise);
    } else {
      snprintf(out, TEXT_MAX, "%s%s%s", SUNSET_ICON, side ? " " : "", set);
    }
  }
  if (on_side) { prv_full_size(out); }
  return true;
}

// What a line says ("--" when there's nothing to show). widest: the longest it gets instead, so that
// nothing moves or changes size with the steps or the time.
static void prv_line_text(int slot, const char *shows, bool widest, char *out) {
  int app = prv_is_app(shows);
  if (prv_weather_text(shows, slot == SLOT_LEFT || slot == SLOT_RIGHT, s_narrow[slot], out)) { return; }
  if (prv_is_steps(shows)) {
    int steps = widest && s_steps < 20000 ? 20000 : (int)s_steps;
    char separator = settings.StepSeparator == 1 ? ',' : settings.StepSeparator == 2 ? '.' : 0;
    if (settings.StepSeparator == 0) { separator = strncmp(prv_date_language(), "en", 2) == 0 ? ',' : '.'; }
    if (steps < 0) {
      strcpy(out, "--");
    } else if (steps >= 1000 && separator) {
      snprintf(out, TEXT_MAX, "%d%c%03d", steps / 1000, separator, steps % 1000);
    } else {
      snprintf(out, TEXT_MAX, "%d", steps);
    }

  } else if (prv_is_zone(shows)) {
    char clock[TEXT_MAX] = "--";
    if (widest) {
      snprintf(clock, sizeof(clock), settings.TZShowAMPM && !clock_is_24h_style() ? "00:00 PM" : "00:00");
    } else if (s_readings.tz_offset != TZ_UNKNOWN) {
      time_t there = time(NULL) + s_readings.tz_offset;
      struct tm *t = gmtime(&there);
      prv_clock_text(t->tm_hour, t->tm_min, settings.TZShowAMPM, clock, sizeof(clock));
    }
    snprintf(out, TEXT_MAX, settings.TZLabel[0] ? "%s %s" : "%s%s", settings.TZLabel, clock);

  } else {
    const char *text = s_readings.app[app - 1];
    if (text[0] != 1) {
      snprintf(out, TEXT_MAX, "%s", text[0] ? text : "--");
      return;
    }
    time_t when = 0;   // a time: as a date when it's more than a day away
    for (const char *c = text + 1; *c >= '0' && *c <= '9'; c++) { when = when * 10 + (*c - '0'); }
    struct tm t = *localtime(&when);
    int32_t away = when - time(NULL);
    if (away > -SECONDS_PER_DAY && away < SECONDS_PER_DAY) {
      prv_clock_text(t.tm_hour, t.tm_min, settings.TZShowAMPM, out, TEXT_MAX);
    } else {
      prv_date_text(DATE_DAY_MONTH, true, t.tm_wday, t.tm_mon, t.tm_mday, 0, out);
    }
  }
}

// Cuts text in two at its nth space. Returns the second part, or NULL if it hasn't that many.
static char *prv_split_line(char *text, int nth) {
  for (char *c = text; nth > 0 && *c; c++) {
    if (*c == ' ' && --nth == 0) {
      *c = '\0';
      return c + 1;
    }
  }
  return NULL;
}
#endif

// The weekday and day, closer together in Johnston: it's narrower, so the gap would look wide
static int prv_date_x(const SlotLayout *l, bool day) {
  int closer = settings.Font == FONT_JOHNSTON ? layout.text_size[ROLE_DATE] / PBL_IF_COLOR_ELSE(4, 8) : 0;
  return day ? l->day_x - closer : l->weekday_x + closer;
}

static void prv_logo_text(char *out) {
  snprintf(out, TEXT_MAX, "%s", settings.Logo);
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
  int letters = 0;
  char *space = NULL;   // the last one that leaves few enough letters before it
  for (char *c = text; *c; c++) {
    if (((uint8_t)*c & 0xC0) == 0x80) { continue; }   // (the rest of an accented letter)
    if (*c == ' ' && letters > 0 && letters <= layout.logo_wrap) { space = c; }
    letters++;
  }
  if (letters <= layout.logo_wrap || !space) { return NULL; }
  *space = '\0';
  return space + 1;
}

#endif

// The battery line added to a position, whatever that shows: under its text, or between its two lines.
// ("Battery & Logo" and "Battery" have their own, and time digits on the left or right have no room.)
#define LINE_CLEAR (bounds.size.w >= 200 ? 4 : 3)   // px above it (and below, between two lines)
static bool prv_added_line(int slot) {
  static const uint8_t choice[SLOT_COUNT] = { [SLOT_TOP] = 1, [SLOT_RIGHT] = 3, [SLOT_BOTTOM] = 2, [SLOT_LEFT] = 4 };
  if (settings.BatteryLineAt != choice[slot]) { return false; }
#ifdef HAS_SECOND_LINES
  if (prv_second_shows(slot)) { return true; }
#endif
  const char *shows = prv_slot_shows(slot);
  if (strcmp(shows, "hr") == 0 && (slot == SLOT_LEFT || slot == SLOT_RIGHT)) { return false; }
  return strcmp(shows, "em") != 0 && strcmp(shows, "lo") != 0 && !(strcmp(shows, "ba") == 0 && settings.EnableBatteryLine);
}

// On the left and right, any line but "Battery & Logo"'s (which already is) is put level with the 9 or 3
// o'clock tick, and the text above it
static bool prv_side_line(int slot) {
  if (slot != SLOT_LEFT && slot != SLOT_RIGHT) { return false; }
  return prv_added_line(slot) || (strcmp(prv_slot_shows(slot), "ba") == 0 && settings.EnableBatteryLine);
}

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

#if defined(HAS_BITMAP_TEXT) && defined(HAS_LINES)
#define ICON_GAP 2   // px after an icon
// Bitmap fonts: the weather icons are in a font of their own. Copies the next piece of text that's all one
// icon, or none, and returns what's after it.
static const char *prv_next_piece(const char *text, char *piece, bool *icon) {
  *icon = (uint8_t)text[0] == 0xEF;
  int length = *icon ? 3 : strcspn(text, "\xEF");
  memcpy(piece, text, length);
  piece[length] = '\0';
  return text + length;
}
static int prv_piece_width(const char *piece, bool icon, bool last, int role) {
  int width = graphics_text_layout_get_content_size(piece, icon ? s_weather_font : s_bitmap_font[role], GRect(0, 0, 144, 40),
                                                    GTextOverflowModeWordWrap, GTextAlignmentLeft).w;
  return icon && !last ? width + ICON_GAP : width;
}
static int prv_pieces_width(const char *text, int role) {
  char piece[TEXT_MAX];
  bool icon;
  int width = 0;
  while (*text) {
    text = prv_next_piece(text, piece, &icon);
    width += prv_piece_width(piece, icon, !*text, role);
  }
  return width;
}
#endif

static fixed_t prv_width(int slot, int role, const char *text) {
#ifdef HAS_FCTX
  if (prv_slot_uses_fctx(slot)) { return prv_text_width(role, text); }
#endif
#ifdef HAS_BITMAP_TEXT
#ifdef HAS_LINES
  if (s_weather_font && prv_has_icon(text)) { return INT_TO_FIXED(prv_pieces_width(text, role)); }
#endif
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
  if (prv_added_line(slot) && width < layout.battery_line) { width = layout.battery_line; }   // (there's room for that)
  int from_middle = slot == SLOT_RIGHT ? l->x - half : half - l->x;
  if (from_middle - width / 2 < inner) { from_middle = inner + width / 2; }
  if (from_middle + width / 2 > outer) { from_middle = outer - width / 2; }
  l->x = slot == SLOT_RIGHT ? half + from_middle : half - from_middle;
}

#ifdef HAS_LINES
static int prv_square_root(int n) {
  int root = 0;
  while ((root + 1) * (root + 1) <= n) { root++; }
  return root;
}

// How far left and right of the screen's middle a line can go, clear of the ticks and icons:
// `half` is half its height and y its middle
static int prv_line_reach(int slot, int y, int half) {
  int w = bounds.size.w, h = bounds.size.h, reach = w / 2 - 2;
  int away = (y > h / 2 ? y - h / 2 : h / 2 - y) + half;
  if (PBL_IF_ROUND_ELSE(true, settings.ForegroundShape)) {
    int radius = h / 2 - (settings.showMajorTick ? TICK_LENGTH : settings.showMinorTick ? TICK_LENGTH / 2 : 0) - 1;
    int round = away < radius ? prv_square_root(radius * radius - away * away) - 1 : 0;
    if (round < reach) { reach = round; }
  } else if (settings.showMajorTick || settings.showMinorTick) {
    int ticks = (settings.showMajorTick ? layout.major_w : layout.minor_w) - 1;
    if (ticks < reach) { reach = ticks; }
  }
  // the icons, where they're either side of the bottom position
  if (slot == SLOT_BOTTOM && settings.ShowBTQTIcons && y + half > layout.bt_y - 1 && y - half < layout.bt_y + 17) {
    int left = w / 2 - (layout.bt_x + 9), right = layout.qt_x - 9 - w / 2;
    if (left < reach) { reach = left; }
    if (right < reach) { reach = right; }
  }
  return reach;
}

// px between two rows when either has a weather icon: enough for the tallest icon, whichever it is now
// (tools/weather_icons.py: TALLEST is 8/5 of the text size)
#define ICON_CLEAR 4
// half a row's height: 0 for text, 1 with an icon, 2 with a full size tall one (U+F800 on: EF A0 ...)
static int prv_icon_kind(const char *text) {
  const char *icon = text ? strchr(text, 0xEF) : NULL;
  return !icon ? 0 : (uint8_t)icon[1] >= 0xA0 ? 2 : 1;
}
static int prv_row_half(int role, int kind) { return layout.text_size[role] * (kind == 2 ? 5 : kind ? 4 : 2) / 5; }
static int prv_icon_step(int role, int above, int below) {
  return prv_row_half(role, above) + prv_row_half(role, below) + ICON_CLEAR;
}

// Tries a line at a size, on one or two lines: how much of that size fits (%, up to 100)
static int prv_try_line(int slot, SlotLayout *l, const char *text, int role, int split) {
  LineFit *line = &s_line[slot];
  char part[TEXT_MAX];
  strcpy(part, text);
  char *second = prv_split_line(part, split);
  fixed_t wide = prv_width(slot, role, part);
  if (second) {
    fixed_t other = prv_width(slot, role, second);
    if (other > wide) { wide = other; }
  }
  line->role = role;
  line->split = split;
  bool icon = prv_has_icon(text);   // (they're twice the capitals' height)
  line->step = !second ? 0 : icon ? prv_icon_step(role, prv_icon_kind(part), prv_icon_kind(second)) : layout.text_size[role] + 1;
  // an icon alone above its text sits a little further off, or closer for the small sunrise and sunset ones
  if (second && icon && !prv_has_icon(second) && (uint8_t)part[0] == 0xEF && !part[3]) {
    line->step += (uint8_t)part[1] == 0x81 && ((uint8_t)part[2] == 0x91 || (uint8_t)part[2] == 0x92) ? -2 : 2;
  }
  int y = FIXED_TO_INT(prv_cap_middle(role, l->date_y, false));
  // (under an icon on its own, only the text's row is wide enough to matter)
  bool under = second && icon && !prv_has_icon(second) && (uint8_t)part[0] == 0xEF && !part[3];
  int half = (layout.text_size[role] * (under ? 4 : icon ? 8 : 4) / 5 + line->step) / 2 + 1;
  int reach = prv_line_reach(slot, y, half), middle = bounds.size.w / 2;
  if (slot == SLOT_TOP || slot == SLOT_BOTTOM) {
    line->room = 2 * reach;
    l->x = middle;
  } else {   // between the hand's centre and the ticks, as near its usual place as it can be
    int inner = settings.CentreSize + 3, usual = layout.slot[slot].x - middle, width = FIXED_TO_INT(wide) + 1;
    if (prv_added_line(slot) && width < layout.battery_line) { width = layout.battery_line; }
    if (usual < 0) { usual = -usual; }
    line->room = reach - inner;
    if (width > line->room) { width = line->room; }
    if (usual - width / 2 < inner) { usual = inner + width / 2; }
    if (usual + width / 2 > reach) { usual = reach - width / 2; }
    l->x = slot == SLOT_RIGHT ? middle + usual : middle - usual;
  }
  int width = FIXED_TO_INT(wide) + 1;
  int pct = width <= line->room ? 100 : line->room > 0 ? line->room * 100 / width : 0;
  line->pct = pct;
  return pct;
}

// A line is drawn at the date's size if it fits, on one line or two, then at the logo's, then (on
// colour watches: it breaks up on the others) a bit smaller still. Whatever's too long even then is
// cut short as it's drawn.
#define LINE_SMALLEST PBL_IF_COLOR_ELSE(85, 100)   // % of the logo's size
// Whether a line that doesn't fit has something to leave out. (Cut short, it would say something wrong.)
static bool prv_can_narrow(const char *shows, const char *text) {
  if (prv_is(shows, "ss")) { return settings.TZShowAMPM && !clock_is_24h_style(); }
  return prv_needs_weather(shows) && strstr(text, " / ");
}

static void prv_place_line(int slot, SlotLayout *l, bool narrow) {
  s_narrow[slot] = narrow;
  char text[TEXT_MAX];
  prv_line_text(slot, prv_slot_shows(slot), true, text);
  // the best place to split it: the space that leaves the shortest longer half
  int spaces = 0, best_split = 0, best_length = TEXT_MAX, length = 0, before = 0;
  for (char *c = text; *c; c++) { length += ((uint8_t)*c & 0xC0) != 0x80; }   // (letters, not bytes)
  for (char *c = text; *c; c++) {
    if (((uint8_t)*c & 0xC0) == 0x80) { continue; }
    int i = before++;
    if (*c != ' ') { continue; }
    spaces++;
    int longer = i > length - i - 1 ? i : length - i - 1;
    if (longer < best_length) { best_length = longer; best_split = spaces; }
  }
  if (best_split && prv_is_zone(prv_slot_shows(slot)) && settings.TZLabel[0]) { best_split = 1; }   // after the label
  if (prv_needs_weather(prv_slot_shows(slot)) && strstr(text, " / ")) { best_split = 0; }   // the high and low stay together
  // on the left and right an icon always goes above what follows it
  bool above = (slot == SLOT_LEFT || slot == SLOT_RIGHT) && (uint8_t)text[0] == 0xEF && text[3] == ' ' &&
               !prv_is(prv_slot_shows(slot), "ss");
  if (above) { best_split = 1; }
  for (int role = ROLE_DATE; role <= ROLE_LOGO; role++) {
    if (!above && prv_try_line(slot, l, text, role, 0) == 100) { return; }
    if (best_split && prv_try_line(slot, l, text, role, best_split) == 100) { return; }
  }
  if (above) {
    prv_try_line(slot, l, text, ROLE_LOGO, 1);
    if (s_line[slot].pct < LINE_SMALLEST) { s_line[slot].pct = LINE_SMALLEST; }
    return;
  }
  int one = prv_try_line(slot, l, text, ROLE_LOGO, 0);
  if (best_split && prv_try_line(slot, l, text, ROLE_LOGO, best_split) < one) { prv_try_line(slot, l, text, ROLE_LOGO, 0); }
  if (s_line[slot].pct >= LINE_SMALLEST) { return; }
  if (!narrow && prv_can_narrow(prv_slot_shows(slot), text)) {
    prv_place_line(slot, l, true);
    return;
  }
  s_line[slot].pct = LINE_SMALLEST;
}
#endif

#ifdef HAS_SECOND_LINES
// A position with a second line: both are lines of text, whatever they show, one above and one below
// where a date goes on its own
typedef struct { uint8_t role, pct; int16_t room, y; } PairLine;
static PairLine s_pair[2][2];   // [top, bottom][first, second]
static uint8_t s_pair_step[2];  // px between them

static const char *prv_pair_shows(int slot, int line) { return line ? prv_second_shows(slot) : prv_slot_shows(slot); }

// What one says. For a date's or the zone's widest, `sample` (0 - 11) picks the month and weekday.
static void prv_pair_text(int slot, int line, int sample, char *out) {
  const char *shows = prv_pair_shows(slot, line);
  bool widest = sample >= 0;
  if (strcmp(shows, "dt") == 0) {
    int format = line ? settings.SecondDate[slot == SLOT_BOTTOM] : settings.DateFormat[slot];
    int weekday = widest ? sample % 7 : s_now.tm_wday, day = widest ? 30 : s_now.tm_mday;
    if (format == DATE_WEEKDAY_DAY) {
      char name[TEXT_MAX];
      prv_weekday_text(weekday, name);
      snprintf(out, TEXT_MAX, "%.8s %d", name, day);
    } else {
      prv_date_text(format, false, weekday, widest ? sample : s_now.tm_mon, day, widest ? 30 : prv_iso_week(&s_now), out);
    }
  } else if (strcmp(shows, "ba") == 0) {   // (with a %, as it may be next to another number)
    snprintf(out, TEXT_MAX, "%d%%", widest ? 100 : battery_state_service_peek().charge_percent);
  } else if (strcmp(shows, "ap") == 0) {
    snprintf(out, TEXT_MAX, "%s", clock_is_24h_style() ? "" : widest || s_now.tm_hour < 12 ? "AM" : "PM");
  } else if (strcmp(shows, "lg") == 0) {
    prv_logo_text(out);
  } else {
    prv_line_text(slot, shows, widest, out);
  }
}

static fixed_t prv_pair_width(int slot, int line, int role) {
  char text[TEXT_MAX];
  fixed_t widest = 0;
  int samples = strcmp(prv_pair_shows(slot, line), "dt") == 0 ? 12 : 1;
  for (int i = 0; i < samples; i++) {
    prv_pair_text(slot, line, i, text);
    fixed_t width = prv_text_width(role, text);
    if (width > widest) { widest = width; }
  }
  return widest;
}

// Each line at the date's size if it fits (the logo at its own), or the logo's, or a bit smaller still
static void prv_place_pair(int slot, SlotLayout *l, bool narrow) {
  l->x = bounds.size.w / 2;
  s_narrow[slot] = narrow;
  char text[TEXT_MAX];
  bool icon[2];
  for (int i = 0; i < 2; i++) {
    prv_pair_text(slot, i, -1, text);
    icon[i] = prv_has_icon(text);
  }
  int size = layout.text_size[ROLE_DATE], step = icon[0] || icon[1] ? prv_icon_step(ROLE_DATE, icon[0], icon[1]) : size + 3;
  int half[2] = { size * (icon[0] ? 4 : 2) / 5, size * (icon[1] ? 4 : 2) / 5 };
  if (prv_added_line(slot)) { step = half[0] + half[1] + 2 + 2 * LINE_CLEAR; }
  s_pair_step[slot == SLOT_BOTTOM] = step;
  if (slot == SLOT_BOTTOM && settings.ShowBTQTIcons && layout.icon_alone_x) {   // clear of the icons above it
    int top = FIXED_TO_INT(prv_cap_middle(ROLE_DATE, l->date_y - step / 2, false)) - half[0] - 1;
    if (top < layout.bt_y + 17) { l->date_y += layout.bt_y + 17 - top; }
  }
  l->line_y = FIXED_TO_INT(prv_cap_middle(ROLE_DATE, l->date_y - step / 2, false)) + half[0] + LINE_CLEAR;   // (if there's one)
  for (int i = 0; i < 2; i++) {
    PairLine *line = &s_pair[slot == SLOT_BOTTOM][i];
    line->y = l->date_y - step / 2 + i * step;
    line->role = strcmp(prv_pair_shows(slot, i), "lg") == 0 ? ROLE_LOGO : ROLE_DATE;
    for (;;) {
      int middle = FIXED_TO_INT(prv_cap_middle(line->role, line->y, false)), half = layout.text_size[line->role] * (icon[i] ? 4 : 2) / 5 + 1;
      line->room = 2 * prv_line_reach(slot, middle, half);
      int width = FIXED_TO_INT(prv_pair_width(slot, i, line->role)) + 1;
      int pct = width <= line->room ? 100 : line->room * 100 / width;
      line->pct = pct < LINE_SMALLEST ? LINE_SMALLEST : pct;
      if (pct < LINE_SMALLEST && line->role == ROLE_LOGO && !narrow) {
        prv_pair_text(slot, i, -1, text);
        if (prv_can_narrow(prv_pair_shows(slot, i), text)) {
          prv_place_pair(slot, l, true);
          return;
        }
      }
      if (pct == 100 || line->role == ROLE_LOGO) { break; }
      line->role = ROLE_LOGO;
    }
  }
}
#endif

// Under a position's text: how far down that comes
static fixed_t prv_text_bottom(int slot, const SlotLayout *l) {
  const char *shows = prv_slot_shows(slot);
  int role = s_date_role[slot];
  if (prv_shows_battery(slot) || prv_shows_logo(slot)) {
    fixed_t top, bottom;
    prv_battery_logo_extent(slot, l, &top, &bottom);
    return bottom;
  }
#ifdef HAS_LINES
  if (prv_shows_line(slot)) {
    char text[TEXT_MAX];
    prv_line_text(slot, shows, true, text);
    role = s_line[slot].role;
    return prv_cap_middle(role, l->date_y, false) + INT_TO_FIXED(s_line[slot].step) / 2 + prv_em(role) * (prv_has_icon(text) && !s_line[slot].split ? 77 : 38) / 100;
  }
#endif
  if (strcmp(shows, "dt") == 0) { return prv_cap_middle(role, l->date_y, false) + prv_em(role) * 38 / 100; }
  bool digits = strcmp(shows, "hr") == 0;
  role = digits ? ROLE_DIGITS : ROLE_BATTERY;
  return prv_cap_middle(role, digits ? l->digits_y : l->ampm_y, true) + prv_em(role) * 38 / 100;
}

static void prv_place_side_line(int slot, SlotLayout *l) {
  l->line_y = layout.slot[slot].line_y;
  int move;
#ifdef HAS_LINES
  if (prv_shows_line(slot) && s_line[slot].split) {   // one part above it and one below
    char text[TEXT_MAX];
    prv_line_text(slot, prv_slot_shows(slot), true, text);
    char *second = prv_split_line(text, s_line[slot].split);
        int above = prv_row_half(s_line[slot].role, prv_icon_kind(text)), below = prv_row_half(s_line[slot].role, prv_icon_kind(second));
    s_line[slot].step = above + below + 2 + 2 * LINE_CLEAR;
    move = l->line_y - LINE_CLEAR - above + s_line[slot].step / 2 - FIXED_TO_INT(prv_cap_middle(s_line[slot].role, l->date_y, false));
  } else
#endif
  {
    move = l->line_y - LINE_CLEAR - FIXED_TO_INT(prv_text_bottom(slot, l));
  }
  if (strcmp(prv_slot_shows(slot), "dt") == 0 && settings.DateFormat[slot] == DATE_WEEKDAY_DAY) {   // centred over it
    char text[TEXT_MAX];
    prv_weekday_text(s_now.tm_wday, text);
    int left = prv_date_x(l, false) - FIXED_TO_INT(prv_width(slot, ROLE_DATE, text)) / 2;
    int right = prv_date_x(l, true) + FIXED_TO_INT(prv_width(slot, ROLE_DATE, "30")) / 2, across = l->x - (left + right) / 2;
    l->weekday_x += across;
    l->day_x += across;
  }
  l->ampm_y += move;
  l->battery_alone_y += move;
  l->logo_y += move;
  l->date_y += move;
}

static void prv_place_added_line(int slot, SlotLayout *l) {
  if (prv_side_line(slot)) {
    prv_place_side_line(slot, l);
    return;
  }
  l->line_y = FIXED_TO_INT(prv_text_bottom(slot, l)) + LINE_CLEAR;
  // clear of the hand's centre, or the ticks
  int lowest = slot == SLOT_TOP ? bounds.size.h / 2 - settings.CentreSize - 4 : bounds.size.h - TICK_LENGTH - 5;
  if (l->line_y > lowest) { l->line_y = lowest; }
}

static void prv_place_text(int slot) {
  SlotLayout *l = &s_slot[slot];
  *l = layout.slot[slot];
#ifdef HAS_SECOND_LINES
  if (prv_second_shows(slot) && s_ffont) {
    prv_place_pair(slot, l, false);
    return;
  }
#endif
#ifdef HAS_LINES
  if (prv_shows_line(slot)) {
    prv_place_line(slot, l, false);
    return;
  }
#endif
  if (strcmp(prv_slot_shows(slot), "dt") == 0) {
    prv_place_date(slot, l);
    return;
  }
  if (prv_shows_battery(slot) == prv_shows_logo(slot)) { return; }   // both, or neither
  if (prv_shows_battery(slot) && settings.EnableBatteryLine && prv_side_line(slot)) { return; }   // its line is level with the tick already
  fixed_t top, bottom;
  prv_battery_logo_extent(slot, l, &top, &bottom);
  fixed_t move = prv_cap_middle(ROLE_BATTERY, l->ampm_y, true) - (top + bottom) / 2;
  int px = FIXED_TO_INT(move + (move < 0 ? -FIX1 / 2 : FIX1 / 2));
  l->battery_y += px;
  l->battery_alone_y += px;
  l->line_y += px;
  l->logo_y += px;
  // Level with the hand's centre, a logo only just fits on the 144px wide watches: clear of the centre
  if (bounds.size.w == 144 && prv_shows_logo(slot) && !prv_side_line(slot)) { l->x += slot == SLOT_RIGHT ? 2 : slot == SLOT_LEFT ? -2 : 0; }
}

static void prv_place_slot(int slot) {
  prv_place_text(slot);
#ifdef HAS_SECOND_LINES
  if (prv_second_shows(slot)) { return; }   // (prv_place_pair did)
#endif
  if (prv_added_line(slot)) { prv_place_added_line(slot, &s_slot[slot]); }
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

// The height of a line of text: its capitals', or its icons'
static fixed_t prv_line_height(int role, bool icon) { return icon ? prv_em(role) * 8 / 5 : prv_cap_height(role); }

typedef struct { fixed_t cx, cy, left, top, right, bottom; } SlotBox;   // the middle, and distances from it
static SlotBox s_box[SLOT_COUNT];

// The room a position takes at 100%, for the widest thing it can say (so its size doesn't change
// with the time). False if it's empty.
static bool prv_text_box(int slot, SlotBox *box) {
  const SlotLayout *l = &s_slot[slot];
  const char *shows = prv_slot_shows(slot);
  box->cx = INT_TO_FIXED(l->x);
#ifdef HAS_SECOND_LINES
  if (prv_second_shows(slot)) {
    fixed_t width = 0;
    bool icon = false;
    for (int i = 0; i < 2; i++) {
      const PairLine *line = &s_pair[slot == SLOT_BOTTOM][i];
      char text[TEXT_MAX];
      prv_pair_text(slot, i, -1, text);
      icon = icon || prv_has_icon(text);
      width = prv_max(width, prv_pair_width(slot, i, line->role) * line->pct / 100);
    }
    if (prv_added_line(slot)) { width = prv_max(width, INT_TO_FIXED(layout.battery_line)); }
    if (width > INT_TO_FIXED(bounds.size.w)) { width = INT_TO_FIXED(bounds.size.w); }
    int step = s_pair_step[slot == SLOT_BOTTOM];
    box->cy = prv_cap_middle(ROLE_DATE, l->date_y - step / 2, false) + INT_TO_FIXED(step) / 2;
    box->left = box->right = width / 2;
    box->top = box->bottom = (prv_line_height(ROLE_DATE, icon) + INT_TO_FIXED(step)) / 2;
    return true;
  }
#endif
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
  if (prv_shows_line(slot)) {
    const LineFit *line = &s_line[slot];
    char text[TEXT_MAX];
    prv_line_text(slot, prv_slot_shows(slot), true, text);
    bool icon = prv_has_icon(text);
    char *second = prv_split_line(text, line->split);
    fixed_t width = prv_text_width(line->role, text);
    if (second) { width = prv_max(width, prv_text_width(line->role, second)); }
    if (width > INT_TO_FIXED(line->room) * 100 / line->pct) { width = INT_TO_FIXED(line->room) * 100 / line->pct; }
    box->cy = prv_cap_middle(line->role, l->date_y, false);
    box->left = box->right = width / 2;
    box->top = box->bottom = (prv_line_height(line->role, icon) + INT_TO_FIXED(line->step)) / 2;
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

#endif

#ifdef HAS_FCTX
static bool prv_slot_box(int slot, SlotBox *box) {
  if (!prv_text_box(slot, box)) { return false; }
#ifdef HAS_SECOND_LINES
  if (prv_second_shows(slot)) { return true; }
#endif
  if (prv_side_line(slot)) {   // it grows from the line, which stays level with the tick
    fixed_t top = box->cy - box->top, bottom = box->cy + box->bottom;
    box->cy = INT_TO_FIXED(s_slot[slot].line_y + 1);
    box->top = prv_max(FIX1, box->cy - top);
    box->bottom = prv_max(FIX1, bottom - box->cy);
    box->left = box->right = prv_max(box->left, INT_TO_FIXED(layout.battery_line) / 2);
  } else if (prv_added_line(slot)) {
    box->left = box->right = prv_max(box->left, INT_TO_FIXED(layout.battery_line) / 2);
    box->bottom = prv_max(box->bottom, INT_TO_FIXED(s_slot[slot].line_y + 2) - box->cy);
  }
  return true;
}
#endif

// The 144px wide watches have an icon either side of the bottom position. When it shows a logo too wide
// to go between them, they move up out of its way.
static int s_icon_raise;   // px
#define ICON_RAISE_MAX 16
static void prv_place_icons(void) {
  s_icon_raise = 0;
  if (layout.icon_alone_x || !settings.ShowBTQTIcons || !prv_shows_logo(SLOT_BOTTOM)) { return; }
  const SlotLayout *l = &s_slot[SLOT_BOTTOM];
  char text[TEXT_MAX];
  prv_logo_text(text);
  int width = 0, size = 100;
#ifdef HAS_FCTX
  size = settings.SlotSize[SLOT_BOTTOM];
  if (prv_slot_uses_fctx(SLOT_BOTTOM)) {
    char *line2 = prv_wrap_logo(text);
    fixed_t wide = prv_text_width(ROLE_LOGO, text);
    if (line2) { wide = prv_max(wide, prv_text_width(ROLE_LOGO, line2)); }
    width = FIXED_TO_INT(wide * size / 100);
  }
#endif
#ifdef HAS_BITMAP_TEXT
  if (!width) {
    width = graphics_text_layout_get_content_size(text, s_bitmap_font[ROLE_LOGO], GRect(0, 0, prv_logo_width(SLOT_BOTTOM, text), 40),
                                                  GTextOverflowModeWordWrap, GTextAlignmentCenter).w;
  }
#endif
  int left = l->x - (layout.bt_x + 5), right = layout.qt_x - 8 - l->x;   // to the edges of the icons
  if (width / 2 <= (left < right ? left : right) - 4) { return; }
  // the logo's top (its capitals are up to 78% of its size)
  int top = FIXED_TO_INT(prv_cap_middle(ROLE_LOGO, l->logo_y, false) - prv_em(ROLE_LOGO) * 39 / 100 * size / 100);
  int raise = layout.qt_y + 17 - top;
  s_icon_raise = raise < 0 ? 0 : raise > ICON_RAISE_MAX ? ICON_RAISE_MAX : raise;
}

#ifdef HAS_FCTX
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
  if (settings.ShowBTQTIcons && (prv_hits_icon(layout.bt_x, layout.bt_y - s_icon_raise, l, t, r, b) ||
                                 prv_hits_icon(layout.qt_x, layout.qt_y - s_icon_raise, l, t, r, b))) { return false; }
  return true;
}

// The size each position is drawn at: what was asked for, or, past 100%, the biggest that fits
// (moving it a little towards or away from the middle if that helps). At 100% nothing moves.
#define FIT_STEP 5
#define FIT_MOVE_MAX 16
static void prv_fit_slot(int slot) {
  SlotFit *fit = &s_fit[slot];
  int wanted = settings.SlotSize[slot];
  int most = prv_shows_line(slot) && !prv_second_shows(slot) ? s_line[slot].pct : 100;   // (a long line may already be smaller)
  *fit = (SlotFit) { .pct = wanted < most ? wanted : most };
  if (!s_ffont || !prv_slot_box(slot, &s_box[slot]) || wanted <= 100 || most < 100) { return; }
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
  prv_place_icons();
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
  int line_pct;   // a second line's (or its first's) own size, on top of the position's
  FContext fctx;
#endif
} TextDraw;

// One piece of text of the position being drawn, centred on x. y is the layout table's.
static void prv_draw_text(TextDraw *d, int role, const char *text, int x, int y, bool from_middle, GColor colour) {
#ifdef HAS_FCTX
  if (d->use_fctx) {
    const SlotFit *fit = &s_fit[d->slot];
    const SlotBox *box = &s_box[d->slot];
    fixed_t em = prv_em(role) * fit->pct / 100 * d->line_pct / 100;
    fixed_t dx = INT_TO_FIXED(x) - box->cx, dy = prv_cap_middle(role, y, from_middle) - box->cy;
    fctx_set_fill_color(&d->fctx, colour);
    fctx_set_scale(&d->fctx, FPoint(s_ffont->units_per_em, -s_ffont->units_per_em), FPoint(em, em));
    FPoint middle = FPoint(box->cx + INT_TO_FIXED(fit->dx) + dx * fit->pct / 100,
                                     box->cy + INT_TO_FIXED(fit->dy) + dy * fit->pct / 100);
    // the space each icon has after it isn't wanted at the end (a moon has none)
    size_t length = strlen(text);
    if (length >= 3 && (uint8_t)text[length - 3] == 0xEF &&
        !((uint8_t)text[length - 2] == 0x82 && (uint8_t)text[length - 1] >= 0x95 && (uint8_t)text[length - 1] <= 0xB0)) {
      middle.x += em * 157 / 1000;
    }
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
#ifdef HAS_LINES
  if (s_weather_font && prv_has_icon(text)) {
    char piece[TEXT_MAX];
    bool icon;
    box.origin.x = x - prv_pieces_width(text, role) / 2;
    int icon_y = y + (BITMAP_CAP_MIDDLE[0][role] - ICON_MIDDLE) / 2;
    while (*text) {
      text = prv_next_piece(text, piece, &icon);
      GRect at = GRect(box.origin.x, icon ? icon_y : box.origin.y, 144, 40);
      graphics_draw_text(d->ctx, piece, icon ? s_weather_font : s_bitmap_font[role], at, GTextOverflowModeWordWrap, GTextAlignmentLeft, NULL);
      box.origin.x += prv_piece_width(piece, icon, !*text, role);
    }
    return;
  }
#endif
  graphics_draw_text(d->ctx, text, s_bitmap_font[role], box, GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
#endif
}

#ifdef HAS_LINES
// Removes characters from the end (whole ones, and spaces left there) until it fits
static void prv_cut_text(int slot, int role, int room, char *text) {
  int length = strlen(text);
  while (length > 0 && FIXED_TO_INT(prv_width(slot, role, text)) > room) {
    do { length--; } while (length > 0 && ((uint8_t)text[length] & 0xC0) == 0x80);
    while (length > 0 && text[length - 1] == ' ') { length--; }
    text[length] = '\0';
  }
}

#ifdef HAS_SECOND_LINES
static void prv_draw_pair(TextDraw *d) {
  for (int i = 0; i < 2; i++) {
    const PairLine *line = &s_pair[d->slot == SLOT_BOTTOM][i];
    char text[TEXT_MAX];
    prv_pair_text(d->slot, i, -1, text);
    prv_cut_text(d->slot, line->role, line->room * 100 / line->pct, text);
    bool am_pm = strcmp(prv_pair_shows(d->slot, i), "ap") == 0;
    d->line_pct = line->pct;
    int own = i ? SECOND_COLOUR(d->slot) : d->slot;
    prv_draw_text(d, line->role, text, s_slot[d->slot].x, line->y, false,
                  am_pm ? SLOT_COLOUR(own, HourDigitsColor, BWHourDigitsColor) : SLOT_COLOUR(own, DateColor, BWDateColor));
  }
  d->line_pct = 100;
}
#endif

static void prv_draw_line(TextDraw *d) {
  const LineFit *line = &s_line[d->slot];
  const SlotLayout *l = &s_slot[d->slot];
  GColor colour = SLOT_COLOUR(d->slot, DateColor, BWDateColor);
  char text[TEXT_MAX];
  prv_line_text(d->slot, prv_slot_shows(d->slot), false, text);
  char *second = prv_split_line(text, line->split);
  int y = second ? l->date_y - line->step / 2 : l->date_y, room = line->room * 100 / line->pct;
  if (second) {
    prv_cut_text(d->slot, line->role, room, second);
    prv_draw_text(d, line->role, second, l->x, y + line->step, false, colour);
  }
  prv_cut_text(d->slot, line->role, room, text);
  prv_draw_text(d, line->role, text, l->x, y, false, colour);
}
#endif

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
  graphics_context_set_fill_color(d->ctx, PBL_IF_COLOR_ELSE(settings.LineColourOn ? settings.LineColour : settings.BatteryLineColor,
                                                             settings.BWMinHandBatLineColor));
  graphics_fill_rect(d->ctx, GRect(x - width / 2, y, width, 2), 1, GCornersBottom);
}

static void prv_draw_slot(TextDraw *d, int percent) {
  const SlotLayout *l = &s_slot[d->slot];
  const char *shows = prv_slot_shows(d->slot);
  char text[TEXT_MAX];

#ifdef HAS_SECOND_LINES
  if (prv_second_shows(d->slot)) {
    prv_draw_pair(d);
    return;
  }
#endif
#ifdef HAS_LINES
  if (prv_shows_line(d->slot)) {
    prv_draw_line(d);
    return;
  }
#endif
  if (strcmp(shows, "hr") == 0) {
    prv_digits_text(text);
    prv_draw_text(d, ROLE_DIGITS, text, l->x, l->digits_y, true, SLOT_COLOUR(d->slot, HourDigitsColor, BWHourDigitsColor));

  } else if (strcmp(shows, "ap") == 0 && !clock_is_24h_style()) {
    strftime(text, sizeof(text), "%p", &s_now);
    prv_draw_text(d, ROLE_BATTERY, text, l->x, l->ampm_y, true, SLOT_COLOUR(d->slot, HourDigitsColor, BWHourDigitsColor));

  } else if (strcmp(shows, "dt") == 0 && settings.DateFormat[d->slot] != DATE_WEEKDAY_DAY) {
    prv_date_text(settings.DateFormat[d->slot], s_short_month[d->slot], s_now.tm_wday, s_now.tm_mon, s_now.tm_mday, prv_iso_week(&s_now), text);
    prv_draw_text(d, s_date_role[d->slot], text, l->x, l->date_y, false, SLOT_COLOUR(d->slot, DateColor, BWDateColor));

  } else if (strcmp(shows, "dt") == 0) {
    prv_weekday_text(s_now.tm_wday, text);
    prv_draw_text(d, ROLE_DATE, text, prv_date_x(l, false), l->date_y, false, SLOT_COLOUR(d->slot, DateColor, BWDateColor));
    snprintf(text, sizeof(text), "%d", s_now.tm_mday);
    prv_draw_text(d, ROLE_DATE, text, prv_date_x(l, true), l->date_y, false, SLOT_COLOUR(d->slot, DateColor, BWDateColor));

  } else {
    if (prv_shows_battery(d->slot) && settings.EnableBattery) {
      snprintf(text, sizeof(text), "%d", percent);
      prv_draw_text(d, ROLE_BATTERY, text, l->x, settings.EnableBatteryLine ? l->battery_y : l->battery_alone_y, false,
                    SLOT_COLOUR(d->slot, DateColor, BWDateColor));
    }
    if (prv_shows_logo(d->slot)) {
      prv_logo_text(text);
#ifdef HAS_FCTX
      char *line2 = d->use_fctx ? prv_wrap_logo(text) : NULL;   // (graphics_draw_text wraps by itself)
      if (line2) {
        prv_draw_text(d, ROLE_LOGO, line2, l->x, l->logo_y + layout.text_size[ROLE_LOGO] + 2, false, SLOT_COLOUR(d->slot, DateColor, BWDateColor));
      }
#endif
      prv_draw_text(d, ROLE_LOGO, text, l->x, l->logo_y, false, SLOT_COLOUR(d->slot, DateColor, BWDateColor));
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
    d.line_pct = 100;
#endif
    prv_draw_slot(&d, percent);
    if (prv_added_line(d.slot)) { prv_draw_battery_line(&d, percent); }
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
  if (lost) { prv_draw_icon(ctx, "z", alone ? layout.icon_alone_x : layout.bt_x, layout.bt_y - s_icon_raise); }
  if (quiet) { prv_draw_icon(ctx, "\U0000E061", alone ? layout.icon_alone_x : layout.qt_x, layout.qt_y - s_icon_raise); }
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

#ifdef HAS_LINES
// ---------------------------------------------------------------------------------------------
// Weather
// ---------------------------------------------------------------------------------------------

static void prv_show_weather_state(void) {
  prv_update_layout();
  layer_mark_dirty(s_text_layer);
}

static void prv_refresh_shown(void *context) {
  s_refresh_min_timer = NULL;
  prv_show_weather_state();
}

static void prv_refresh_give_up(void *context) {
  s_refresh_timeout_timer = NULL;
  s_awaiting_weather = false;
  prv_show_weather_state();
}

static void prv_refresh_done(void) {   // an answer: the icon goes once it's had its second
  s_awaiting_weather = false;
  if (s_refresh_timeout_timer) { app_timer_cancel(s_refresh_timeout_timer); }
  s_refresh_timeout_timer = NULL;
}

static void prv_refresh_start(void) {
  if (!prv_any_shows(prv_needs_weather)) { return; }
  prv_refresh_done();
  s_awaiting_weather = true;
  s_refresh_timeout_timer = app_timer_register(REFRESH_TIMEOUT_MS, prv_refresh_give_up, NULL);
  if (s_refresh_min_timer) { app_timer_cancel(s_refresh_min_timer); }
  s_refresh_min_timer = app_timer_register(REFRESH_MIN_MS, prv_refresh_shown, NULL);
  prv_show_weather_state();
}

// Asks the phone for the weather, or for just the sun and moon if that's all a position shows. True if
// the request went.
static bool prv_request_weather(void) {
  if (!connection_service_peek_pebble_app_connection() || !messages_request(0, 0)) { return false; }
  prv_refresh_start();
  return true;
}

// Once it's due, and not again for a while if there's no answer
#define ASK_AGAIN    (10 * SECONDS_PER_MINUTE)
#define SUN_INTERVAL (6 * SECONDS_PER_HOUR)
static void prv_ask_for_weather(void) {
  static time_t asked;
  bool weather = prv_any_shows(prv_needs_weather);
  if (!weather && !prv_any_shows(prv_needs_sun)) { return; }
  time_t now = time(NULL);
  int32_t age = now - (weather ? s_readings.weather_time : s_readings.sun_time);
  // (30 seconds early, or an answer that took a moment would put every update a minute later)
  if (age >= 0 && age < (weather ? settings.WeatherMinutes * SECONDS_PER_MINUTE : SUN_INTERVAL) - 30) { return; }
  if (asked && now >= asked && now - asked < ASK_AGAIN) { return; }
  if (prv_request_weather()) { asked = now; }
}

// Two shakes within two seconds ask for weather, at most once a minute. (Taps closer together than the
// minimum are one flick of the wrist registering twice.) As Tangent.
#define DOUBLE_SHAKE_MS  2000
#define SHAKE_MIN_GAP_MS 400
static void prv_shake(AccelAxisType axis, int32_t direction) {
  static int64_t first;   // 0: no first shake waiting for its second
  static time_t asked;
  time_t now;
  uint16_t ms;
  time_ms(&now, &ms);
  int64_t at = (int64_t)now * 1000 + ms, gap = at - first;
  if (first && gap >= 0 && gap < SHAKE_MIN_GAP_MS) { return; }
  if (!first || gap < 0 || gap > DOUBLE_SHAKE_MS) {
    first = at;
    return;
  }
  first = 0;
  if (asked && now >= asked && now - asked < SECONDS_PER_MINUTE) { return; }
  if (prv_request_weather()) { asked = now; }
}

// Shakes are only listened for while they'd do something
static void prv_listen_for_shakes(void) {
  static bool listening;
  bool wanted = settings.ShakeWeather && prv_any_shows(prv_needs_weather);
  if (wanted == listening) { return; }
  listening = wanted;
  if (wanted) { accel_tap_service_subscribe(prv_shake); } else { accel_tap_service_unsubscribe(); }
}
#endif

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

#ifdef HAS_LINES
// The second time zone's offset and the Pebble app's complications come in messages of their own.
// True if this was one.
static bool prv_readings_received(DictionaryIterator *iter) {
  const uint32_t keys[APP_TEXT_COUNT] = { MESSAGE_KEY_AppText1, MESSAGE_KEY_AppText2, MESSAGE_KEY_AppText3,
                                          MESSAGE_KEY_AppText4, MESSAGE_KEY_AppText5 };
  bool any = false;
  for (int i = 0; i < APP_TEXT_COUNT; i++) {
    Tuple *t = dict_find(iter, keys[i]);
    if (!t || t->type != TUPLE_CSTRING) { continue; }
    messages_tuple_text(t, s_readings.app[i], sizeof(s_readings.app[i]));
    any = true;
  }
  Tuple *offset_t = dict_find(iter, MESSAGE_KEY_TZOffset);
  if (offset_t) {
    s_readings.tz_offset = messages_tuple_int(offset_t);
    any = true;
  }
  Tuple *moon_t = dict_find(iter, MESSAGE_KEY_MoonPhase);   // always with sunrise and sunset
  if (moon_t) {
    s_readings.moon = messages_tuple_int(moon_t);
    s_readings.sunrise = prv_int(iter, MESSAGE_KEY_Sunrise, -1, -1, 24 * 60);
    s_readings.sunset = prv_int(iter, MESSAGE_KEY_Sunset, -1, -1, 24 * 60);
    s_readings.sun_time = time(NULL);
    any = true;
  }
  Tuple *temp_t = dict_find(iter, MESSAGE_KEY_WeatherTemp), *high_low_t = dict_find(iter, MESSAGE_KEY_WeatherHighLow);
  if (temp_t && high_low_t) {
    messages_tuple_text(temp_t, s_readings.temp, sizeof(s_readings.temp));
    messages_tuple_text(high_low_t, s_readings.high_low, sizeof(s_readings.high_low));
    s_readings.icon = prv_int(iter, MESSAGE_KEY_WeatherIcon, 0, 0, 255);
    s_readings.forecast_icon = prv_int(iter, MESSAGE_KEY_WeatherForecastIcon, 0, 0, 255);
    s_readings.weather_time = time(NULL);
    prv_refresh_done();
    any = true;
  }
  Tuple *refreshing_t = dict_find(iter, MESSAGE_KEY_WeatherRefreshing);   // the phone is fetching it, or couldn't
  if (refreshing_t) {
    if (messages_tuple_int(refreshing_t)) { prv_refresh_start(); } else { prv_refresh_done(); }
    any = true;
  }
  if (!any) { return false; }
  persist_write_data(READINGS_KEY, &s_readings, sizeof(s_readings));
  prv_update_layout();
  layer_mark_dirty(s_text_layer);
  return true;
}
#endif

static void prv_inbox_received_handler(DictionaryIterator *iter, void *context) {
#ifdef HAS_LINES
  if (prv_readings_received(iter)) { return; }
#endif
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

#ifdef HAS_LINES
  Tuple *label_t = dict_find(iter, MESSAGE_KEY_TZLabel);
  if (label_t) { messages_tuple_text(label_t, settings.TZLabel, sizeof(settings.TZLabel)); }
  prv_get_bool(iter, MESSAGE_KEY_TZShowAMPM, &settings.TZShowAMPM);
  settings.StepSeparator = prv_int(iter, MESSAGE_KEY_StepSeparator, settings.StepSeparator, 0, 3);
  settings.WeatherMinutes = prv_int(iter, MESSAGE_KEY_UpSlider, settings.WeatherMinutes, 15, 120);
  prv_get_bool(iter, MESSAGE_KEY_ShakeToRefreshWeather, &settings.ShakeWeather);
#ifdef HAS_SECOND_LINES
  prv_get_code(iter, MESSAGE_KEY_PosTop2, settings.Second[0]);
  prv_get_code(iter, MESSAGE_KEY_PosBottom2, settings.Second[1]);
  settings.SecondDate[0] = prv_int(iter, MESSAGE_KEY_DateTop2, settings.SecondDate[0], 0, DATE_LAST);
  settings.SecondDate[1] = prv_int(iter, MESSAGE_KEY_DateBottom2, settings.SecondDate[1], 0, DATE_LAST);
#endif
#endif

  prv_get_bool(iter, MESSAGE_KEY_ForegroundShape, &settings.ForegroundShape);
  prv_get_bool(iter, MESSAGE_KEY_DigitalHour, &settings.DigitalHour);
  prv_get_bool(iter, MESSAGE_KEY_AddZero12h, &settings.AddZero12h);
  prv_get_bool(iter, MESSAGE_KEY_RemoveZero24h, &settings.RemoveZero24h);
  prv_get_bool(iter, MESSAGE_KEY_EnableBattery, &settings.EnableBattery);
  prv_get_bool(iter, MESSAGE_KEY_EnableBatteryLine, &settings.EnableBatteryLine);
  settings.BatteryLineAt = prv_int(iter, MESSAGE_KEY_BatteryLineAt, settings.BatteryLineAt, 0, 4);
  prv_get_bool(iter, MESSAGE_KEY_showMajorTick, &settings.showMajorTick);
  prv_get_bool(iter, MESSAGE_KEY_showMinorTick, &settings.showMinorTick);
  int ticks = prv_int(iter, MESSAGE_KEY_MinorTickCount, settings.MinorTickCount, 0, 60);
  settings.MinorTickCount = ticks == 24 || ticks == 48 ? ticks : 60;
  Tuple *logo_t = dict_find(iter, MESSAGE_KEY_LogoText);
  if (logo_t) { messages_tuple_text(logo_t, settings.Logo, sizeof(settings.Logo)); }
  if (!settings.Logo[0]) { strcpy(settings.Logo, "monologue"); }   // left blank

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
  const uint32_t own_on_keys[6] = { MESSAGE_KEY_OwnColourTop, MESSAGE_KEY_OwnColourRight, MESSAGE_KEY_OwnColourBottom,
                                    MESSAGE_KEY_OwnColourLeft, MESSAGE_KEY_OwnColourTop2, MESSAGE_KEY_OwnColourBottom2 };
  const uint32_t own_keys[6] = { MESSAGE_KEY_ColourTop, MESSAGE_KEY_ColourRight, MESSAGE_KEY_ColourBottom,
                                 MESSAGE_KEY_ColourLeft, MESSAGE_KEY_ColourTop2, MESSAGE_KEY_ColourBottom2 };
  for (int i = 0; i < 6; i++) {
    prv_get_bool(iter, own_on_keys[i], &settings.OwnColourOn[i]);
    prv_get_colour(iter, own_keys[i], &settings.OwnColour[i]);
  }
  prv_get_bool(iter, MESSAGE_KEY_OwnColourLine, &settings.LineColourOn);
  prv_get_colour(iter, MESSAGE_KEY_ColourLine, &settings.LineColour);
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
#ifdef HAS_LINES
  prv_read_steps();
  prv_listen_for_shakes();
#endif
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
  if (units_changed & DAY_UNIT) { prv_update_layout(); }   // (a date over a battery line is centred by its width)
#ifdef HAS_LINES
  if (prv_any_line()) {
    prv_read_steps();
    prv_update_layout();   // (a complication's time can turn into a date, and weather gets old)
    prv_ask_for_weather();
  }
#endif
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
#ifdef HAS_LINES
  prv_read_steps();
#endif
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
#ifdef HAS_LINES
  prv_listen_for_shakes();
#endif
}

static void prv_window_unload(Window *window) {
  connection_service_unsubscribe();
  tick_timer_service_unsubscribe();
#ifdef HAS_LINES
  accel_tap_service_unsubscribe();
  if (s_refresh_min_timer) { app_timer_cancel(s_refresh_min_timer); }
  s_refresh_min_timer = NULL;
  prv_refresh_done();
#endif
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
#ifdef HAS_LINES
  prv_load_readings();
#endif
  prv_load_settings();

  s_window = window_create();
  window_set_window_handlers(s_window, (WindowHandlers) {
    .load = prv_window_load,
    .unload = prv_window_unload,
  });
  window_stack_push(s_window, true);

  app_message_register_inbox_received(prv_inbox_received_handler);
  // Inbox: the biggest settings message is ~750 bytes (~570 on black & white watches).
  // Outbox: the watch only ever asks for weather.
  messages_open(PBL_IF_COLOR_ELSE(1024, 768), MESSAGES_OUTBOX_INT32S(1));
}

static void prv_deinit(void) {
  window_destroy(s_window);
}

int main(void) {
  prv_init();
  app_event_loop();
  prv_deinit();
}
