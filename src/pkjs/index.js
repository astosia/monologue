// Import the Clay package
//var Clay = require('pebble-clay');
var Clay = require('@rebble/clay');
// Load our Clay configuration file
var clayConfig = require('./config');
//var customClay = require('./custom-clay')

// Puts right what 2.1.0's settings page saved on the phone, before the page next opens:
//  - "Right Position" had no default, so it was saved blank ("Empty" is "em", so blank was never chosen)
//  - the custom colours' defaults were a white hand and digits on white. If all of them are still
//    exactly those, drop them, so the page shows the new defaults (the White theme's colours)
var OLD_CUSTOM_COLOURS = {
  BackgroundColor1: 0xFFFFFF, MinuteHandShadowColor: 0xAAAAAA, MajorTickColor: 0x000000,
  MinorTickColor: 0x000000, HourDigitsColor: 0xFFFFFF, MinutesHandColor: 0xFFFFFF,
  DateColor: 0x000000, BatteryLineColor: 0xFF5500, BTQTColor: 0x000000
};
function fixSavedSettings() {
  try {
    var saved = JSON.parse(localStorage.getItem('clay-settings'));
    if (!saved) { return; }
    if (saved.PosRight === '') { delete saved.PosRight; }
    var keys = Object.keys(OLD_CUSTOM_COLOURS);
    if (keys.every(function(k) { return saved[k] === OLD_CUSTOM_COLOURS[k]; })) {
      keys.forEach(function(k) { delete saved[k]; });
    }
    localStorage.setItem('clay-settings', JSON.stringify(saved));
  } catch (e) {
    console.log('fixSavedSettings: ' + e.message);
  }
}
fixSavedSettings();

// Initialize Clay
var clay = new Clay(clayConfig);//, customClay);
