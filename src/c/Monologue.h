#pragma once
#include <pebble.h>

// 125 was used up to 2.1, and 126 by 2.3.0 (127-129 are left alone in case a version used them)
#define SETTINGS_KEY 300
#define OLD_SETTINGS_KEY 125
#define OLD_SETTINGS_SIZE 101  // what 2.1 saved: this struct up to ForegroundShape
#define V23_SETTINGS_KEY 126
#define V23_SETTINGS_SIZE 105  // what 2.3.0 saved: the same, with the number of minor ticks ("60", "48" or "24",
#define V23_TICKS_AT 16        // 4 bytes) in the middle, after the four positions
#define PHONE_LOST_KEY 301   // when the phone went away (0 = it's here), for the reconnect buzz
#define READINGS_KEY 302     // what the phone last sent for the time zone and the Pebble app's complications

#define FONT_CONTHRAX 1      // settings.Font (1 was the only value before 3.0.0)
#define FONT_JOHNSTON 2

// Date formats, as Tangent's
#define DATE_WEEKDAY_DAY 0     // WED 30
#define DATE_MONTH_DAY 1       // SEP 30
#define DATE_DAY_MONTH 2       // 30 SEP
#define DATE_DAY 3             // 9
#define DATE_DAY2 4            // 09
#define DATE_WEEK 5            // WK 40, KW 40... (ISO: weeks start on Monday, week 1 has the first Thursday)
#define DATE_WEEKDAY 6         // WED
#define DATE_MONTH 7           // SEP
#define DATE_LAST DATE_MONTH

// Saved whole under SETTINGS_KEY. Only ever ADD fields at the end (and fill them in for older
// saves in prv_load_settings): removing or moving one would mix up everyone's saved settings.
// That's why a few fields nothing uses any more are still here, marked "unused".
typedef struct ClaySettings {
  char PosLeft[4];              // what each position shows: "hr" time digits, "ap" AM/PM, "dt" date,
  char PosRight[4];             // "lo" battery and logo, "ba" battery, "lg" logo, "em" empty. Since 3.2.0
                                // (not aplite): "st" steps, "tz" second time zone, "p1" - "p5" the
                                // Pebble app's complications. Since 3.5.0: "we" weather now, "hl"
                                // today's high and low, "fc" its forecast and them, "sn" the next
                                // sunrise or sunset, "ss" both, "mo" the moon
  char PosTop[4];
  char PosBottom[4];
  bool EnableDate;              // unused since 3.0.0 (now a position showing it, or not)
  bool EnableBattery;
  bool EnableBatteryLine;
  bool EnableLogo;              // unused since 3.0.0 (the same)
  char LogoText[18];            // (until 3.4.1: since then it's Logo, below)
  bool VibeOn;                  // unused since 3.0.0 (now VibeMode)
  bool AddZero12h;
  bool RemoveZero24h;
  bool showlocalAMPM;           // unused
  bool showMinorTick;
  bool showMajorTick;
  bool DigitalHour;
  int Font;
  int CentreSize;
  int InnerCentreSize;
  int HandThickness;
  int BackSize;
  int BackLen;
  char BWThemeSelect[4];        // unused since 3.0.0: themes are on the phone (src/pkjs/themes.js)
  char ThemeSelect[4];          // unused since 3.0.0
  GColor BackgroundColor1;
  GColor MinuteHandShadowColor;
  GColor TextColor1;            // unused
  GColor MinorTickColor;
  GColor TextColor3;            // unused
  GColor MajorTickColor;
  GColor DateColor;
  GColor BWDateColor;
  GColor HourDigitsColor;
  GColor HoursHandBorderColor;  // unused
  GColor MinutesHandColor;
  GColor MinutesHandBorderColor;// unused
  GColor SecondsHandColor;      // unused
  GColor BatteryLineColor;
  GColor BWBackgroundColor1;
  GColor BWMinuteHandShadowColor;
  GColor BWMinHandBatLineColor;
  GColor BWHourDigitsColor;
  GColor BWMajorTickColor;
  GColor BTQTColor;
  GColor BWBTQTColor;
  bool BWShadowOn;
  bool ShadowOn;
  bool ForegroundShape;         // true = round dial, false = rectangular (rectangular watches only)
  // ---- added in 3.0.0 ----
  uint8_t SlotSize[4];          // each position's size in percent: top, right, bottom, left
  char VibeMode[4];             // disconnect buzz: "0" respects Quiet Time, "1" always, "2" never
  bool ReconnectBuzz;
  bool ShowBTQTIcons;
  uint8_t MinorTickCount;       // 60 (one a minute), 48 or 24 (every 15 or 30 minutes, for an hour hand)
  uint8_t DateFormat[4];        // each position's date (DATE_...): top, right, bottom, left
  char DateLanguage[6];         // "auto" (the watch's), or a locale: "fr_FR"
  // ---- added in 3.1.0 ----
  uint8_t BackgroundStyle;      // 0 flat, or a pattern (backgrounds.c). Colour watches only
  GColor PicColor[4];           // the pattern's colours
  // ---- added in 3.2.0 ----
  char TZLabel[8];              // up to three letters before the second time zone's time, or none
  bool TZShowAMPM;              // (with a 12-hour clock) since 3.7.1 after sunrise, sunset and complications' times too
  uint8_t StepSeparator;        // steps' thousands: 0 by the date language, 1 ",", 2 ".", 3 none
  // ---- added in 3.3.0 (emery and gabbro only) ----
  char Second[2][4];            // the top and bottom positions' second lines: "em" (or "") none, or "st",
                                // "tz", "p1" - "p5", "dt", "ba", "ap" or the weather as above
  uint8_t SecondDate[2];        // and their dates' formats
  // ---- added in 3.4.0 (colour watches only) ----
  bool OwnColourOn[6];          // draw its text in its own colour, not the theme's: the top, right, bottom and
  GColor OwnColour[6];          // left positions, then the top and bottom ones' second lines
  // ---- added in 3.4.1 (colour watches only) ----
  bool LineColourOn;            // the battery line too, wherever it is
  GColor LineColour;
  // ---- added in 3.4.2 ----
  char Logo[36];                // up to 17 letters, which can take two bytes each
  // ---- added in 3.5.0 (not aplite) ----
  uint8_t WeatherMinutes;       // between updates
  bool ShakeWeather;            // a double shake asks for new weather
  // ---- added in 3.6.0 ----
  uint8_t BatteryLineAt;        // a battery line under what's in the top position (1) or the bottom one (2),
                                // or between its two lines; since 3.7.0, or the right (3) or left one (4); 0 none
} __attribute__((__packed__)) ClaySettings;

// Kept apart from the settings: the phone sends these by themselves, whenever they change. (Add new ones
// at the end.)
#define APP_TEXT_COUNT 5
#define TZ_UNKNOWN 99999
typedef struct {
  char app[APP_TEXT_COUNT][16];   // the Pebble app's complications 1 - 5 as text, "" for nothing. A time
                                  // is "\x01" and its seconds since 1970, to show in the watch's clock style
  int32_t tz_offset;              // the second time zone's seconds from UTC, or TZ_UNKNOWN
  // ---- added in 3.5.0 ----
  char temp[6];                   // now, in the unit chosen (no degree sign)
  char high_low[20];              // today's: "16° / 9°"
  uint8_t icon, forecast_icon;    // now's and today's, in Weather.c's table
  uint8_t moon;                   // 0 - 27, 0 the new moon
  int16_t sunrise, sunset;        // minutes after midnight, or -1
  int32_t weather_time, sun_time; // when each last came, 0 never
} Readings;
