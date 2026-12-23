// Colour themes kept on the phone (see references/colour-themes.md). From Phoenix vertical 3.0.0.
//
// The face's src/pkjs/themes.js holds its themes: { colour: [ {id, name, <slot>: "RRGGBB", ...} ],
// bw: [ ... ] }. It is the ONE place theme colours are written: the settings page gets it through
// Clay's userData (preview and preset loaders), config.js builds its dropdowns from it, and this
// module turns the chosen theme into the colours sent to the watch. The watch has no theme table.
//
//   var themes = require('./colour_themes.js')({
//       themes: require('./themes.js'),
//       slots: { bg: ['BackgroundColor'], text: ['TextColor', 'DateColor'], ... },  // slot -> settings
//       fallbacks: { left: 'side', right: 'side' },   // optional: a slot a theme leaves out borrows another
//       select: { day: 'DayTheme', dayBW: 'DayThemeBW',                          // the theme dropdowns
//                 night: 'NightThemeSel', nightBW: 'NightThemeSelBW' },          // (night: optional)
//       replace: function(settings) { return theme or null; },   // optional: colours to use instead of
//                 // the chosen theme's with these settings (Custom is never replaced; colour watches)
//       defaults: { day: 'cs', dayBW: 'bk', night: 'nr', nightBW: 'wh' },        // as config.js's
//       nightSuffix: 'N',                                                         // night settings' names
//       messageKeys: require('message_keys'),
//       watchSettings: watchSettings,                                             // shared/pkjs/watch_settings.js
//       prefix: 'myface-theme-sent:'                                              // the face's own
//   });
//   var clay = new Clay(clayConfig, customClay, { autoHandleEvents: false,
//                                                  userData: { themes: require('./themes.js') } });
//   migrate:          themes.migrate(settings)     -> colours saved before themes: open on Custom
//   'webviewclosed':  themes.applyTo(dict)         -> the themes' colours replace the pickers'
//                     (strip themes.phoneOnlyKeys() as well)
//   'ready':          themes.sendIfChanged(messages.send)  -> themes.js changed since this watch got
//                     its colours (an update), or never sent (a new install): send them, once
module.exports = function(opts) {
    var THEMES = opts.themes || { colour: [], bw: [] };
    var SLOTS = opts.slots || {};
    var FALLBACKS = opts.fallbacks || {};
    var SELECT = opts.select || {};
    var DEFAULTS = opts.defaults || {};
    var N = opts.nightSuffix === undefined ? 'N' : opts.nightSuffix;
    var keys = opts.messageKeys || {};
    var ws = opts.watchSettings;
    var PREFIX = opts.prefix || 'theme-sent:';

    var isBW = function() {
        var p = ws && ws.platform ? ws.platform() : 'basalt';
        return ['aplite', 'diorite', 'flint'].indexOf(p) >= 0;
    };
    var find = function(list, id) {
        for (var i = 0; i < (list || []).length; i++) { if (list[i].id === id) return list[i]; }
        return null;
    };
    var selectKey = function(night) { return SELECT[(night ? 'night' : 'day') + (isBW() ? 'BW' : '')]; };

    // The colours the chosen theme stands for, by setting name; null for Custom (or no night theme)
    var colours = function(settings, night) {
        var key = selectKey(night);
        if (!key) return null;
        var id = settings[key];
        if (id === undefined) id = DEFAULTS[(night ? 'night' : 'day') + (isBW() ? 'BW' : '')];
        var theme = find(isBW() ? THEMES.bw : THEMES.colour, id);
        if (!theme) return null;
        if (opts.replace && !isBW()) theme = opts.replace(settings) || theme;
        var out = {};
        Object.keys(SLOTS).forEach(function(slot) {
            var value = theme[slot] !== undefined ? theme[slot] : theme[FALLBACKS[slot]];
            if (value === undefined) return;
            SLOTS[slot].forEach(function(name) { out[name + (night ? N : '')] = parseInt(value, 16); });
        });
        return out;
    };

    // Day and night themes' colours, by message key (numeric, ready to send)
    var message = function(settings) {
        var msg = {};
        [false, true].forEach(function(night) {
            var c = colours(settings, night);
            if (!c) return;
            Object.keys(c).forEach(function(name) {
                if (keys[name] !== undefined) msg[keys[name]] = c[name];
            });
        });
        return msg;
    };

    var sentKey = function() { return PREFIX + (ws && ws.watchId ? ws.watchId() : 'watch'); };
    var remember = function(msg) {
        try { localStorage.setItem(sentKey(), JSON.stringify(msg)); } catch (e) { /* sent again next start */ }
    };

    // After Save: the themes' colours over the pickers' (Custom keeps the pickers')
    var applyTo = function(dict) {
        var themed = message((ws && ws.current && ws.current()) || {});
        Object.keys(themed).forEach(function(k) { dict[k] = themed[k]; });
        remember(themed);
        return dict;
    };

    // At start: send this watch its themes' colours if they changed since it last got them
    var sendIfChanged = function(send) {
        var msg = message((ws && ws.current && ws.current()) || {});
        if (!Object.keys(msg).length) return false;
        var json = JSON.stringify(msg);
        var last = null;
        try { last = localStorage.getItem(sentKey()); } catch (e) { /* send */ }
        if (last === json) return false;
        send(msg, function(ok) { if (ok !== false) remember(msg); });
        return true;
    };

    // Settings saved before the face had themes: keep their colours, on Custom
    var migrate = function(settings, firstColourKey) {
        var sel = Object.keys(SELECT).map(function(k) { return SELECT[k]; });
        var anyColour = firstColourKey ? settings.hasOwnProperty(firstColourKey) :
            Object.keys(SLOTS).some(function(s) { return settings.hasOwnProperty(SLOTS[s][0]); });
        if (anyColour && !sel.some(function(k) { return settings.hasOwnProperty(k); })) {
            sel.forEach(function(k) { settings[k] = 'cu'; });
        }
        return settings;
    };

    // The theme dropdowns (and CustomColourMemory) are phone-only
    var phoneOnlyKeys = function() {
        return Object.keys(SELECT).map(function(k) { return SELECT[k]; }).concat(['CustomColourMemory']);
    };

    // For config.js (which can require themes.js too): a theme dropdown's options, or a "Load
    // colours from a preset" one's (kind 'load')
    var options = function(set, kind) {
        var list = (THEMES[set] || []).map(function(t) { return { label: t.name, value: t.id }; });
        if (kind === 'load') {
            return [{ label: 'Choose a preset...', value: '' }].concat(list, [{ label: 'My previous custom colours', value: 'mine' }]);
        }
        return list.concat([{ label: 'Custom colours', value: 'cu' }]);
    };

    return { colours: colours, message: message, applyTo: applyTo, sendIfChanged: sendIfChanged,
             migrate: migrate, phoneOnlyKeys: phoneOnlyKeys, options: options, isBW: isBW };
};
