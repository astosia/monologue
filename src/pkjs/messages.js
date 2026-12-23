// Sending to the watch (see references/appmessage.md). From Tangent's index.js.
//
//   var messages = require('./messages.js')(require('message_keys'));
//   messages.strip(dict, ['APIKEY_User', 'Lat', 'Long']);   // keys the watch never reads
//   messages.send(dict);                                       // logs names, retries a busy watch
//   messages.friendly(dict)                                    // numeric ids -> setting names
//   messages.watchText('Café ☕ time', 11)                      // fits the watch's 11-byte buffer

module.exports = function(messageKeys) {
    var lookup = {};
    Object.keys(messageKeys).forEach(function(name) { lookup[messageKeys[name]] = name; });

    var named = function(msg) {
        var out = {};
        Object.keys(msg).forEach(function(k) { out[(lookup[k] || k) + ' (' + k + ')'] = msg[k]; });
        return out;
    };

    // Sends msg (numeric ids, as Clay's dict is). A NACK (the watch busy with another message, or
    // its inbox still opening) is retried twice, 2 seconds apart. onDone(ok) is optional.
    var send = function(msg, onDone, retries) {
        if (!msg || !Object.keys(msg).length) { if (onDone) onDone(true); return; }
        var left = retries === undefined ? 2 : retries;
        try {
            Pebble.sendAppMessage(msg, function() {
                console.log('Sent to watch: ' + JSON.stringify(named(msg)));
                if (onDone) onDone(true);
            }, function(err) {
                console.log('Send failed (' + JSON.stringify(err && err.error || err) + ')' +
                            (left > 0 ? ', trying again' : ''));
                if (left > 0) setTimeout(function() { send(msg, onDone, left - 1); }, 2000);
                else if (onDone) onDone(false);
            });
        } catch (e) {
            console.error('Pebble.sendAppMessage threw: ' + e);
            if (onDone) onDone(false);
        }
    };

    // Removes the named settings from a numeric-keyed dict
    var strip = function(dict, names) {
        names.forEach(function(name) { delete dict[messageKeys[name]]; });
        return dict;
    };

    // Numeric-keyed dict -> setting names (unknown keys pass through)
    var friendly = function(dict) {
        var out = {};
        Object.keys(dict).forEach(function(k) { out[lookup[k] || k] = dict[k]; });
        return out;
    };

    // UTF-8 bytes of text (the watch's buffers count bytes: "é" is two, "€" three)
    var utf8Bytes = function(text) { return unescape(encodeURIComponent(text)).length; };
    // Emoji and the symbol blocks they share: the faces' fonts can't draw them. (No regex "u"
    // flag: older phone JavaScript engines.)
    var EMOJI = /\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDFFF]|\uDB40[\uDC20-\uDC7F]|[\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0E\uFE0F\u200D\u20E3]|[\uD800-\uDFFF]/g;
    // Text the watch can show in at most `bytes` bytes, cut between whole characters
    var watchText = function(text, bytes) {
        var out = '';
        var chars = Array.from(String(text || '').replace(EMOJI, '').replace(/  +/g, ' '));
        for (var i = 0; i < chars.length; i++) {
            if (utf8Bytes(out + chars[i]) > bytes) break;
            out += chars[i];
        }
        return out;
    };

    // Accents the face's font lacks -> plain letters (HybridWeather's replaceDiacritics, for
    // location names and the like; leave out for fonts that have them)
    var plainLetters = function(s) {
        return String(s || '').normalize ? String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '') : String(s || '');
    };

    return { send: send, strip: strip, friendly: friendly, named: named,
             watchText: watchText, utf8Bytes: utf8Bytes, plainLetters: plainLetters };
};
