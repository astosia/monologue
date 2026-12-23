#pragma once
#include <pebble.h>

// Where everything goes, per watch. The settings page's preview has the same numbers
// (LAYOUTS in src/pkjs/modifications.js): change both together.

enum { SLOT_TOP, SLOT_RIGHT, SLOT_BOTTOM, SLOT_LEFT, SLOT_COUNT };

// One position, at 100% size. x is the position's centre. The y values are what the drawing calls
// take: on colour watches fctx's anchors (digits and AM/PM by their middle, the rest by their
// top), on black & white watches the top of the text box.
typedef struct {
  int16_t x;
  int16_t digits_y, ampm_y;
  int16_t battery_y;         // the battery value with the battery line on,
  int16_t battery_alone_y;   // and with it off
  int16_t line_y;            // the battery line's top (it's 2px thick)
  int16_t logo_y;
  int16_t weekday_x, day_x, date_y;
} SlotLayout;

enum { ROLE_DIGITS, ROLE_BATTERY, ROLE_DATE, ROLE_LOGO, ROLE_COUNT };   // (AM/PM is ROLE_BATTERY)

typedef struct {
  SlotLayout slot[SLOT_COUNT];
  int16_t text_size[ROLE_COUNT];   // pixels: digits, battery and AM/PM, date, logo
  int16_t battery_line;            // its width at 100% charge
  int16_t logo_wrap;               // a logo longer than this goes onto a second line at a space
  int16_t bt_y, qt_y;              // the icons' box tops
  int16_t icon_alone_x;            // an icon's centre when it's the only one,
  int16_t bt_x, qt_x;              // and when both show
  int16_t hand_inset;              // minute hand: this far short of the edge (round dial)
  // rectangular dial (rectangular watches): half sizes of the rounded boxes the ticks start at
  int16_t dial_corner;
  int16_t major_w, major_h, minor_w, minor_h;
  // default hand sizes (the settings page has the same defaults, per watch)
  int16_t centre, inner_centre, back_len;
} Layout;

#if defined(PBL_PLATFORM_EMERY)
static const Layout layout = {
  .slot = {
  //    x  digits ampm  batt alone line logo  wday day  date
    { 100,  57,  57,  52,  58,  66,  70,  88, 121,  57 },   // top
    { 150, 114, 114, 100, 106, 114, 118, 142, 175, 110 },   // right
    { 100, 171, 171, 157, 163, 172, 176,  88, 121, 164 },   // bottom
    {  50, 114, 114, 100, 106, 114, 118,  37,  70, 110 },   // left
  },
  .text_size = { 36, 14, 12, 10 }, .battery_line = 63, .logo_wrap = 8,
  .bt_y = 139, .qt_y = 138, .icon_alone_x = 100, .bt_x = 86, .qt_x = 114,
  .hand_inset = 1, .dial_corner = 20, .major_w = 86, .major_h = 100, .minor_w = 90, .minor_h = 104,
  .centre = 9, .inner_centre = 2, .back_len = 28,
};
#elif defined(PBL_PLATFORM_GABBRO)
static const Layout layout = {
  .slot = {
    { 130,  65,  65,  52,  58,  66,  71, 118, 151,  65 },   // top
    { 195, 130, 130, 116, 122, 130, 134, 172, 205, 126 },   // right
    { 130, 195, 195, 180, 186, 195, 200, 118, 151, 189 },   // bottom
    {  65, 130, 130, 116, 122, 130, 134,  60,  93, 126 },   // left
  },
  .text_size = { 46, 14, 12, 10 }, .battery_line = 63, .logo_wrap = 18,
  .bt_y = 164, .qt_y = 163, .icon_alone_x = 130, .bt_x = 116, .qt_x = 144,
  .hand_inset = 11,
  .centre = 11, .inner_centre = 3, .back_len = 32,
};
#elif defined(PBL_BW)
static const Layout layout = {
  .slot = {
    {  72,  27,  36,  36,  40,  49,  52,  64,  87,  37 },   // top
    { 108,  69,  78,  71,  75,  84,  87,  98, 121,  79 },   // right
    {  72, 111, 120, 112, 116, 125, 128,  64,  87, 123 },   // bottom
    {  36,  69,  78,  71,  75,  84,  87,  30,  53,  79 },   // left
  },
  .text_size = { 24, 10, 9, 8 }, .battery_line = 51, .logo_wrap = 12,
  .bt_y = 119, .qt_y = 121, .icon_alone_x = 0, .bt_x = 33, .qt_x = 114,   // (either side of the bottom position)
  .hand_inset = 1, .dial_corner = 15, .major_w = 62, .major_h = 72, .minor_w = 66, .minor_h = 76,
  .centre = 7, .inner_centre = 1, .back_len = 22,
};
#elif defined(PBL_ROUND)
static const Layout layout = {
  .slot = {
    {  90,  45,  45,  38,  42,  49,  53,  81, 106,  45 },   // top
    { 135,  90,  90,  79,  83,  90,  94, 119, 144,  87 },   // right
    {  90, 135, 135, 124, 128, 135, 139,  81, 106, 129 },   // bottom
    {  45,  90,  90,  79,  83,  90,  94,  45,  70,  87 },   // left
  },
  .text_size = { 28, 10, 9, 8 }, .battery_line = 51, .logo_wrap = 12,
  .bt_y = 105, .qt_y = 106, .icon_alone_x = 90, .bt_x = 80, .qt_x = 100,
  .hand_inset = 11,
  .centre = 7, .inner_centre = 1, .back_len = 22,
};
#else   // basalt
static const Layout layout = {
  .slot = {
    {  72,  42,  42,  38,  42,  49,  53,  63,  88,  42 },   // top
    { 108,  84,  84,  73,  77,  84,  88,  97, 122,  81 },   // right
    {  72, 126, 126, 115, 119, 126, 129,  63,  88, 125 },   // bottom
    {  36,  84,  84,  73,  77,  84,  88,  30,  55,  81 },   // left
  },
  .text_size = { 24, 10, 9, 8 }, .battery_line = 51, .logo_wrap = 12,
  .bt_y = 119, .qt_y = 121, .icon_alone_x = 0, .bt_x = 33, .qt_x = 114,
  .hand_inset = 1, .dial_corner = 15, .major_w = 62, .major_h = 72, .minor_w = 66, .minor_h = 76,
  .centre = 7, .inner_centre = 1, .back_len = 22,
};
#endif
