// Pebble app plugins on the phone side (see references/plugins.md). From Tangent's index.js.
// Plugins need Pebble app 1.16+ with Settings > Plugins > "Plugins / permissions preview" on;
// every call here checks the API exists, so older apps just get "no readings".
//
//   var plugins = require('./plugins.js');
//   plugins.list(function(result) {                  // as the settings page opens
//       var readings = result && result.ok ? plugins.readings(result.plugins) : [];
//       plugins.entryNames(readings, pickedSources, function(entries) {
//           clay.meta.userData = { pluginReadings: readings, pluginEntries: entries };
//           Pebble.openURL(clay.generateUrl());
//       });
//   });
//   var sub = plugins.subscribe({ plugin, category, item, property, index, instanceId }, function(text) {...});
//   plugins.unsubscribeAll();

// A complication can show one value: short text, a number, a time or yes/no
var SHAPES = ['shortText', 'numericValue', 'timestamp', 'boolean'];
// Permissions the face already declares (no new prompt when one of its readings is read)
var KNOWN_PERMISSIONS = ['Location'];

function words(name) {
    var w = String(name).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
}

// fn({ ok: true, plugins }) or fn({ ok: false, error }); waits at most 3 s. enumeratePlugins has
// answered with a value, a promise and a callback in different app versions: all three handled.
function list(fn) {
    var done = false;
    var finish = function(r) { if (!done) { done = true; fn(r); } };
    if (typeof Pebble.enumeratePlugins !== 'function') {
        finish({ ok: false, error: 'Pebble.enumeratePlugins is not available in this Pebble app' });
        return;
    }
    try {
        var raw = Pebble.enumeratePlugins(function(cb) { finish({ ok: true, plugins: cb }); });
        if (raw && typeof raw.then === 'function') {
            raw.then(function(l) { finish({ ok: true, plugins: l }); },
                     function(err) { finish({ ok: false, error: 'rejected: ' + (err && (err.message || err.code) || err) }); });
        } else if (raw !== undefined) {
            finish({ ok: true, plugins: raw });
        }
        setTimeout(function() { finish({ ok: false, error: 'no answer within 3 seconds' }); }, 3000);
    } catch (err) {
        finish({ ok: false, error: 'threw: ' + (err && err.message || err) });
    }
}

// Every installed plugin's single-value readings: { id "uuid|category|item|property", source
// "uuid|category|item", plugin, label, multiple, nameProp, permission }. The "preferences" category
// (the Pebble app's own complication list) is left out: read it with subscribe() directly.
function readings(plugins) {
    var out = [];
    (Array.isArray(plugins) ? plugins : []).forEach(function(pl) {
        if (!pl || !pl.uuid) return;
        var sources = (pl.sources || []).filter(function(s) { return s.category !== 'preferences'; });
        var items = [];
        sources.forEach(function(s) { (s.items || []).forEach(function(it) { if (items.indexOf(it) < 0) items.push(it); }); });
        sources.forEach(function(src) {
            var props = src.properties || {};
            (src.items || []).forEach(function(item) {
                Object.keys(props).forEach(function(prop) {
                    if (!(props[prop] || []).some(function(sh) { return SHAPES.indexOf(sh) !== -1; })) return;
                    out.push({
                        id: [pl.uuid, src.category, item, prop].join('|'),
                        source: [pl.uuid, src.category, item].join('|'),
                        plugin: pl.name || pl.uuid,
                        label: (items.length > 1 ? words(item) + ': ' : '') + words(prop),
                        multiple: !!src.supportsMultiple,
                        nameProp: ['name', 'ticker', 'title'].filter(function(k) { return props[k]; })[0] || prop,
                        permission: (src.callerPermissions || []).some(function(cp) {
                            return cp && KNOWN_PERMISSIONS.indexOf(cp.name) === -1;
                        })
                    });
                });
            });
        });
    });
    return out;
}

// For readings with several entries (stocks, places, events): their names, so settings can pick
// one: fn({ source: [{ id, name }] }). Reads only sources that need no new permission, or that
// are already picked (`picked`: list of sources), so opening settings never asks for a permission
// the user isn't using. At most 2 s.
function entryNames(list, picked, fn) {
    picked = picked || [];
    var sources = {};
    list.forEach(function(r) {
        if (r.multiple && !sources[r.source] && (!r.permission || picked.indexOf(r.source) !== -1)) sources[r.source] = r.nameProp;
    });
    var keys = Object.keys(sources), entries = {}, subs = [], done = false;
    var finish = function() {
        if (done) return;
        done = true;
        subs.forEach(function(s) { try { s.unsubscribe(); } catch (e) { /* gone */ } });
        fn(entries);
    };
    if (!keys.length || typeof Pebble.subscribeToSource !== 'function') { finish(); return; }
    var left = keys.length;
    keys.forEach(function(key) {
        var p = key.split('|'), prop = sources[key];
        try {
            subs.push(Pebble.subscribeToSource({
                plugin: p[0], category: p[1], item: p[2], properties: [prop],
                onData: function(env) {
                    if (entries[key]) return;
                    entries[key] = ((env && env.instances) || []).slice(0, 30).map(function(inst, i) {
                        var name = text(inst.properties && inst.properties[prop]);
                        if (name.charAt(0) === '\u0001') name = '';   // a time is no name
                        return { id: String(inst.instanceId || ''), name: String(name || ('Entry ' + (i + 1))).slice(0, 40) };
                    }).filter(function(e) { return e.id; });
                    if (--left === 0) finish();
                },
                onError: function() { if (--left === 0) finish(); }
            }));
        } catch (err) { if (--left === 0) finish(); }
    });
    setTimeout(finish, 2000);
}

// One reading's value as text for the watch: its short text; else its number ("2 DAYS", "4.6%");
// a time as "\x01" + seconds since 1970 (for the watch to show in its own clock style); ON/OFF.
function text(payloads) {
    if (!payloads) return '';
    if (payloads.shortText && payloads.shortText.text) return payloads.shortText.text;
    var n = payloads.numericValue;
    if (n && typeof n.value === 'number') {
        var v = n.value;
        var shown = Math.abs(v) < 100 && Math.round(v) !== v ? Math.round(v * 10) / 10 : Math.round(v);
        var unit = n.unit && n.unit !== 'ms' ? String(n.unit).trim() : '';
        return shown + (/^[A-Za-z]/.test(unit) ? ' ' : '') + unit;
    }
    if (payloads.timestamp && typeof payloads.timestamp.value === 'number') {
        var t = payloads.timestamp.value;
        if (t > 100000000000) t = t / 1000;   // milliseconds
        return '\u0001' + Math.round(t);
    }
    if (payloads.boolean) return payloads.boolean.value ? 'ON' : 'OFF';
    if (payloads.longText && payloads.longText.text) return payloads.longText.text;
    return '';
}

// Errors that won't clear by themselves: the watch should show "--". Others (TIMEOUT,
// RATE_LIMITED) keep the last value; an error doesn't end a subscription.
var LASTING = ['PERMISSION_DENIED', 'PLUGIN_UNAVAILABLE', 'INVALID_REQUEST'];

var active = [];

// Subscribes to one reading: onText(text) with each new value ('' for "--"). reading.plugin
// picks a plugin; without it, whichever answers (e.g. category 'phone', item 'phone_state').
// index picks the nth entry; instanceId a particular one ("--" while it isn't there).
function subscribe(reading, onText) {
    if (!reading || !reading.category || !reading.item || !reading.property) { onText(''); return null; }
    if (typeof Pebble.subscribeToSource !== 'function') { onText(''); return null; }
    var req = {
        category: reading.category, item: reading.item, properties: [reading.property],
        onData: function(env) {
            var all = (env && env.instances) || [];
            var inst = reading.instanceId
                ? all.filter(function(x) { return String(x.instanceId) === reading.instanceId; })[0]
                : all[reading.index || 0];
            onText(text(inst && inst.properties && inst.properties[reading.property]));
        },
        onError: function(err) {
            var code = err && err.code;
            console.log('plugin ' + reading.category + '/' + reading.item + ': ' + code);
            if (LASTING.indexOf(code) !== -1) onText('');
        }
    };
    if (reading.plugin) req.plugin = reading.plugin;
    try {
        var sub = Pebble.subscribeToSource(req);
        active.push(sub);
        return sub;
    } catch (err) {
        console.error('plugin subscription failed: ' + err);
        onText('');
        return null;
    }
}

function unsubscribeAll() {
    active.forEach(function(s) { try { s.unsubscribe(); } catch (e) { /* gone */ } });
    active = [];
}

// The Pebble app's own complication list (Plugins > Complications), as readings for subscribe():
// fn([{ category, item, index, property }]) each time the user changes it.
function preferredComplications(fn) {
    if (typeof Pebble.subscribeToSource !== 'function') { fn([]); return null; }
    var sv = function(p) { return p && p.shortText ? p.shortText.text : ''; };
    try {
        var sub = Pebble.subscribeToSource({
            category: 'preferences', item: 'complications',
            onData: function(env) {
                fn(((env && env.instances) || []).map(function(inst) {
                    var p = inst.properties || {};
                    return { category: sv(p.category), item: sv(p.item), property: sv(p.property),
                             index: p.index && p.index.numericValue ? p.index.numericValue.value : 0 };
                }));
            },
            onError: function(err) { console.log('preferences/complications: ' + (err && err.code)); }
        });
        active.push(sub);
        return sub;
    } catch (err) { fn([]); return null; }
}

module.exports = { list: list, readings: readings, entryNames: entryNames, text: text,
                   subscribe: subscribe, unsubscribeAll: unsubscribeAll,
                   preferredComplications: preferredComplications, words: words };
