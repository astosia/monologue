var THEMES = require('./themes');

// A theme menu's options, from themes.js. kind "load": for "Load colours from a preset"
function themeOptions(set, kind) {
  var list = THEMES[set].map(function(t) { return { "label": t.name, "value": t.id }; });
  if (kind === 'load') {
    return [{ "label": "Choose a preset...", "value": "" }].concat(list, [{ "label": "My previous custom colours", "value": "mine" }]);
  }
  return list.concat([{ "label": "Custom colours", "value": "cu" }]);
}

var SHOWS = [
  { "label": "Empty", "value": "em" },
  { "label": "Time Digits", "value": "hr" },
  { "label": "AM/PM marker", "value": "ap" },
  { "label": "Date", "value": "dt" },
  { "label": "Battery & Logo", "value": "lo" },
  { "label": "Battery", "value": "ba" },
  { "label": "Logo", "value": "lg" }
];
var SHOWS_MORE = SHOWS.concat([   // (not on aplite)
  { "label": "Weather now", "value": "we" },
  { "label": "Current weather icon", "value": "wi" },
  { "label": "Current temperature", "value": "wt" },
  { "label": "Today's forecast icon", "value": "fi" },
  { "label": "Today's high and low", "value": "hl" },
  { "label": "Today's forecast with high and low", "value": "fc" },
  { "label": "Next sunrise or sunset", "value": "sn" },
  { "label": "Sunrise and sunset", "value": "ss" },
  { "label": "Moon", "value": "mo" },
  { "label": "Steps", "value": "st" },
  { "label": "Second time zone", "value": "tz" }
], [1, 2, 3, 4, 5].map(function(n) { return { "label": "Pebble app complication " + n, "value": "p" + n }; }));

// The top and bottom positions' second lines, only on the watches with room for them (Time 2, Round 2)
var BIG_WATCHES = ["NOT_PLATFORM_APLITE", "NOT_PLATFORM_BASALT", "NOT_PLATFORM_CHALK", "NOT_PLATFORM_DIORITE", "NOT_PLATFORM_FLINT"];
var SHOWS_SECOND = SHOWS_MORE.filter(function(o) { return ["hr", "lo", "lg"].indexOf(o.value) < 0; });

var DATE_FORMATS = [   // (DATE_... in Monologue.h)
  { "label": "DDD D (WED 9)", "value": "0" },
  { "label": "MMM D (SEP 9)", "value": "1" },
  { "label": "D MMM (9 SEP)", "value": "2" },
  { "label": "D (9), one digit day", "value": "3" },
  { "label": "DD (09), two digit day", "value": "4" },
  { "label": "Week number (WK 40)", "value": "5" },
  { "label": "DDD (WED), weekday only", "value": "6" },
  { "label": "MMM (SEP), month only", "value": "7" }
];

// One of the four positions: what it shows, its date's format (only while it shows the date), and
// its size (not on aplite, whose fonts can't scale)
function position(name, posKey, dateKey, sizeKey, shows, second) {
  return [
    { "type": "select", "messageKey": posKey, "label": name, "defaultValue": shows, "options": SHOWS_MORE,
      "capabilities": ["NOT_PLATFORM_APLITE"] },
    { "type": "select", "messageKey": posKey, "label": name, "defaultValue": shows, "options": SHOWS,
      "capabilities": ["PLATFORM_APLITE"] },
    { "type": "select", "messageKey": dateKey, "label": name + " date format", "defaultValue": "0", "options": DATE_FORMATS }
  ].concat(second ? [
    { "type": "select", "messageKey": posKey + "2", "label": name + " second line", "defaultValue": "em",
      "options": SHOWS_SECOND, "capabilities": BIG_WATCHES },
    { "type": "select", "messageKey": dateKey + "2", "label": name + " second line date format", "defaultValue": "0",
      "options": DATE_FORMATS, "capabilities": BIG_WATCHES }
  ] : [], [
    {
      "type": "slider",
      "messageKey": sizeKey,
      "label": name + " size (%)",
      "defaultValue": 100,
      "min": 60,
      "max": 200,
      "step": 5,
      "capabilities": ["NOT_PLATFORM_APLITE"]
    }
  ]);
}

function toggle(key, label, on, more) {
  var item = { "type": "toggle", "messageKey": key, "label": label, "defaultValue": on };
  Object.keys(more || {}).forEach(function(k) { item[k] = more[k]; });
  return item;
}

function slider(key, label, value, min, max, step, capabilities) {
  var item = { "type": "slider", "messageKey": key, "label": label, "description": "Default = " + value,
               "defaultValue": value, "min": min, "max": max, "step": step };
  if (capabilities) { item.capabilities = capabilities; }
  return item;
}

function colour(key, label, value, set, more) {
  var item = { "type": "color", "messageKey": key, "label": label, "defaultValue": value, "capabilities": [set] };
  Object.keys(more || {}).forEach(function(k) { item[k] = more[k]; });
  return item;
}

// (the same setting: only one of the two is on any watch's page)
function batteryLineAt(description, watches) {
  return { "type": "select", "messageKey": "BatteryLineAt", "label": "Add a battery line", "defaultValue": "0",
           "description": description, "capabilities": watches,
           "options": [
             { "label": "No", "value": "0" },
             { "label": "To the top position", "value": "1" },
             { "label": "To the right position", "value": "3" },
             { "label": "To the bottom position", "value": "2" },
             { "label": "To the left position", "value": "4" }
           ] };
}

// A position's own colour over a theme: a switch, and a picker that only shows while it's on. (With
// Custom colours each position has a picker of its own instead: CustomTop and so on)
function ownColour(name, key, watches) {
  var set = ["COLOR"].concat(watches || []);
  return [
    toggle("OwnColour" + key, name + ": own colour", false, { "capabilities": set }),
    colour("Colour" + key, name + " colour", "FF5500", "COLOR", { "capabilities": set })
  ];
}

var SMALL = ["NOT_PLATFORM_GABBRO", "NOT_PLATFORM_EMERY"], EMERY = ["PLATFORM_EMERY"], GABBRO = ["PLATFORM_GABBRO"];

// The headings decide which tab each group goes in: TABS in modifications.js
module.exports = [
  { "type": "heading", "defaultValue": "monologue" },
  { "type": "text", "defaultValue": "<p>by astosia</p>" },
  {
    "type": "select",
    "messageKey": "PreviewPlatformOverride",
    "label": "Preview watch model<br>(if preview looks wrong)",
    "defaultValue": "auto",
    "options": [
      { "label": "Auto-detect", "value": "auto" },
      { "label": "Pebble / Steel", "value": "aplite" },
      { "label": "Time / Time Steel", "value": "basalt" },
      { "label": "Time Round", "value": "chalk" },
      { "label": "P2 HR/SE", "value": "diorite" },
      { "label": "Time 2", "value": "emery" },
      { "label": "P2 Duo", "value": "flint" },
      { "label": "Round 2", "value": "gabbro" }
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "text", "id": "WATCH_PREVIEW", "defaultValue": "" },
      { "type": "heading", "defaultValue": "Style" },
      {
        "type": "select",
        "messageKey": "Font",
        "label": "Font",
        "description": "Johnston has capital letters only, so the logo is shown in capitals",
        "defaultValue": "1",
        "options": [
          { "label": "Conthrax", "value": "1" },
          { "label": "Johnston", "value": "2" }
        ]
      },
      toggle("DigitalHour", "Digital Time Style", true,
             { "description": "Off = Digital Minute, Hour Hand, On = Digital Hour, Minute Hand" }),
      toggle("ForegroundShape", "Watchface Style", true,
             { "description": "Off = Rectangular, On = Round", "capabilities": ["RECT"] })
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Positions" },
      { "type": "text", "capabilities": ["NOT_PLATFORM_APLITE"],
        "defaultValue": "Each position has its own size. A position stops growing when it would run into the ticks, the hand's centre, the icons or the position next to it." }
    ].concat(position("Top", "PosTop", "DateTop", "SizeTop", "lo", true),
             position("Right", "PosRight", "DateRight", "SizeRight", "ap"),
             position("Bottom", "PosBottom", "DateBottom", "SizeBottom", "dt", true),
             position("Left", "PosLeft", "DateLeft", "SizeLeft", "hr"), [
      // Each only shows while a position uses it (initFaceRules in modifications.js)
      batteryLineAt("Under what it shows (not under time digits on the left or right)", SMALL),
      batteryLineAt("Under what it shows, or between its two lines (not under time digits on the left or right)", BIG_WATCHES),
      { "type": "text", "id": "APP_HELP", "capabilities": ["NOT_PLATFORM_APLITE"],
        "defaultValue": "Pebble app complications 1 to 5 are the ones you've listed in the Pebble app, under Plugins > Complications, in the same order. They need Pebble app 2.0 or later." },
      // (a search box: initTimeZone in modifications.js)
      { "type": "input", "messageKey": "TimeZone", "label": "Second time zone", "defaultValue": "UTC",
        "description": "Start typing a city, region or country, then pick from the list",
        "capabilities": ["NOT_PLATFORM_APLITE"] },
      { "type": "input", "messageKey": "TZLabel", "label": "Second time zone label", "defaultValue": "",
        "description": "Up to 3 letters before the time, e.g. NYC. Blank for the time only",
        "attributes": { "maxlength": 3 }, "capabilities": ["NOT_PLATFORM_APLITE"] },
      toggle("TZShowAMPM", "AM/PM after times", false,
             { "description": "On a 12-hour clock: the second time zone, sunrise, sunset and times from the Pebble app's complications", "capabilities": ["NOT_PLATFORM_APLITE"] }),
      { "type": "select", "messageKey": "StepSeparator", "label": "Steps thousands separator", "defaultValue": "0",
        "capabilities": ["NOT_PLATFORM_APLITE"],
        "options": [
          { "label": "Automatic (from the date language)", "value": "0" },
          { "label": "Comma (8,432)", "value": "1" },
          { "label": "Dot (8.432)", "value": "2" },
          { "label": "None (8432)", "value": "3" }
        ] }
    ])
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Time" },
      toggle("AddZero12h", "Add leading zero to 12h time", false),
      toggle("RemoveZero24h", "Remove leading zero from 24h time", false)
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Date" },
      {
        "type": "select",
        "messageKey": "DateLanguage",
        "label": "Date Language",
        "description": "Each position's date format is on the Layout tab",
        "defaultValue": "auto",
        "options": [
          { "label": "Automatic (match watch)", "value": "auto" },
          { "label": "English", "value": "en_EN" },
          { "label": "Español", "value": "es_ES" },
          { "label": "Français", "value": "fr_FR" },
          { "label": "Deutsch", "value": "de_DE" },
          { "label": "Italiano", "value": "it_IT" },
          { "label": "Português", "value": "pt_PT" },
          { "label": "Svenska", "value": "sv_SE" },
          { "label": "Dansk", "value": "da_DK" },
          { "label": "Norsk", "value": "no_NO" },
          { "label": "Suomi", "value": "fi_FI" },
          { "label": "Nederlands", "value": "nl_NL" }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Battery & Logo" },
      toggle("EnableBattery", "Battery Value visible", true),
      toggle("EnableBatteryLine", "Battery Line visible", true, { "description": "For Battery & Logo and Battery. To add one to another position, see the Layout tab" }),
      {
        "type": "input",
        "messageKey": "LogoText",
        "defaultValue": "monologue",
        "label": "Custom Logo Text",
        "description": "Up to 17 letters (accents too), numbers and symbols",
        "attributes": { "placeholder": "monologue", "maxlength": 17 }
      }
    ]
  },
  {
    "type": "section",
    "capabilities": ["NOT_PLATFORM_APLITE"],
    "items": [   // (which show depends on the positions: initFaceRules in modifications.js)
      { "type": "heading", "id": "WEATHER_HEADING", "defaultValue": "Weather" },
      { "type": "text", "id": "WEATHER_NONE",
        "defaultValue": "To show the weather, sunrise, sunset or the moon, choose it for a position on the Layout tab." },
      toggle("WeatherUnit", "Temperature in °C (off) or °F (on)", false),
      // (a search box: initPlaceSearch in modifications.js)
      { "type": "input", "messageKey": "LocationQuery", "label": "Location", "defaultValue": "",
        "description": "Start typing a town, city or postcode, then pick from the list. Leave blank to use your phone's location. Places are from © OpenStreetMap.",
        "attributes": { "placeholder": "Phone's location" } },
      { "type": "input", "messageKey": "Lat", "label": "", "defaultValue": "" },    // (hidden: the place picked)
      { "type": "input", "messageKey": "Long", "label": "", "defaultValue": "" },
      { "type": "select", "messageKey": "WeatherProv", "label": "Weather provider", "defaultValue": "ds",
        "options": [
          { "label": "Open-Meteo", "value": "ds" },
          { "label": "OpenWeatherMap (One Call 3.0)", "value": "owm" },
          { "label": "OpenWeatherMap (One Call 4.0)", "value": "owm4" }
        ] },
      { "type": "input", "messageKey": "APIKEY_User", "label": "OpenWeatherMap API key", "defaultValue": "",
        "description": "OpenWeatherMap needs a key of your own, and a One Call subscription on your account",
        "attributes": { "placeholder": "Paste your key here" } },
      slider("UpSlider", "Minutes between weather updates", 30, 15, 120, 15),
      toggle("RefreshWeatherOnLaunch", "Refresh weather on launch", false,
             { "description": "Each time the watchface opens. Off: only when the last reading is older than the time above" }),
      toggle("ShakeToRefreshWeather", "Double shake to refresh weather", false,
             { "description": "Shake twice within 2 seconds (at most once a minute)" })
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Tickmarks" },
      toggle("showMajorTick", "Show Major Tickmarks", true),
      toggle("showMinorTick", "Show Minor Tickmarks", true),
      {
        "type": "select",
        "messageKey": "MinorTickCount",
        "label": "Number of Minor Ticks",
        "description": "Switch from one per minute if you're using the single hand as hours, to show 15 & 30 minute intervals at a glance",
        "defaultValue": "60",
        "options": [
          { "label": "60 - 1 per minute", "value": "60" },
          { "label": "24 - 1 per 30 mins", "value": "24" },
          { "label": "48 - 1 per 15 mins", "value": "48" }
        ]
      }
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Hand" },
      toggle("ShadowOn", "Hand Shadow", true, { "capabilities": ["COLOR"] }),
      toggle("BWShadowOn", "Hand Shadow", true, { "capabilities": ["BW"] }),
      slider("HandThickness", "Hand Thickness", 2, 1, 5, 1),
      // (the same defaults as layout.h's centre, inner_centre and back_len)
      slider("CentreSize", "Hand Centre Radius", 7, 1, 11, 1, SMALL),
      slider("CentreSize", "Hand Centre Radius", 9, 1, 15, 1, EMERY),
      slider("CentreSize", "Hand Centre Radius", 11, 1, 15, 1, GABBRO),
      slider("InnerCentreSize", "Hand Centre Inner Radius", 1, 0, 9, 1, SMALL),
      slider("InnerCentreSize", "Hand Centre Inner Radius", 2, 0, 9, 1, EMERY),
      slider("InnerCentreSize", "Hand Centre Inner Radius", 3, 0, 9, 1, GABBRO),
      slider("BackSize", "Hand End Radius", 4, 0, 9, 1),
      slider("BackLen", "Hand End Length", 22, 0, 30, 2, SMALL),
      slider("BackLen", "Hand End Length", 28, 0, 40, 2, EMERY),
      slider("BackLen", "Hand End Length", 32, 0, 40, 2, GABBRO)
    ]
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Background", "capabilities": ["COLOR"] },
      { "type": "select", "messageKey": "BackgroundStyle", "label": "Background", "defaultValue": "0", "capabilities": ["COLOR"],
        "description": "A pattern has its own colours, and everything on top of it is white (black on Rose). To choose those too, use Position Colours below, or set Colour Theme to Custom colours",
        "options": [
          { "label": "Flat colour", "value": "0" },
          { "label": "Rose", "value": "2" },
          { "label": "Sunburst", "value": "3" },
          { "label": "Hammered", "value": "4" },
          { "label": "Fumé", "value": "6" },
          { "label": "Enamel", "value": "7" },
          { "label": "Textured", "value": "9" }
        ] }
    ].concat([1, 2, 3, 4].map(function(n) {
      // (which show, and what they're called, depends on the pattern: modifications.js)
      return colour("PicColor" + n, "Background colour " + n, "FFFFFF", "COLOR");
    }), [
      { "type": "button", "id": "PIC_COLOURS_RESET", "defaultValue": "Reset background colours", "capabilities": ["COLOR"] },
      // (hidden, phone only: the colours last used with each pattern)
      { "type": "input", "messageKey": "PicColorMemory", "label": "", "defaultValue": "", "capabilities": ["COLOR"] },
      { "type": "heading", "defaultValue": "Colours" },
      { "type": "select", "messageKey": "ThemeSelect", "label": "Colour Theme", "defaultValue": "wh",
        "capabilities": ["COLOR"], "options": themeOptions("colour") },
      { "type": "select", "messageKey": "BWThemeSelect", "label": "Colour Theme", "defaultValue": "wh",
        "capabilities": ["BW"], "options": themeOptions("bw") },
      // Each position's own colour over a theme (which show depends on the positions: initFaceRules in modifications.js)
      { "type": "heading", "id": "POSITION_COLOURS_HEADING", "defaultValue": "Position Colours", "capabilities": ["COLOR"] },
      { "type": "text", "id": "POSITION_COLOURS_HELP", "capabilities": ["COLOR"],
        "defaultValue": "Give a position's text, or the battery line, a colour of its own, whatever the colour theme or background." }
    ], ownColour("Top", "Top"), ownColour("Top second line", "Top2", BIG_WATCHES), ownColour("Right", "Right"),
       ownColour("Bottom", "Bottom"), ownColour("Bottom second line", "Bottom2", BIG_WATCHES), ownColour("Left", "Left"),
       ownColour("Battery line", "Line"), [
      // Custom colours: they only show with "Custom colours" picked, and start as the White theme's
      { "type": "heading", "id": "CUSTOM_COLOURS_HEADING", "defaultValue": "Custom Colours" },
      { "type": "select", "id": "LOAD_PRESET", "label": "Load colours from a preset (then change them here)",
        "defaultValue": "", "capabilities": ["COLOR"], "options": themeOptions("colour", "load") },
      { "type": "select", "id": "BW_LOAD_PRESET", "label": "Load colours from a preset (then change them here)",
        "defaultValue": "", "capabilities": ["BW"], "options": themeOptions("bw", "load") },
      colour("BackgroundColor1", "Background", "FFFFFF", "COLOR"),
      colour("MinutesHandColor", "Hand", "0055AA", "COLOR"),
      colour("MinuteHandShadowColor", "Hand Shadow", "AAAAFF", "COLOR"),
      colour("MajorTickColor", "Major Tickmarks", "0055AA", "COLOR"),
      colour("MinorTickColor", "Minor Tickmarks", "AAAAFF", "COLOR"),
      // (the positions, whatever they show; index.js sends these as each position's own colour)
      colour("CustomTop", "Top", "555555", "COLOR"),
      colour("CustomTop2", "Top second line", "555555", "COLOR", { "capabilities": ["COLOR"].concat(BIG_WATCHES) }),
      colour("CustomRight", "Right", "0055AA", "COLOR"),
      colour("CustomBottom", "Bottom", "555555", "COLOR"),
      colour("CustomBottom2", "Bottom second line", "555555", "COLOR", { "capabilities": ["COLOR"].concat(BIG_WATCHES) }),
      colour("CustomLeft", "Left", "0055AA", "COLOR"),
      colour("BatteryLineColor", "Battery Line", "FF5500", "COLOR"),
      colour("BTQTColor", "Bluetooth & Quiet Time Icons", "555555", "COLOR"),
      colour("BWBackgroundColor1", "Background", "FFFFFF", "BW", { "allowGray": true }),
      colour("BWHourDigitsColor", "Time Digits & AM/PM", "000000", "BW"),
      colour("BWMinHandBatLineColor", "Hand & Battery Line", "000000", "BW"),
      colour("BWMinuteHandShadowColor", "Hand Shadow", "AAAAAA", "BW", { "allowGray": true }),
      colour("BWMajorTickColor", "Tickmarks", "000000", "BW"),
      colour("BWDateColor", "Date, Battery Value & Logo", "000000", "BW"),
      colour("BWBTQTColor", "Bluetooth & Quiet Time Icons", "000000", "BW"),
      // (hidden, phone only: what "My previous custom colours" brings back)
      { "type": "input", "messageKey": "CustomColourMemory", "label": "", "defaultValue": "" }
    ])
  },
  {
    "type": "section",
    "items": [
      { "type": "heading", "defaultValue": "Bluetooth & Quiet Time" },
      { "type": "select", "messageKey": "VibeMode", "label": "Vibrate when the phone disconnects", "defaultValue": "0",
        "options": [
          { "label": "Respects Quiet Time", "value": "0" },
          { "label": "Always", "value": "1" },
          { "label": "Never", "value": "2" }
        ] },
      toggle("ReconnectBuzz", "Buzz when the phone reconnects", true,
             { "description": "A short buzz when it comes back after being away for 10 seconds or more (follows the vibration setting above)" }),
      toggle("ShowBTQTIcons", "Bluetooth & Quiet Time icons visible", true)
    ]
  },
  { "type": "submit", "defaultValue": "Save" }
];
