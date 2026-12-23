var Clay = require('@rebble/clay');
var clayConfig = require('./config');
var customClay = require('./modifications');
var messageKeys = require('message_keys');
var messages = require('./messages')(messageKeys);
var THEMES = require('./themes');
var BACKGROUND_MAPS = require('./background_maps.json');
var TIME_ZONES = require('./time_zones.json');
var weather = require('./weather');

var BACKGROUND_STYLES = require('./background_styles.json').styles;
// The settings page gets the themes and the watch's own fonts (for its preview) with it
var PREVIEW_FONTS = require('./preview_fonts.json');
var PREVIEW_ACCENTS = require('./preview_accents.json');   // (tools/add_accents.py)
// Characters that aren't in a font, spelt out with ones that are
var SPELT_OUT = { '€': 'EUR ', '\u2018': "'", '\u2019': "'", '\u201C': '"', '\u201D': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...',
                  'Æ': 'AE', 'æ': 'ae', 'Œ': 'OE', 'œ': 'oe', 'Þ': 'TH', 'þ': 'th', 'ß': 'ss', 'ẞ': 'SS', 'Ŋ': 'N', 'ŋ': 'n' };

var clay = new Clay(clayConfig, customClay, {
  autoHandleEvents: false,
  userData: { themes: THEMES, fonts: PREVIEW_FONTS, accents: PREVIEW_ACCENTS, icons: require('./preview_icons.json'), speltOut: SPELT_OUT, dates: require('./date_names.json'),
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
  addCustomPositionColours(settings);
  if (isAplite()) {
    Object.keys(DEFAULT_POSITIONS).forEach(function(key) {
      if (/^(st|tz|p[1-5]|we|wi|wt|fi|hl|fc|sn|ss|mo)$/.test(settings[key])) { settings[key] = DEFAULT_POSITIONS[key]; }
    });
  }
  return settings;
}

// 3.4.3: the custom colours for the time digits and AM/PM, and for the other text, became one for each
// position. Each starts as the colour it had.
var POSITION_COLOURS = ['Top', 'Top2', 'Right', 'Bottom', 'Bottom2', 'Left'];
function addCustomPositionColours(settings) {
  if (!Object.keys(settings).length) { return; }   // a new install: config.js's defaults
  // (a watch saved before 3.4.3 may be reading another watch's new colours: go by its own copy)
  var own = null;
  try { own = JSON.parse(localStorage.getItem('monologue-watch-settings:' + watchSettings.watchId())); } catch (e) { /* none */ }
  if ((own || settings).CustomTop !== undefined) { return; }
  var or = function(key, fallback) { return settings[key] === undefined ? fallback : settings[key]; };
  POSITION_COLOURS.forEach(function(name) {
    var time = /^(hr|ap)$/.test(or('Pos' + name, DEFAULT_POSITIONS['Pos' + name]));
    settings['Custom' + name] = settings['OwnColour' + name] ? or('Colour' + name, 0xFF5500) :
                                time ? or('HourDigitsColor', 0x0055AA) : or('DateColor', 0x555555);
  });
  if (settings.OwnColourLine && settings.ThemeSelect === 'cu') { settings.BatteryLineColor = or('ColourLine', 0xFF5500); }
}

// What only the newer watches can show. A Pebble / Pebble Steel that starts from another watch's
// settings gets the position's default instead
var DEFAULT_POSITIONS = { PosTop: 'lo', PosRight: 'ap', PosBottom: 'dt', PosLeft: 'hr' };
function isAplite() { return watchSettings.platform() === 'aplite'; }

// Each watch's settings, kept apart on the phone
var watchSettings = require('./watch_settings')(clay, {
  prefix: 'monologue-watch-settings:',
  sharedKeys: ['WeatherProv', 'WeatherUnit', 'LocationQuery', 'Lat', 'Long', 'APIKEY_User'],   // the same on every watch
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
var PHONE_ONLY_KEYS = themes.phoneOnlyKeys().concat(['PreviewPlatformOverride', 'PicColorMemory', 'TimeZone',
  'WeatherProv', 'WeatherUnit', 'LocationQuery', 'Lat', 'Long', 'APIKEY_User', 'RefreshWeatherOnLaunch'],
  POSITION_COLOURS.map(function(n) { return 'Custom' + n; }));
var NOT_APLITE_KEYS = ['TZLabel', 'TZShowAMPM', 'StepSeparator', 'UpSlider', 'ShakeToRefreshWeather'];
var COLOUR_KEYS = ['ShadowOn', 'BackgroundColor1', 'MinuteHandShadowColor', 'MajorTickColor', 'MinorTickColor',
                   'HourDigitsColor', 'MinutesHandColor', 'DateColor', 'BatteryLineColor', 'BTQTColor', 'BackgroundStyle',
                   'PicColor1', 'PicColor2', 'PicColor3', 'PicColor4'];
['Top', 'Right', 'Bottom', 'Left', 'Top2', 'Bottom2', 'Line'].forEach(function(n) { COLOUR_KEYS.push('OwnColour' + n, 'Colour' + n); });
var BW_KEYS = ['BWShadowOn', 'BWBackgroundColor1', 'BWMinuteHandShadowColor', 'BWMajorTickColor', 'BWMinHandBatLineColor',
               'BWHourDigitsColor', 'BWDateColor', 'BWBTQTColor'];
// With Custom colours every position has a colour, so to the watch they're all positions with their own
function applyCustomPositions(dict) {
  if (themes.isBW() || dict[messageKeys.ThemeSelect] !== 'cu') { return; }
  POSITION_COLOURS.forEach(function(name) {
    var value = dict[messageKeys['Custom' + name]];
    if (value === undefined) { return; }   // (second lines: only on the bigger watches' pages)
    dict[messageKeys['OwnColour' + name]] = 1;
    dict[messageKeys['Colour' + name]] = value;
  });
  dict[messageKeys.OwnColourLine] = 0;   // (Custom's is BatteryLineColor)
}
function forThisWatch(dict) {
  messages.strip(dict, PHONE_ONLY_KEYS);
  if (isAplite()) { messages.strip(dict, NOT_APLITE_KEYS); }
  return messages.strip(dict, themes.isBW() ? COLOUR_KEYS : BW_KEYS);
}

// The second time zone and the Pebble app's complications
// What each font can show: the preview's are the watch's, so they have the same characters
function charactersOf(font) {
  return Object.keys(PREVIEW_FONTS[font].glyphs).concat(Object.keys(PREVIEW_ACCENTS[font].letters)).join('');
}
var CHARACTERS = { '1': charactersOf('C'), '2': charactersOf('J') };
// Text with only what the watch's font can show: letters it hasn't got are spelt out or lose their
// accent, and anything else is left out
function fontText(text, font) {
  // (black & white watches: what the logo's bitmap font has, which can't hold every accented letter)
  var has = themes.isBW() ? Object.keys(PREVIEW_FONTS[font === '2' ? 'J8' : 'C8'].glyphs).join('') : CHARACTERS[font] || CHARACTERS['1'], out = '';
  if (font === '2') { text = text.toUpperCase(); }   // (Johnston: capitals only)
  text = text.normalize ? text.normalize('NFC') : text;
  Array.from(text).forEach(function(c) {
    (has.indexOf(c) >= 0 ? c : SPELT_OUT[c] || messages.plainLetters(c)).split('').forEach(function(p) {
      if (/\s/.test(p)) { p = ' '; }
      if (has.indexOf(p) >= 0) { out += p; }
    });
  });
  return out.trim();
}
var readings = require('./readings')({ messageKeys: messageKeys, messages: messages, fontText: fontText });
// What this watch's positions show, second lines included (as prv_second_shows in Monologue.c)
function shownNow(settings) {
  if (isAplite() || !settings) { return []; }
  var shows = ['PosTop', 'PosRight', 'PosBottom', 'PosLeft'].map(function(key) { return String(settings[key]); });
  if (['emery', 'gabbro'].indexOf(watchSettings.platform()) >= 0) {
    ['PosTop', 'PosBottom'].forEach(function(key) {
      if (['hr', 'lo', 'em'].indexOf(settings[key] || DEFAULT_POSITIONS[key]) < 0) { shows.push(String(settings[key + '2'])); }
    });
  }
  return shows;
}
function updateReadings() {
  var settings = watchSettings.current();
  readings.update(settings, shownNow(settings));
}

// ---- Weather --------------------------------------------------------------------------------------

// Sent when the watch asks, after saving, and as the face opens if the last is old. With only sunrise,
// sunset or the moon showing, no weather is fetched: the phone works those out by itself.
var SUN_KEYS = { Sunrise: 'sunrise', Sunset: 'sunset', MoonPhase: 'moonPhase' };
var WEATHER_KEYS = { WeatherTemp: 'temp', WeatherIcon: 'icon', WeatherForecastIcon: 'forecastIcon',
                     WeatherHighLow: function(r) { return r.high + '\u00b0 / ' + r.low + '\u00b0'; } };
function shows(codes) {
  return shownNow(watchSettings.current()).some(function(code) { return codes.indexOf(code) >= 0; });
}
function showsWeather() { return shows(['we', 'wi', 'wt', 'fi', 'hl', 'fc']); }
function showsSun() { return shows(['sn', 'ss', 'mo']); }
function weatherSentKey() { return 'monologue-weather-sent:' + watchSettings.watchId(); }

function fetchWeather() {
  var settings = {}, saved = watchSettings.current() || {};
  Object.keys(saved).forEach(function(k) { settings[k] = saved[k]; });
  settings.UseWeather = showsWeather();
  return weather.get(settings);
}
function sendWeatherResult(r) {
  var msg = {};
  if (r.lat !== null) { weather.toMessage(r, SUN_KEYS, messageKeys, msg); }   // (null: no location, so nothing at all)
  if (r.ok) { weather.toMessage(r, WEATHER_KEYS, messageKeys, msg); } else { msg[messageKeys.WeatherRefreshing] = 0; }
  var complete = r.ok || (r.lat !== null && !showsWeather());
  messages.send(msg, function(ok) {
    if (ok && complete) { localStorage.setItem(weatherSentKey(), String(Date.now())); }
  });
}
function sendWeather() {
  var wanted = showsWeather();
  if (!wanted && !showsSun()) { return; }
  var fetch = function() {
    fetchWeather().then(function(r) {
      sendWeatherResult(r);
      if (!r.ok && (wanted || r.lat === null)) { weather.retrySoon(fetchWeather, sendWeatherResult); }
    });
  };
  if (!wanted) { fetch(); return; }
  var msg = {};
  msg[messageKeys.WeatherRefreshing] = 1;   // the watch shows its refreshing icon
  messages.send(msg, fetch);                // (first, so it can't arrive after the weather)
}
function sendWeatherIfDue() {
  var settings = watchSettings.current() || {};
  var minutes = (Date.now() - Number(localStorage.getItem(weatherSentKey()) || 0)) / 60000;
  if (settings.RefreshWeatherOnLaunch || minutes < 0 || minutes >= (Number(settings.UpSlider) || 30)) { sendWeather(); }
}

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
  applyCustomPositions(dict);
  var logo = messageKeys.LogoText;
  if (dict[logo] !== undefined) {   // (up to 17 letters, 35 bytes: the watch's buffer)
    var letters = Array.from(fontText(String(dict[logo]), String(dict[messageKeys.Font] || '1'))).slice(0, 17).join('');
    dict[logo] = messages.watchText(letters, 35);
  }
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
  sendWeather();   // (the place or the units may be new)
});

Pebble.addEventListener('ready', function() {
  sendWhatChanged();
  updateReadings();   // (after the settings, which the watch may need first)
  sendWeatherIfDue();
});

Pebble.addEventListener('appmessage', sendWeather);   // (all the watch ever asks for)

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
