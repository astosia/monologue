// What the watch can't work out by itself, sent while a position shows it: the second time zone's
// offset from UTC, and the five complications picked in the Pebble app (Plugins > Complications).
// Each is a message of its own, sent when it changes.
//
//   var readings = require('./readings')({ messageKeys: ..., messages: ..., characters: { "1": "...", "2": "..." } });
//   readings.update(settings)   // on 'ready' and after saving: starts what the positions show, stops the rest
//   readings.texts()            // the complications as last sent (for the settings preview)
var plugins = require('./plugins');

var COUNT = 5;                                          // (the Pebble app's list has up to five)
var POSITIONS = ['PosTop', 'PosRight', 'PosBottom', 'PosLeft'];
var TEXT_BYTES = 15;                                    // the watch's buffer (Readings in Monologue.h)
var TZ_UNKNOWN = 99999;
var TZ_CHECK_MINUTES = 15;                              // clocks going forward or back, there
var TEXTS_KEY = 'monologue-app-texts';

// New names for old zones, for phones that only know the old one
var OLD_NAMES = {
  'Europe/Kyiv': 'Europe/Kiev', 'America/Nuuk': 'America/Godthab', 'Pacific/Kanton': 'Pacific/Enderbury',
  'Asia/Kolkata': 'Asia/Calcutta', 'Asia/Ho_Chi_Minh': 'Asia/Saigon', 'Asia/Kathmandu': 'Asia/Katmandu',
  'Asia/Yangon': 'Asia/Rangoon', 'America/Ciudad_Juarez': 'America/Ojinaga', 'America/Coyhaique': 'America/Punta_Arenas'
};

// A zone's seconds from UTC at `date`: its clock there read back as if it were UTC (from Tangent's
// timezones.js). Throws for a zone the phone doesn't know.
function offsetSeconds(zone, date) {
  var v = {};
  new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric'
  }).formatToParts(date).forEach(function(part) { v[part.type] = parseInt(part.value, 10); });
  // (% 24: some phones call midnight 24)
  var there = Date.UTC(v.year, v.month - 1, v.day, v.hour % 24, v.minute, v.second);
  var offset = Math.round((there - Math.floor(date.getTime() / 1000) * 1000) / 1000);
  if (isNaN(offset) || offset < -12 * 3600 || offset > 14 * 3600) { throw new Error('offset out of range: ' + offset); }
  return offset;
}
function zoneOffset(zone) {
  try { return offsetSeconds(zone, new Date()); } catch (e) { /* try its old name */ }
  try { return offsetSeconds(OLD_NAMES[zone], new Date()); } catch (e) { console.log('Time zone ' + zone + ': ' + e); }
  return TZ_UNKNOWN;
}

module.exports = function(opts) {
  var keys = opts.messageKeys, messages = opts.messages;
  var font = '1', texts = ['', '', '', '', ''];
  var sent = {};                  // by message key, since this started
  var listSubscription = null, list = null, readingSubscriptions = [], wanted = [], round = 0;
  var timer = null;
  try { texts = JSON.parse(localStorage.getItem(TEXTS_KEY)) || texts; } catch (e) { /* none yet */ }

  function send(name, value) {
    var key = keys[name];
    if (sent[key] === value) { return; }
    sent[key] = value;
    var msg = {};
    msg[key] = value;
    messages.send(msg, function(ok) { if (!ok && sent[key] === value) { delete sent[key]; } });
  }

  // Text the watch's font can show: capitals, accents it hasn't got taken off, anything else left out
  function forWatch(text) {
    if (text.charAt(0) === '\u0001') { return text; }   // a time: the watch writes it
    var has = opts.characters[font] || '';
    var out = '';
    Array.from(text.replace(/€/g, 'EUR ').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-').toUpperCase()).forEach(function(c) {
      (has.indexOf(c) >= 0 ? c : messages.plainLetters(c)).split('').forEach(function(p) {
        if (/\s/.test(p)) { p = ' '; }
        if (has.indexOf(p) >= 0) { out += p; }
      });
    });
    return messages.watchText(out.trim(), TEXT_BYTES).trim();
  }

  function sendText(n, text) {
    texts[n] = forWatch(text);
    try { localStorage.setItem(TEXTS_KEY, JSON.stringify(texts)); } catch (e) { /* only for the preview */ }
    send('AppText' + (n + 1), texts[n]);
  }

  function stop(subscription) { try { if (subscription) { subscription.unsubscribe(); } } catch (e) { /* gone */ } }

  function subscribeReadings() {
    readingSubscriptions.forEach(stop);
    readingSubscriptions = [];
    if (!list) { return; }
    var mine = ++round;
    wanted.forEach(function(n) {   // (an empty place on the list sends "", shown as "--")
      readingSubscriptions.push(plugins.subscribe(list[n], function(text) { if (mine === round) { sendText(n, String(text)); } }));
    });
  }

  function updateComplications(shows) {
    wanted = [];
    for (var n = 0; n < COUNT; n++) { if (shows.indexOf('p' + (n + 1)) >= 0) { wanted.push(n); } }
    if (!wanted.length) {
      round++;
      readingSubscriptions.concat([listSubscription]).forEach(stop);
      readingSubscriptions = [];
      listSubscription = list = null;
    } else if (listSubscription) {
      subscribeReadings();
    } else {
      // calls back whenever the list is changed in the Pebble app (and with an empty one if that app is too old for plugins)
      listSubscription = plugins.preferredComplications(function(l) { list = l; subscribeReadings(); });
    }
  }

  function updateZone(shows, zone) {
    if (timer) { clearInterval(timer); }
    timer = null;
    if (shows.indexOf('tz') < 0) { return; }
    var check = function() { send('TZOffset', zoneOffset(zone || 'UTC')); };
    check();
    timer = setInterval(check, TZ_CHECK_MINUTES * 60 * 1000);
  }

  return {
    update: function(settings, off) {   // off: a watch without them
      var shows = off ? [] : POSITIONS.map(function(key) { return String((settings || {})[key]); });
      font = String((settings || {}).Font || '1');
      updateZone(shows, (settings || {}).TimeZone);
      updateComplications(shows);
    },
    texts: function() { return texts.slice(); },
    forWatch: forWatch
  };
};
