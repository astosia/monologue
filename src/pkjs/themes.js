// Monologue's colour themes: the ONLY place their colours are written. Edit one and rebuild, and
// the watch, the settings page's preview, the theme menus and "Load colours from a preset" all
// change together. (Watches already on that theme get the new colours when the face next starts.)
//
// colour (colour watches):                 settings it fills
//   bg      background                       BackgroundColor1
//   shadow  the hand's shadow                MinuteHandShadowColor
//   major   12, 3, 6 and 9 o'clock ticks     MajorTickColor
//   minor   every other tick                 MinorTickColor
//   digits  time digits and AM/PM            HourDigitsColor
//   hand    the hand                         MinutesHandColor
//   text    date, battery value and logo     DateColor
//   line    battery line                     BatteryLineColor
//   icons   Bluetooth and Quiet Time         BTQTColor
// bw (black & white watches): ticks = all ticks; hand = the hand and the battery line.
//
// onBackground: used instead of the chosen colour theme's (Custom colours stay as they are) while a
// background from background_styles.json is on, so everything on top of it can be read. Each
// background says which set it uses ("onTop" in background_styles.json). (The bg
// only shows if the watch can't draw the background.)
//
// Colours are the Pebble palette: 00, 55, AA or FF for each pair. Don't change an id: it's what
// people's saved settings hold. "cu" is always Custom.
module.exports = {
  "colour": [
    { "id": "wh", "name": "White",         "bg": "FFFFFF", "shadow": "AAAAFF", "major": "0055AA", "minor": "AAAAFF", "digits": "0055AA", "hand": "0055AA", "text": "555555", "line": "FF5500", "icons": "555555" },
    { "id": "bl", "name": "Black",         "bg": "000000", "shadow": "555555", "major": "FFFF00", "minor": "555555", "digits": "FFFF00", "hand": "FFFF00", "text": "AA5500", "line": "FFFF00", "icons": "AAAAAA" },
    { "id": "bu", "name": "Blue",          "bg": "0000AA", "shadow": "000055", "major": "FFFF00", "minor": "55AAFF", "digits": "FFFF00", "hand": "FFFF00", "text": "FFFFFF", "line": "FF0000", "icons": "55AAFF" },
    { "id": "pl", "name": "Purple",        "bg": "AA00AA", "shadow": "550055", "major": "FFAAFF", "minor": "550055", "digits": "FFAAFF", "hand": "FFAAFF", "text": "FFAAFF", "line": "550000", "icons": "550055" },
    { "id": "gr", "name": "Black & Green", "bg": "000000", "shadow": "005500", "major": "55FF00", "minor": "005500", "digits": "55FF00", "hand": "55FF00", "text": "00FF00", "line": "FFFFAA", "icons": "005500" }
  ],
  "onBackground": {
    "white": { "bg": "000000", "shadow": "000000", "major": "FFFFFF", "minor": "FFFFFF", "digits": "FFFFFF", "hand": "FFFFFF", "text": "FFFFFF", "line": "FFFFFF", "icons": "FFFFFF" },
    "black": { "bg": "FFFFFF", "shadow": "FFFFFF", "major": "000000", "minor": "000000", "digits": "000000", "hand": "000000", "text": "000000", "line": "000000", "icons": "000000" }
  },
  "bw": [
    { "id": "wh", "name": "White", "bg": "FFFFFF", "shadow": "555555", "ticks": "000000", "digits": "000000", "hand": "000000", "text": "000000", "icons": "000000" },
    { "id": "bl", "name": "Black", "bg": "000000", "shadow": "555555", "ticks": "FFFFFF", "digits": "FFFFFF", "hand": "FFFFFF", "text": "FFFFFF", "icons": "FFFFFF" }
  ]
};
