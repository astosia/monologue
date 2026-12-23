var Clay = require('@rebble/clay');
var clayConfig = require('./config');
var customClay = require('./modifications');
var messageKeys = require('message_keys');
var messages = require('./messages')(messageKeys);
var THEMES = require('./themes');
var BACKGROUND_MAPS = require('./background_maps.json');
var TIME_ZONES = require('./time_zones.json');

var BACKGROUND_STYLES = require('./background_styles.json').styles;
// The settings page gets the themes and the watch's own fonts (for its preview) with it
var clay = new Clay(clayConfig, customClay, {
  autoHandleEvents: false,
  userData: { themes: THEMES, fonts: require('./preview_fonts.json'), dates: require('./date_names.json'),
              backgrounds: BACKGROUND_STYLES, backgroundMaps: BACKGROUND_MAPS }
});

// ---- Settings saved by older versions -----------------------------------------------------------

// Until 2.1.1 the custom colours' defaults were a white hand and digits on white. If all of them are
// still exactly those, they were never chosen: drop them, so the page shows the White theme's.
var OLD_CUSTOM_COLOURS = {
  BackgroundColor1: 0xFFFFFF, MinuteHandShadowColor: 0xAAAAAA, MajorTickColor: 0x000000,
  MinorTickColor: 0x000000, HourDigitsColor: 0xFFFFFF, MinutesHandColor: 0xFFFFFF,
  DateColor: 0x000000, BatteryLineColor: 0xFF5500, BTQTColor: 0x000000
};
function migrate(settings) {
  if (settings.PosRight === '') { delete settings.PosRight; }   // 2.1.0 saved a blank ("Empty" is "em")
  var keys = Object.keys(OLD_CUSTOM_COLOURS);
  if (keys.every(function(k) { return settings[k] === OLD_CUSTOM_COLOURS[k]; })) {
    keys.forEach(function(k) { delete settings[k]; });
  }
  // 3.0.0: "Vibrate during Quiet Time" (on / off) became a choice of three
  if (settings.VibeMode === undefined && settings.VibeOn !== undefined) {
    settings.VibeMode = settings.VibeOn ? '1' : '0';
  }
  // 3.0.0: "Date visible" and "Logo visible" became choices for each position (on the watch:
  // prv_update_old_position)
  if (settings.EnableDate !== undefined || settings.EnableLogo !== undefined) {
    var off = function(key) { return settings[key] !== undefined && !settings[key]; };
    ['PosTop', 'PosRight', 'PosBottom', 'PosLeft'].forEach(function(key) {
      // (a position never saved shows its default: the top one is the battery and logo, the bottom the date)
      var shows = settings[key] || { PosTop: 'lo', PosBottom: 'dt' }[key];
      if (shows === 'dt' && off('EnableDate')) { settings[key] = 'em'; }
      if (shows === 'lo' && off('EnableLogo')) { settings[key] = 'ba'; }
      else if (shows === 'lo' && off('EnableBattery') && off('EnableBatteryLine')) { settings[key] = 'lg'; }
    });
    delete settings.EnableDate;
    delete settings.EnableLogo;
  }
  // 2.2 and 2.3 had the number of minor ticks under a name of their own: any other setting about ticks
  // holding one of its three values
  if (settings.MinorTickCount === undefined) {
    Object.keys(settings).forEach(function(k) {
      if (messageKeys[k] === undefined && /tick/i.test(k) && /^(60|48|24)$/.test(String(settings[k]))) {
        settings.MinorTickCount = String(settings[k]);
      }
    });
  }
  if (isAplite()) {
    Object.keys(DEFAULT_POSITIONS).forEach(function(key) {
      if (/^(st|tz|p[1-5])$/.test(settings[key])) { settings[key] = DEFAULT_POSITIONS[key]; }
    });
  }
  return settings;
}

// What only the newer watches can show. A Pebble / Pebble Steel that starts from another watch's
// settings gets the position's default instead
var DEFAULT_POSITIONS = { PosTop: 'lo', PosRight: 'ap', PosBottom: 'dt', PosLeft: 'hr' };
function isAplite() { return watchSettings.platform() === 'aplite'; }

// Each watch's settings, kept apart on the phone
var watchSettings = require('./watch_settings')(clay, {
  prefix: 'monologue-watch-settings:',
  firstTimeDrop: ['CustomColourMemory', 'PicColorMemory'],
  migrate: migrate
});

// The chosen theme's colours, sent to the watch in place of the custom ones
var themes = require('./colour_themes')({
  themes: THEMES,
  slots: {   // themes.js's names -> settings, for colour and black & white watches
    bg: ['BackgroundColor1', 'BWBackgroundColor1'],
    shadow: ['MinuteHandShadowColor', 'BWMinuteHandShadowColor'],
    major: ['MajorTickColor'],
    minor: ['MinorTickColor'],
    ticks: ['BWMajorTickColor'],
    digits: ['HourDigitsColor', 'BWHourDigitsColor'],
    hand: ['MinutesHandColor', 'BWMinHandBatLineColor'],
    text: ['DateColor', 'BWDateColor'],
    line: ['BatteryLineColor'],
    icons: ['BTQTColor', 'BWBTQTColor']
  },
  // with a background on, everything on top of it is white or black instead (themes.js's onBackground)
  replace: function(settings) {
    var background = BACKGROUND_STYLES[String(settings.BackgroundStyle)];
    return background ? THEMES.onBackground[background.onTop] : null;
  },
  select: { day: 'ThemeSelect', dayBW: 'BWThemeSelect' },
  defaults: { day: 'wh', dayBW: 'wh' },
  messageKeys: messageKeys,
  watchSettings: watchSettings,
  prefix: 'monologue-theme-sent:'
});

// Settings only the phone uses, and ones each kind of watch has no use for
var PHONE_ONLY_KEYS = themes.phoneOnlyKeys().concat(['PreviewPlatformOverride', 'PicColorMemory', 'TimeZone']);
var NOT_APLITE_KEYS = ['TZLabel', 'TZShowAMPM', 'StepSeparator'];
var COLOUR_KEYS = ['ShadowOn', 'BackgroundColor1', 'MinuteHandShadowColor', 'MajorTickColor', 'MinorTickColor',
                   'HourDigitsColor', 'MinutesHandColor', 'DateColor', 'BatteryLineColor', 'BTQTColor', 'BackgroundStyle',
                   'PicColor1', 'PicColor2', 'PicColor3', 'PicColor4'];
var BW_KEYS = ['BWShadowOn', 'BWBackgroundColor1', 'BWMinuteHandShadowColor', 'BWMajorTickColor', 'BWMinHandBatLineColor',
               'BWHourDigitsColor', 'BWDateColor', 'BWBTQTColor'];
function forThisWatch(dict) {
  messages.strip(dict, PHONE_ONLY_KEYS);
  if (isAplite()) { messages.strip(dict, NOT_APLITE_KEYS); }
  return messages.strip(dict, themes.isBW() ? COLOUR_KEYS : BW_KEYS);
}

// The second time zone and the Pebble app's complications
var PREVIEW_FONTS = require('./preview_fonts.json');
var readings = require('./readings')({
  messageKeys: messageKeys,
  messages: messages,
  // (the preview's fonts are the watch's, so they have the same characters)
  characters: { '1': Object.keys(PREVIEW_FONTS.C.glyphs).join(''), '2': Object.keys(PREVIEW_FONTS.J.glyphs).join('') }
});
function updateReadings() { readings.update(watchSettings.current(), isAplite()); }

// ---- Events ---------------------------------------------------------------------------------------

Pebble.addEventListener('showConfiguration', function() {
  watchSettings.beforeOpen();
  // (the preview's copies of the patterns are most of the page's size, and only colour watches show them)
  clay.meta.userData.backgroundMaps = themes.isBW() ? {} : BACKGROUND_MAPS;
  clay.meta.userData.appTexts = readings.texts();
  clay.meta.userData.timeZones = isAplite() ? [] : TIME_ZONES;
  Pebble.openURL(clay.generateUrl());
});

// The phone's copy of the settings, sent once to each watch after updating to 3.0.0: a watch
// can't read the settings 2.2 and 2.3 saved on it. One that has its settings ignores this.
function copySentKey() { return 'monologue-copy-sent:' + watchSettings.watchId(); }
function sendCopyOnce() {
  if (localStorage.getItem(copySentKey())) { return false; }
  var settings = watchSettings.current() || {}, dict = {};
  Object.keys(settings).forEach(function(name) {
    var value = settings[name];
    if (messageKeys[name] === undefined || value === null || value === undefined) { return; }
    dict[messageKeys[name]] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
  });
  if (!Object.keys(dict).length) { return false; }   // a new install: nothing saved
  sendSettings(dict, true);
  return true;
}

// Settings on their way to the watch: the theme's colours put in, what it has no use for taken out
function sendSettings(dict, onlyIfNew) {
  themes.applyTo(dict);
  var logo = messageKeys.LogoText;
  if (dict[logo] !== undefined) { dict[logo] = messages.watchText(dict[logo], 17); }   // (the watch's buffer)
  var label = messageKeys.TZLabel;
  if (dict[label] !== undefined) { dict[label] = readings.forWatch(String(dict[label])).slice(0, 3).trim(); }
  forThisWatch(dict);
  if (onlyIfNew) { dict[messageKeys.OnlyIfNew] = 1; }
  messages.send(dict, function(ok) { if (ok) { localStorage.setItem(copySentKey(), '1'); } });
}

Pebble.addEventListener('webviewclosed', function(e) {
  if (!e || !e.response) { return; }   // closed without saving
  sendSettings(watchSettings.afterSave(e.response));
  updateReadings();
});

Pebble.addEventListener('ready', function() {
  sendWhatChanged();
  updateReadings();   // (after the settings, which the watch may need first)
});

function sendWhatChanged() {
  if (sendCopyOnce()) { return; }
  // Settings saved before 3.0.0 were shared by every watch on this phone, so they may be another
  // watch's: leave this one's colours as they are until its settings are next saved
  var saved = watchSettings.readStored() || {};
  var own = localStorage.getItem('monologue-watch-settings:' + watchSettings.watchId());
  if (!own && Object.keys(saved).length) { return; }
  // A theme's colours changed in this version, or a new install: the watch gets them, once
  themes.sendIfChanged(function(dict, onDone) { messages.send(forThisWatch(dict), onDone); });
}
