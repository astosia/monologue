// Settings kept per watch on the phone, and the Clay safety fixes (see references/settings-storage.md).
// From Tangent's index.js (per-watch memory, restoring settings not on the page) and HybridWeather's
// (removing null values, re-reading the watch details), which fixed real users' broken pages.
//
//   var watchSettings = require('./watch_settings.js')(clay, {
//       prefix: 'tangent-watch-settings:',            // one per face: never share between faces
//       sharedKeys: ['APIKEY_User', 'WeatherProv', 'LocationQuery', 'Lat', 'Long', 'WeatherUnit'],
//       firstTimeDrop: ['CustomColourMemory'],         // this watch's own, not inherited from another
//       migrate: function(settings) { ... }            // optional: fill settings added in later versions
//   });
//   Pebble.addEventListener('showConfiguration', function() { watchSettings.beforeOpen(); ...openURL });
//   Pebble.addEventListener('webviewclosed', function(e) { var dict = watchSettings.afterSave(e.response); ... });
//   watchSettings.current()   -> this watch's settings, friendly names (for 'ready' and weather)

module.exports = function(clay, opts) {
    opts = opts || {};
    var PREFIX = opts.prefix || 'watch-settings:';
    var SHARED = opts.sharedKeys || [];
    var FIRST_TIME_DROP = opts.firstTimeDrop || [];

    var platform = function() {
        try {
            var info = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
            return (info && info.platform) || 'aplite';
        } catch (e) { return 'aplite'; }
    };

    // Clay's saved copy (friendly names), {} if there's none, or null if it can't be read
    var readStored = function() {
        try {
            var json = localStorage.getItem('clay-settings');
            return json ? JSON.parse(json) : {};
        } catch (err) {
            console.error('Saved settings unreadable: ' + err);
            return null;
        }
    };
    var writeStored = function(settings) {
        localStorage.setItem('clay-settings', JSON.stringify(settings));
    };

    // This watch's id: the phone's per-watch token if it gives one, otherwise its model
    var watchId = function() {
        try {
            var token = Pebble.getWatchToken && Pebble.getWatchToken();
            if (token) return 'watch:' + token;
        } catch (err) { /* older phone apps */ }
        var info = {};
        try { info = (Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo()) || {}; } catch (e) { /* none */ }
        return 'model:' + (info.model || platform());
    };

    var readOwn = function() {
        try {
            var json = localStorage.getItem(PREFIX + watchId());
            return json ? JSON.parse(json) : null;
        } catch (err) { return null; }
    };

    // Remembers the saved settings, minus the shared ones, as this watch's own
    var saveOwn = function() {
        var all = readStored();
        if (!all) return;
        var own = {};
        Object.keys(all).forEach(function(k) { if (SHARED.indexOf(k) < 0) own[k] = all[k]; });
        try { localStorage.setItem(PREFIX + watchId(), JSON.stringify(own)); } catch (err) {
            console.error("Couldn't save this watch's settings: " + err);
        }
    };

    // This watch's settings: the last saved, with this watch's own on top (shared ones always come
    // from the last save, whichever watch that was). A watch's first time starts from the last
    // watch's, without the keys in firstTimeDrop.
    var current = function() {
        var settings = readStored();
        if (!settings) return null;
        var own = readOwn();
        if (own) {
            Object.keys(own).forEach(function(k) { if (SHARED.indexOf(k) < 0) settings[k] = own[k]; });
        } else {
            FIRST_TIME_DROP.forEach(function(k) { delete settings[k]; });
        }
        if (opts.migrate) settings = opts.migrate(settings) || settings;
        return settings;
    };

    // Clay builds the page an item at a time and stops at the first that throws, leaving the rest
    // (preview and Save buttons included) missing. A saved null makes text, dropdown, colour and
    // radio items throw (value.toString()): remove them, so Clay uses each item's default.
    var removeNulls = function(settings) {
        var removed = [];
        Object.keys(settings).forEach(function(k) {
            if (settings[k] === null) { delete settings[k]; removed.push(k); }
        });
        if (removed.length) console.log('Removed empty saved settings: ' + removed.join(', '));
        return settings;
    };

    // Items with "capabilities" need the watch's platform and firmware. Clay reads them only on
    // 'ready', which can come before the watch connects, so read them again as the page opens.
    var refreshWatchInfo = function() {
        clay.meta = clay.meta || {};
        var info = null;
        try { info = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo(); } catch (err) { /* older apps */ }
        if (info) clay.meta.activeWatchInfo = info;
        var wi = clay.meta.activeWatchInfo;
        if (!wi) {
            // still unknown: a colour watch, so the page builds and can be saved ("Preview watch
            // model" at the top of the page corrects the preview)
            wi = clay.meta.activeWatchInfo = { platform: 'basalt', model: 'unknown', language: 'en_US' };
            console.log('Watch details unavailable; settings page assumes a colour watch');
        }
        if (!wi.firmware) wi.firmware = { major: 4, minor: 3, patch: 0, suffix: '' };
    };

    // Call in 'showConfiguration' before clay.generateUrl(): opens the page with this watch's
    // settings, safely.
    var beforeOpen = function() {
        var settings = current();
        if (settings) writeStored(removeNulls(settings));
        refreshWatchInfo();
    };

    // Call in 'webviewclosed' with e.response (when there is one). Returns Clay's dict (numeric
    // keys, ready to send) after:
    //  - putting back saved settings that weren't on the page. clay.getSettings() replaces the
    //    saved copy with just what was on the page, and the page only shows this watch's items,
    //    so saving on aplite would otherwise wipe the colours and weather key an emery uses.
    //  - remembering the result as this watch's own.
    var afterSave = function(response) {
        var before = readStored();
        var dict = clay.getSettings(response);   // (replaces the saved copy)
        var after = readStored();
        if (before && after) {
            var missing = {};
            Object.keys(before).forEach(function(k) { if (!after.hasOwnProperty(k)) missing[k] = before[k]; });
            if (Object.keys(missing).length) clay.setSettings(missing);
        }
        saveOwn();
        return dict;
    };

    return {
        current: current, beforeOpen: beforeOpen, afterSave: afterSave,
        watchId: watchId, platform: platform, readStored: readStored, removeNulls: removeNulls,
        refreshWatchInfo: refreshWatchInfo
    };
};
