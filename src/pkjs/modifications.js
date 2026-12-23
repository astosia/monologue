///////modifies the behaviour of the clay settings page
// Monologue's settings page: the shared framework from Tangent, with Monologue's own parts marked
// FACE:  below. Clay serialises this whole function into the page, so it can't require() anything:
// the themes and the preview's fonts come from themes.js and preview_fonts.json through index.js.
//
// What the framework does:
//   - a live preview pinned to the top of the page (position: sticky), tap or the corner icon to
//     switch it between 60% and full size (remembered), errors drawn on the preview itself
//   - tabs under the pinned preview, one group of settings at a time (remembered)
//   - landscape: the preview moves to a column on the left, the tabs stay pinned beside it
//   - "Preview watch model" (PreviewPlatformOverride) for when the watch isn't known
//   - a guard against web views "restoring" stale control values when the page reopens
//   - Android sliders that don't move when a scroll starts on them
//   - colour helpers: sunlight-corrected palette, Clay colour parsing, preset loading and
//     "My previous custom colours"
// Everything else (what the preview draws, show/hide rules) stays the face's own.

module.exports = function(minified) {
    var config = this;
    var $ = minified.$;
    var HTML = minified.HTML;

    // FACE: a short id for this face's own page storage (preview size, last tab)
    var FACE_ID = "monologue";

    // =================================================================
    // Settings helpers
    // =================================================================
    var inputOf = function(item) { return item && item.$manipulatorTarget && item.$manipulatorTarget[0]; };
    var setVisible = function(item, visible) {
        if (!item) return;
        if (visible) item.show(); else item.hide();
    };
    var getVal = function(key, fallback) {
        var item = config.getItemByMessageKey(key);
        if (!item) return fallback;
        var v = item.get();
        return (v === undefined || v === null || v === '') ? fallback : v;
    };
    var getIntVal = function(key, fallback) {
        var v = parseInt(getVal(key, fallback), 10);
        return isNaN(v) ? fallback : v;
    };
    var getBoolVal = function(key, fallback) {
        var item = config.getItemByMessageKey(key);
        if (!item) return fallback;
        return !!item.get();
    };

    // =================================================================
    // Colours
    // =================================================================
    // Pebble's reflective LCD shows the 64-colour palette more muted than its nominal RGB. This is
    // the sunlight-corrected table (developer.rebble.io's colour picker): raw hex -> as on the watch.
    var SUNLIGHT_CORRECTED = {
        "000000": "000000", "000055": "001E41", "0000AA": "004387", "0000FF": "0068CA", "005500": "2B4A2C",
        "005555": "27514F", "0055AA": "16638D", "0055FF": "007DCE", "00AA00": "5E9860", "00AA55": "5C9B72",
        "00AAAA": "57A5A2", "00AAFF": "4CB4DB", "00FF00": "8EE391", "00FF55": "8EE69E", "00FFAA": "8AEBC0",
        "00FFFF": "84F5F1", "550000": "4A161B", "550055": "482748", "5500AA": "40488A", "5500FF": "2F6BCC",
        "555500": "564E36", "555555": "545454", "5555AA": "4F6790", "5555FF": "4180D0", "55AA00": "759A64",
        "55AA55": "759D76", "55AAAA": "71A6A4", "55AAFF": "69B5DD", "55FF00": "9EE594", "55FF55": "9DE7A0",
        "55FFAA": "9BECC2", "55FFFF": "95F6F2", "AA0000": "99353F", "AA0055": "983E5A", "AA00AA": "955694",
        "AA00FF": "8F74D2", "AA5500": "9D5B4D", "AA5555": "9D6064", "AA55AA": "9A7099", "AA55FF": "9587D5",
        "AAAA00": "AFA072", "AAAA55": "AEA382", "AAAAAA": "ABABAB", "AAAAFF": "A7BAE2", "AAFF00": "C9E89D",
        "AAFF55": "C9EAA7", "AAFFAA": "C7F0C8", "AAFFFF": "C3F9F7", "FF0000": "E35462", "FF0055": "E25874",
        "FF00AA": "E16AA3", "FF00FF": "DE83DC", "FF5500": "E66E6B", "FF5555": "E6727C", "FF55AA": "E37FA7",
        "FF55FF": "E194DF", "FFAA00": "F1AA86", "FFAA55": "F1AD93", "FFAAAA": "EFB5B8", "FFAAFF": "ECC3EB",
        "FFFF00": "FFEEAB", "FFFF55": "FFF1B5", "FFFFAA": "FFF6D3", "FFFFFF": "FFFFFF"
    };
    var applySunlightCorrection = function(hex) {
        if (!hex) return hex;
        var corrected = SUNLIGHT_CORRECTED[String(hex).replace('#', '').toUpperCase()];
        return corrected ? ('#' + corrected) : hex;
    };
    // A Clay colour value (number, "#RRGGBB" or "0xRRGGBB") -> "#RRGGBB", or fallback
    var parseClayColor = function(value, fallback) {
        if (value === undefined || value === null || value === '') return fallback;
        var hex = typeof value === 'number' ? value.toString(16) : String(value).replace(/^#|^0x/i, '');
        while (hex.length < 6) hex = '0' + hex;
        if (hex.length > 6) hex = hex.slice(-6);   // a stray alpha byte
        if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
        return '#' + hex.toUpperCase();
    };
    var getColourVal = function(key, fallback) { return parseClayColor(getVal(key), fallback); };

    // The preset themes come from the face's src/pkjs/themes.js, the ONE place they're written
    // (references/colour-themes.md): index.js hands it over as Clay's userData,
    //   new Clay(clayConfig, customClay, { autoHandleEvents: false, userData: { themes: require('./themes.js') } })
    // as { colour: [ {id, name, <slot>: "RRGGBB"...} ], bw: [...] }. Never copy colours into this file.
    // PREVIEW_THEMES / PREVIEW_BW_THEMES: id -> theme, colours as "#RRGGBB" ("cu" is Custom).
    var THEMES_FILE = (config.meta && config.meta.userData && config.meta.userData.themes) || { colour: [], bw: [] };
    // FACE (optional, same as index.js's `fallbacks`): a slot a theme may leave out, and the slot
    // it borrows then. (None here.)
    var THEME_FALLBACKS = {};
    var themeTable = function(list) {
        var out = {};
        (list || []).forEach(function(t) {
            var c = {};
            Object.keys(t).forEach(function(k) { c[k] = /^[0-9a-fA-F]{6}$/.test(String(t[k])) ? "#" + t[k] : t[k]; });
            Object.keys(THEME_FALLBACKS).forEach(function(k) { if (c[k] === undefined) c[k] = c[THEME_FALLBACKS[k]]; });
            out[t.id] = c;
        });
        return out;
    };
    var PREVIEW_THEMES = themeTable(THEMES_FILE.colour);
    var PREVIEW_BW_THEMES = themeTable(THEMES_FILE.bw);
    // white and black: replace the chosen theme while a background is on (index.js's `replace`)
    var ON_BACKGROUND_THEMES = {};
    Object.keys(THEMES_FILE.onBackground || {}).forEach(function(id) {
        ON_BACKGROUND_THEMES[id] = themeTable([THEMES_FILE.onBackground[id]])[undefined];
    });

    // ---- Custom colours: show only with the custom theme; load a preset into them; remember yours
    // FACE: the custom theme's items, and which theme slot (themes.js) fills each custom picker.
    // (A face with day and night themes, like Phoenix vertical, leaves these empty and has its own
    // loaders and show/hide rule: see colour-themes.md.)
    var THEME_SELECT_KEYS = ["ThemeSelect", "BWThemeSelect"];          // colour watches / B&W watches
    var CUSTOM_COLOUR_IDS = ["CUSTOM_COLOURS_HEADING", "LOAD_PRESET", "BW_LOAD_PRESET"];
    var PRESET_TO_CUSTOM = {
        BackgroundColor1: "bg", MinutesHandColor: "hand", MinuteHandShadowColor: "shadow",
        MajorTickColor: "major", MinorTickColor: "minor", BatteryLineColor: "line", BTQTColor: "icons"
    };
    // Monologue: the text is coloured by position (and shown or hidden with it: initFaceRules)
    var CUSTOM_POSITIONS = ["Top", "Top2", "Right", "Bottom", "Bottom2", "Left"];
    var CUSTOM_POSITION_KEYS = CUSTOM_POSITIONS.map(function(name) { return "Custom" + name; });
    var isCustomTheme = function() { return getVal("ThemeSelect", "wh") === "cu"; };
    // A theme's two text colours, for what each position shows
    var positionColours = function(digits, text) {
        var out = {};
        CUSTOM_POSITIONS.forEach(function(name) { out["Custom" + name] = /^(hr|ap)$/.test(getVal("Pos" + name, "em")) ? digits : text; });
        return out;
    };
    var BW_PRESET_TO_CUSTOM = {
        BWBackgroundColor1: "bg", BWHourDigitsColor: "digits", BWMinHandBatLineColor: "hand", BWMinuteHandShadowColor: "shadow",
        BWMajorTickColor: "ticks", BWDateColor: "text", BWBTQTColor: "icons"
    };
    var BW_CUSTOM_KEYS = Object.keys(BW_PRESET_TO_CUSTOM);
    var CUSTOM_COLOUR_KEYS = Object.keys(PRESET_TO_CUSTOM).concat(CUSTOM_POSITION_KEYS, BW_CUSTOM_KEYS);

    var updateCustomColourVisibility = function() {
        var isCustom = THEME_SELECT_KEYS.some(function(key) {
            var item = config.getItemByMessageKey(key);
            return item && item.get() === "cu";
        });
        CUSTOM_COLOUR_IDS.forEach(function(id) { setVisible(config.getItemById(id), isCustom); });
        CUSTOM_COLOUR_KEYS.forEach(function(key) {
            if (key === "BatteryLineColor" || CUSTOM_POSITION_KEYS.indexOf(key) >= 0) return;   // (initFaceRules)
            setVisible(config.getItemByMessageKey(key), isCustom);
        });
    };

    var PRESET_LOADERS = [
        { id: "LOAD_PRESET", set: "colour", keys: Object.keys(PRESET_TO_CUSTOM).concat(CUSTOM_POSITION_KEYS),
          colours: function(theme) {
              var t = PREVIEW_THEMES[theme];
              if (!t) return null;
              var out = positionColours(t.digits, t.text);
              Object.keys(PRESET_TO_CUSTOM).forEach(function(k) { out[k] = t[PRESET_TO_CUSTOM[k]]; });
              return out;
          } },
        { id: "BW_LOAD_PRESET", set: "bw", keys: BW_CUSTOM_KEYS,
          colours: function(theme) {
              var t = PREVIEW_BW_THEMES[theme];
              if (!t) return null;
              var out = {};
              Object.keys(BW_PRESET_TO_CUSTOM).forEach(function(k) { out[k] = t[BW_PRESET_TO_CUSTOM[k]]; });
              return out;
          } }
    ];

    // "My previous custom colours": the custom colours as you last set them yourself, kept in the
    // hidden, phone-only CustomColourMemory setting (kept per watch by watch_settings.js), so loading
    // a preset can be undone. Colours set by loading a preset don't count.
    var loadingPreset = false;
    var readColourMemory = function() {
        var item = config.getItemByMessageKey("CustomColourMemory");
        try { return JSON.parse((item && item.get()) || "{}") || {}; } catch (err) { return {}; }
    };
    var rememberCustomColours = function(loader) {
        if (loadingPreset) return;
        var item = config.getItemByMessageKey("CustomColourMemory");
        if (!item) return;
        var memory = readColourMemory(), mine = {};
        loader.keys.forEach(function(k) {
            var it = config.getItemByMessageKey(k);
            if (it) mine[k] = it.get();
        });
        memory[loader.set] = mine;
        item.set(JSON.stringify(memory));
    };
    var loadPreset = function(loader) {
        var pick = config.getItemById(loader.id);
        var choice = pick && pick.get();
        if (!choice) return;
        var values = choice === "mine" ? readColourMemory()[loader.set] : loader.colours(choice);
        if (values && values.HourDigitsColor !== undefined && values.CustomTop === undefined) {   // (remembered before 3.4.3)
            var old = positionColours(values.HourDigitsColor, values.DateColor);
            Object.keys(old).forEach(function(k) { values[k] = old[k]; });
        }
        if (values) {
            loadingPreset = true;
            try {
                Object.keys(values).forEach(function(k) {
                    var it = config.getItemByMessageKey(k), v = values[k];
                    if (!it || v === undefined || v === null) return;
                    it.set(typeof v === 'number' ? v : parseInt(String(v).replace(/^#|^0x/i, ''), 16));
                });
            } finally {
                loadingPreset = false;
            }
        }
        pick.set("");   // back to "Choose a preset...", ready for another
    };
    var initPresetLoaders = function() {
        var memoryItem = config.getItemByMessageKey("CustomColourMemory");
        if (memoryItem) memoryItem.hide();
        PRESET_LOADERS.forEach(function(loader) {
            var pick = config.getItemById(loader.id);
            if (!pick) return;   // (only one of the two is on any watch's page)
            if (!readColourMemory()[loader.set]) rememberCustomColours(loader);   // last saved = yours
            pick.on('change', function() { loadPreset(loader); });
            loader.keys.forEach(function(k) {
                var it = config.getItemByMessageKey(k);
                if (it) it.on('change', function() { rememberCustomColours(loader); });
            });
        });
    };

    // =================================================================
    // Live preview
    // =================================================================
    // FACE: each watch's screen. geom picks the face's per-platform layout block (UIConfig in C).
    var PREVIEW_SCREENS = {
        aplite:  { w: 144, h: 168, round: false, bw: true,  geom: "bw" },
        basalt:  { w: 144, h: 168, round: false, bw: false, geom: "default" },
        chalk:   { w: 180, h: 180, round: true,  bw: false, geom: "round" },
        diorite: { w: 144, h: 168, round: false, bw: true,  geom: "bw" },
        emery:   { w: 200, h: 228, round: false, bw: false, geom: "emery" },
        flint:   { w: 144, h: 168, round: false, bw: true,  geom: "bw" },
        gabbro:  { w: 260, h: 260, round: true,  bw: false, geom: "gabbro" }
    };
    // The watch the preview shows: "Preview watch model" if set, else the connected watch
    var getPreviewScreen = function() {
        var override = getVal("PreviewPlatformOverride", "auto");
        if (override !== "auto" && PREVIEW_SCREENS[override]) return PREVIEW_SCREENS[override];
        var info = config.meta && config.meta.activeWatchInfo;
        return PREVIEW_SCREENS[info && info.platform] || PREVIEW_SCREENS.basalt;
    };

    // (Monologue's own preview is below the font helpers)

    // FACE (optional, prefer PEBBLE_FONTS below): phone fonts as base64 woff2 subsets.
    // [{ family: "MyFacePreview", b64: "..." }]. Leave empty to use system fonts.
    var PREVIEW_FONTS = [];
    // ---- The watch's own fonts (references/clay-settings-page.md, "Fonts that match the watch"):
    // the face's src/pkjs/preview_fonts.json (made by its tools/preview_fonts.py), handed over by
    // index.js as Clay's userData ({ fonts: require('./preview_fonts.json') }). Bitmap fonts (system
    // Gothic/LECO and the face's own TTF resources) are drawn with pebbleText, fctx fonts with
    // fctxText. Prefer these to PREVIEW_FONTS: a phone font is never quite the watch's.
    var PEBBLE_FONTS = (config.meta && config.meta.userData && config.meta.userData.fonts) || {};
    // Monologue: the fctx fonts' accented letters, put together as src/c/accents.c does
    var ACCENTS = (config.meta && config.meta.userData && config.meta.userData.accents) || {};
    Object.keys(ACCENTS).forEach(function(name) {
        var glyphs = (PEBBLE_FONTS[name] || {}).glyphs, set = ACCENTS[name];
        if (glyphs) Object.keys(set.letters).forEach(function(letter) {
            var a = set.letters[letter], base = glyphs[a[0]];   // [plain letter or "", outline, x or width, y]
            glyphs[letter] = base ? { d: base.d, adv: base.adv, mark: { d: set.outlines[a[1]], x: a[2], y: a[3] } } :
                                    { d: set.outlines[a[1]], adv: a[2] };
        });
    });

    // and the weather icons (tools/weather_icons.py)
    var WEATHER_ICONS = (config.meta && config.meta.userData && config.meta.userData.icons) || {};
    Object.keys(WEATHER_ICONS).forEach(function(name) {
        var glyphs = (PEBBLE_FONTS[name] || {}).glyphs, set = WEATHER_ICONS[name];
        if (glyphs) Object.keys(set.letters).forEach(function(c) {
            glyphs[c] = { d: set.outlines[set.letters[c][1]], adv: set.letters[c][2] };
        });
    });

    // Text as graphics_draw_text draws it: the watch's glyph bitmaps, the line's top at the box's
    // top, centred or right-aligned by whole pixels (as text_layout.c's prv_line_justify does).
    // Characters past the box's width aren't drawn: the watch wraps them onto a line the box has
    // no room for. Characters missing from PEBBLE_FONTS are skipped: add them to the spec.
    var pebbleText = function(ctx, str, fontName, r, colour, align) {
        var font = PEBBLE_FONTS[fontName];
        if (!font) return;
        var glyphs = [], width = 0, i;
        for (i = 0; i < str.length; i++) {
            var g = font.glyphs[str[i]];
            if (!g) continue;
            if (width + g[4] > r.w && glyphs.length) break;
            glyphs.push(g);
            width += g[4];
        }
        var x = r.x;
        if (align === "right") x += r.w - width;
        else if (align !== "left") x += Math.floor((r.w - width) / 2);
        ctx.fillStyle = colour;
        glyphs.forEach(function(g) {
            var w = g[0], h = g[1], rowNibbles = Math.ceil(w / 4), bits = g[5];
            for (var y = 0; y < h; y++) {
                for (var gx = 0; gx < w; gx++) {
                    var nib = parseInt(bits.charAt(y * rowNibbles + (gx >> 2)), 16);
                    if (nib & (8 >> (gx & 3))) ctx.fillRect(x + g[2] + gx, r.y + g[3] + y, 1, 1);
                }
            }
            x += g[4];
        });
    };

    // An fctx font at em height px, as fctx_draw_string draws it: centred on x (align "left" /
    // "right" also work) and anchored on y ("middle" = FTextAnchorMiddle, "baseline", "top").
    var fctxText = function(ctx, str, fontName, x, y, px, colour, align, anchor) {
        var font = PEBBLE_FONTS[fontName];
        if (!font) return;
        var width = 0, i, g;
        for (i = 0; i < str.length; i++) { g = font.glyphs[str[i]]; if (g) width += g.adv; }
        var dx = align === "left" ? 0 : align === "right" ? -width : -width / 2;
        var dy = anchor === "baseline" ? 0 : anchor === "top" ? font.ascent : font.ascent / 2;
        ctx.fillStyle = colour;
        if (typeof Path2D === "undefined") {   // (very old web views)
            ctx.font = "bold " + px + "px sans-serif";
            ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
            ctx.fillText(str, x + dx * px, y + dy * px);
            return;
        }
        ctx.save();
        ctx.translate(x + dx * px, y + dy * px);
        ctx.scale(px, px);
        for (i = 0; i < str.length; i++) {
            g = font.glyphs[str[i]];
            if (!g) continue;
            ctx.fill(new Path2D(g.d), "evenodd");
            if (g.mark) {
                ctx.translate(g.mark.x, g.mark.y);
                ctx.fill(new Path2D(g.mark.d), "evenodd");
                ctx.translate(-g.mark.x, -g.mark.y);
            }
            ctx.translate(g.adv, 0);
        }
        ctx.restore();
    };

    // =================================================================
    // FACE: patterned backgrounds, as Tangent's (colour watches only). Each is a map: one byte per
    // pixel saying where it sits along the pattern's colours (PicColor1-4). The watch turns the map
    // into colours with a 256-entry table and dithers to the 64 Pebble colours (backgrounds.c); this
    // does exactly the same, from its own copy of the maps. Names and default colours:
    // background_styles.json; maps: background_maps.json; both through index.js.
    // =================================================================
    var BACKGROUND_STYLES = (config.meta && config.meta.userData && config.meta.userData.backgrounds) || {};
    var BACKGROUND_MAPS = (config.meta && config.meta.userData && config.meta.userData.backgroundMaps) || {};
    var PIC_KEYS = ["PicColor1", "PicColor2", "PicColor3", "PicColor4"];
    var PIC_BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    var PICTURE_SOURCES = {};    // decoded map bytes, by name + size
    var BG_PICTURE_CACHE = {};   // finished canvases, by style + size + colours

    // ---- colour table: the same integer arithmetic as prv_build_picture_lut (backgrounds.c) ----
    var picStep = function(a, b, num, den) {
        return b >= a ? a + Math.floor((b - a) * num / den) : a - Math.floor((a - b) * num / den);
    };
    var picToHsv = function(c) {
        var r = c[0], g = c[1], b = c[2];
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        var s = mx ? Math.floor(d * 255 / mx) : 0, h;
        if (d === 0) h = 0;
        else if (mx === r) h = g >= b ? Math.floor(256 * (g - b) / d) : 1536 - Math.floor(256 * (b - g) / d);
        else if (mx === g) h = b >= r ? 512 + Math.floor(256 * (b - r) / d) : 512 - Math.floor(256 * (r - b) / d);
        else h = r >= g ? 1024 + Math.floor(256 * (r - g) / d) : 1024 - Math.floor(256 * (g - r) / d);
        return [h % 1536, s, mx];
    };
    var picFromHsv = function(h, s, v) {
        var region = Math.floor(h / 256), f = h % 256;
        var p = Math.floor(v * (255 - s) / 255);
        var q = Math.floor(v * (255 - Math.floor(s * f / 256)) / 255);
        var t = Math.floor(v * (255 - Math.floor(s * (256 - f) / 256)) / 255);
        return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][region];
    };
    var picBlend = function(a, b, num, den) {
        var A = picToHsv(a), B = picToHsv(b);
        if (A[1] === 0) A[0] = B[0];
        if (B[1] === 0) B[0] = A[0];
        var dh = B[0] - A[0];
        if (dh > 768) dh -= 1536; else if (dh < -768) dh += 1536;
        var h = dh >= 0 ? A[0] + Math.floor(dh * num / den) : A[0] - Math.floor(-dh * num / den);
        h = (h + 1536) % 1536;
        return picFromHsv(h, picStep(A[1], B[1], num, den), picStep(A[2], B[2], num, den));
    };
    // A rose colour: `pos` along the stops (left side 0..127 via stop 2, right side 128..255 via
    // stop 3), lightened by `white`, darkened to `value`.
    var rainbowColour = function(stops, pos, white, value) {
        var mid = pos >= 128 ? stops[2] : stops[1], q = pos & 127;
        var c = 2 * q <= 127 ? picBlend(stops[0], mid, 2 * q, 127) : picBlend(mid, stops[3], 2 * q - 127, 127);
        return c.map(function(x) { return Math.floor((x + Math.floor((255 - x) * white / 255)) * value / 255); });
    };

    // style 2 rose, 3+ finishes; stops: 4 x [r, g, b]; table: rainbow bytes or null
    var buildPictureLut = function(style, stops, table) {
        var lut = new Uint8Array(768);
        for (var b = 0; b < 256; b++) {
            var c;
            if (style >= 3) {
                // shadow (black, or sunburst's colour 2) -> main -> highlight
                var m = stops[0], hi = stops[1], sh = style === 3 ? stops[1] : [0, 0, 0];
                c = b <= 128 ? [picStep(sh[0], m[0], b, 128), picStep(sh[1], m[1], b, 128), picStep(sh[2], m[2], b, 128)]
                             : [picStep(m[0], hi[0], b - 128, 127), picStep(m[1], hi[1], b - 128, 127),
                                picStep(m[2], hi[2], b - 128, 127)];
            } else {
                var pos = table[b * 3], white = table[b * 3 + 1], value = table[b * 3 + 2];
                c = rainbowColour(stops, pos, white, value);
            }
            for (var k = 0; k < 3; k++) lut[b * 3 + k] = Math.floor((c[k] * 48 + 127) / 255);
        }
        return lut;
    };

    // Map bytes for one background at one size: {mode, w, h, bytes, table}, null while the
    // embedded PNG is loading (the preview redraws when it's ready), undefined if missing.
    var getPictureSource = function(name, w, h) {
        var set = BACKGROUND_MAPS[name];
        var label = set && (set.tile ? "tile" : w + "x" + h);
        var entry = set && set[label];
        if (!entry) return undefined;
        var key = name + ":" + label;
        var src = PICTURE_SOURCES[key];
        if (src) return src.bytes ? src : null;
        src = PICTURE_SOURCES[key] = { mode: entry[0] };
        if (entry[2]) {
            var bin = atob(entry[2]);
            src.table = new Uint8Array(bin.length);
            for (var i = 0; i < bin.length; i++) src.table[i] = bin.charCodeAt(i);
        }
        var img = new Image();
        img.onload = function() {
            try {
                var cv = document.createElement('canvas');
                cv.width = img.naturalWidth;
                cv.height = img.naturalHeight;
                var g2 = cv.getContext('2d');
                g2.drawImage(img, 0, 0);
                var px = g2.getImageData(0, 0, cv.width, cv.height).data;
                var bytes = new Uint8Array(cv.width * cv.height);
                for (var j = 0; j < bytes.length; j++) bytes[j] = px[j * 4];
                src.w = cv.width;
                src.h = cv.height;
                src.bytes = bytes;
                drawPreview();
            } catch (err) {
                console.error("Couldn't read background map " + key + ":", err);
            }
        };
        img.src = entry[1];
        return null;
    };

    // The map byte for every screen pixel (as background_draw reads it)
    var expandPictureMap = function(src, w, h) {
        var out = new Uint8Array(w * h), sw = src.w, sh = src.h, b = src.bytes;
        for (var y = 0; y < h; y++) {
            var sy = src.mode === 0 ? y : (src.mode === 3 ? y % sh : y >> 1);
            if (sy >= sh) sy = sh - 1;
            var k2 = (y & 1) ? sy + 1 : sy - 1;
            if (k2 < 0) k2 = 0;
            if (k2 >= sh) k2 = sh - 1;
            for (var x = 0; x < w; x++) {
                var s;
                if (src.mode === 0) s = b[sy * sw + Math.min(x, sw - 1)];
                else if (src.mode === 2) s = b[sy * sw + Math.min(x >> 1, sw - 1)];
                else if (src.mode === 3) s = b[sy * sw + x % sw];
                else {
                    var j = Math.min(x >> 1, sw - 1);
                    var j2 = (x & 1) ? j + 1 : j - 1;
                    if (j2 < 0) j2 = 0;
                    if (j2 >= sw) j2 = sw - 1;
                    var near = 3 * b[sy * sw + j] + b[k2 * sw + j];
                    var far = 3 * b[sy * sw + j2] + b[k2 * sw + j2];
                    s = (3 * near + far + 8) >> 4;
                }
                out[y * w + x] = s;
            }
        }
        return out;
    };

    var hexToRgbArray = function(hex) {
        var n = parseInt(hex.replace('#', ''), 16);
        // the watch only has 4 levels per channel (GColorFromHEX keeps the top 2 bits)
        return [((n >> 22) & 3) * 85, ((n >> 14) & 3) * 85, ((n >> 6) & 3) * 85];
    };

    // The colours picked for the background (PicColor1-4), falling back to the style's own
    var pictureStops = function(style) {
        var info = BACKGROUND_STYLES[String(style)] || { defaults: ["FFFFFF", "FFFFFF"] };
        return PIC_KEYS.map(function(key, i) {
            var fallback = '#' + (info.defaults[i] || info.defaults[info.defaults.length - 1]);
            return hexToRgbArray(getColourVal(key, fallback));
        });
    };

    // Sunlight correction for pictures, same table as every other colour in the preview
    // (SUNLIGHT_CORRECTED). Indexed by palette position: (R/85)*16 + (G/85)*4 + B/85.
    var SUNLIGHT_RGB = (function() {
        var table = [];
        for (var i = 0; i < 64; i++) {
            var raw = [Math.floor(i / 16), Math.floor(i / 4) % 4, i % 4].map(function(n) {
                var hx = (n * 85).toString(16).toUpperCase();
                return hx.length < 2 ? "0" + hx : hx;
            }).join("");
            var c = SUNLIGHT_CORRECTED[raw];
            table.push([parseInt(c.substr(0, 2), 16), parseInt(c.substr(2, 2), 16), parseInt(c.substr(4, 2), 16)]);
        }
        return table;
    })();

    // What to draw for BackgroundStyle `style` at this screen size (sunlight corrected), or
    // null for the flat colour (also while its map is still loading).
    var buildBackgroundPicture = function(style, w, h) {
        var info = BACKGROUND_STYLES[String(style)];
        if (!info) return null;
        var stops = pictureStops(style);
        var cacheKey = style + ":" + w + "x" + h + ":" + stops.join(",");
        if (BG_PICTURE_CACHE[cacheKey]) return BG_PICTURE_CACHE[cacheKey];
        var src = getPictureSource(info.name, w, h);
        if (!src) return null;

        var lut = buildPictureLut(style, stops, src.table);
        var map = expandPictureMap(src, w, h);
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var gctx = canvas.getContext('2d');
        var img = gctx.createImageData(w, h);
        for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
                var e = map[y * w + x] * 3, t = PIC_BAYER[y & 3][x & 3];
                var idx = ((lut[e] + t) >> 4) * 16 + ((lut[e + 1] + t) >> 4) * 4 + ((lut[e + 2] + t) >> 4);
                var c = SUNLIGHT_RGB[idx], o = (y * w + x) * 4;
                img.data[o] = c[0];
                img.data[o + 1] = c[1];
                img.data[o + 2] = c[2];
                img.data[o + 3] = 255;
            }
        }
        gctx.putImageData(img, 0, 0);
        BG_PICTURE_CACHE[cacheKey] = canvas;
        return canvas;
    };

    // The rose for the preview, drawn at the preview's own resolution (scale x the watch's) so
    // the petals have smooth edges, and each petal in one solid colour: the average of what its
    // dithered pixels look like in sunlight. (Drawing the watch's dithered pixels blown up by a
    // non-whole amount looked blotchy on phones.) Same petal geometry as the watch's map
    // (rose_map in tools/make_backgrounds.py), same colour arithmetic.
    var ROSE_PREVIEW_CACHE = {};
    var buildRosePreview = function(w, h, scale) {
        var stops = pictureStops(2);
        var key = w + "x" + h + "@" + scale + ":" + stops.join(",");
        if (ROSE_PREVIEW_CACHE[key]) return ROSE_PREVIEW_CACHE[key];
        var W = Math.round(w * scale), H = Math.round(h * scale);
        var canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        var gctx = canvas.getContext('2d');
        var img = gctx.createImageData(W, H);
        var n = 24, pale = 0.12, darkEdge = 0.45, paleReach = 0.6;
        var cx = (w - 1) / 2, cy = (h - 1) / 2;
        var maxR = Math.sqrt(cx * cx + cy * cy), r0 = maxR / 2, step = 2 * Math.PI / n;
        var clip = function(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
        var petalColours = {};
        var petalColour = function(pos, white, value) {
            var k = (pos * 256 + white) * 256 + value;
            if (petalColours[k]) return petalColours[k];
            var c = rainbowColour(stops, pos, white, value).map(function(x) { return Math.floor((x * 48 + 127) / 255); });
            var sum = [0, 0, 0];
            for (var t = 0; t < 16; t++) {
                var sc = SUNLIGHT_RGB[((c[0] + t) >> 4) * 16 + ((c[1] + t) >> 4) * 4 + ((c[2] + t) >> 4)];
                sum[0] += sc[0]; sum[1] += sc[1]; sum[2] += sc[2];
            }
            return (petalColours[k] = [sum[0] / 16, sum[1] / 16, sum[2] / 16]);
        };
        for (var Y = 0; Y < H; Y++) {
            for (var X = 0; X < W; X++) {
                var dx = (X + 0.5) / scale - 0.5 - cx, dy = (Y + 0.5) / scale - 0.5 - cy;
                var r = Math.sqrt(dx * dx + dy * dy), th = Math.atan2(dy, dx);
                var alpha = Math.acos(clip(r / (2 * r0), 0, 1));
                var uc = Math.floor((th - alpha) / step) + 0.5, vc = Math.floor((th + alpha) / step) + 0.5;
                var thC = (uc + vc) * step / 2;
                var rn = 2 * r0 * Math.cos(clip((vc - uc) * step / 2, 0, Math.PI / 2)) / maxR;
                var signed = ((((thC + 1.5 * Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
                var d = Math.abs(signed) / Math.PI;
                var sat = clip(pale + (rn / paleReach) * (1 - pale), pale, 1);
                var val = 1 - darkEdge * clip((rn - 0.5) / 0.5, 0, 1);
                var col = petalColour(Math.round(d * 127) + (signed < 0 ? 0 : 128),
                                      Math.round((1 - sat) * 255), Math.round(val * 255));
                var o = (Y * W + X) * 4;
                img.data[o] = col[0];
                img.data[o + 1] = col[1];
                img.data[o + 2] = col[2];
                img.data[o + 3] = 255;
            }
        }
        gctx.putImageData(img, 0, 0);
        ROSE_PREVIEW_CACHE[key] = canvas;
        return canvas;
    };

    // Background picture colours: how many show and what they're called depends on the
    // background (the rose has four colours, the finishes a main colour and a highlight).
    var PIC_LABELS = {
        rose: ["Top colour", "Left colour (9 o'clock)", "Right colour (3 o'clock)", "Bottom colour"],
        sunburst: ["Main colour", "Shadow colour"],
        fume: ["Colour (fades to black)"],
        finish: ["Main colour", "Highlight colour"]
    };

    var setItemLabel = function(item, text) {
        try {
            var el = item.$element && item.$element[0];
            var label = el && el.querySelector('.label');
            if (label) label.textContent = text;
        } catch (err) {
            // keep Clay's own label
        }
    };

    // Each background remembers its own colours: they're kept (in the hidden PicColorMemory
    // setting, phone-only) whenever they change, and brought back when that background is
    // picked again. A background that's never been changed starts with its own defaults, and
    // "Reset background colours" puts the current one back to them.
    var picStyle = null;          // the background the pickers currently show

    var readPicMemory = function() {
        var item = config.getItemByMessageKey("PicColorMemory");
        try { return JSON.parse((item && item.get()) || "{}") || {}; } catch (err) { return {}; }
    };
    var writePicMemory = function(memory) {
        var item = config.getItemByMessageKey("PicColorMemory");
        if (item) item.set(JSON.stringify(memory));
    };
    var currentPicColours = function() {
        return PIC_KEYS.map(function(key) {
            var item = config.getItemByMessageKey(key);
            return item ? item.get() : null;
        });
    };
    var setPicColours = function(values) {
        PIC_KEYS.forEach(function(key, i) {
            var item = config.getItemByMessageKey(key);
            if (item && values[i] !== undefined && values[i] !== null) item.set(values[i]);
        });
    };
    var defaultPicColours = function(info) {
        return PIC_KEYS.map(function(key, i) {
            return parseInt(info.defaults[i] || info.defaults[info.defaults.length - 1], 16);
        });
    };
    var rememberPicColours = function() {
        if (!picStyle || !BACKGROUND_STYLES[picStyle]) return;
        var memory = readPicMemory();
        memory[picStyle] = currentPicColours();
        writePicMemory(memory);
    };

    // Shows the pickers this background uses, with its names for them. switching: the
    // background has just been changed, so bring back its remembered (or default) colours.
    var updatePictureColourItems = function(switching) {
        var styleItem = config.getItemByMessageKey("BackgroundStyle");
        if (!styleItem) return;   // B&W watches have no pictures
        var style = String(parseInt(styleItem.get(), 10));
        var info = BACKGROUND_STYLES[style];
        var labels = info ? (PIC_LABELS[info.name] || PIC_LABELS.finish) : [];
        if (switching && info) {
            var remembered = readPicMemory()[style];
            if (remembered && remembered.length !== PIC_KEYS.length) remembered = null;   // (from a version with more)
            picStyle = null;                               // don't record while swapping
            setPicColours(remembered || defaultPicColours(info));
        }
        picStyle = style;
        PIC_KEYS.forEach(function(key, i) {
            var item = config.getItemByMessageKey(key);
            if (!item) return;
            var show = i < labels.length;
            setVisible(item, show);
            if (show) setItemLabel(item, labels[i]);
        });
        setVisible(config.getItemById("PIC_COLOURS_RESET"), labels.length > 0);
    };

    var resetPictureColours = function() {
        var info = picStyle && BACKGROUND_STYLES[picStyle];
        if (!info) return;
        setPicColours(defaultPicColours(info));
        rememberPicColours();
        drawPreview();
    };

    var initBackgrounds = function() {
        var styleItem = config.getItemByMessageKey("BackgroundStyle");
        if (!styleItem) return;   // black & white watches
        config.getItemByMessageKey("PicColorMemory").hide();
        // a background that's no longer offered (the painted rainbow) shows, and saves, as flat
        if (!BACKGROUND_STYLES[String(styleItem.get())] && String(styleItem.get()) !== "0") {
            styleItem.set("0");
            acceptPageChanges(["BackgroundStyle"]);
        }
        styleItem.on('change', function() { updatePictureColourItems(true); });
        PIC_KEYS.forEach(function(key) {
            var item = config.getItemByMessageKey(key);
            if (item) item.on('change', rememberPicColours);
        });
        var reset = config.getItemById("PIC_COLOURS_RESET");
        if (reset) reset.on('click', resetPictureColours);
        updatePictureColourItems(false);
        rememberPicColours();     // the colours saved last time belong to the saved background
    };

    // =================================================================
    // FACE: Monologue's preview. A copy of the watch's drawing (Monologue.c), step for step and with
    // the same whole-number maths, so it shows what the watch will. Change both together.
    // =================================================================
    // layout.h's numbers. slot: top, right, bottom, left, each
    //   [x, digits y, AM/PM y, battery y, battery y without the line, line y, logo y, weekday x, day x, date y]
    // text: sizes of the digits, battery and AM/PM, date, logo.
    var LAYOUTS = {
        "emery": {
            slot: [
                [100,  57,  57,  52,  58,  66,  70,  88, 121,  57],   // top
                [150, 114, 114, 100, 106, 114, 118, 142, 175, 110],   // right
                [100, 171, 171, 157, 163, 172, 176,  88, 121, 164],   // bottom
                [ 50, 114, 114, 100, 106, 114, 118,  37,  70, 110],   // left
            ],
            text: [36, 14, 12, 10], battery_line: 63, logo_wrap: 8, bt_y: 139, qt_y: 138, icon_alone_x: 100, bt_x: 86, qt_x: 114, hand_inset: 1, dial_corner: 20, major_w: 86, major_h: 100, minor_w: 90, minor_h: 104, centre: 9, inner_centre: 2, back_len: 28
        },
        "gabbro": {
            slot: [
                [130,  65,  65,  52,  58,  66,  71, 118, 151,  65],   // top
                [195, 130, 130, 116, 122, 130, 134, 172, 205, 126],   // right
                [130, 195, 195, 180, 186, 195, 200, 118, 151, 189],   // bottom
                [ 65, 130, 130, 116, 122, 130, 134,  60,  93, 126],   // left
            ],
            text: [46, 14, 12, 10], battery_line: 63, logo_wrap: 18, bt_y: 164, qt_y: 163, icon_alone_x: 130, bt_x: 116, qt_x: 144, hand_inset: 11, centre: 11, inner_centre: 3, back_len: 32
        },
        "bw": {
            slot: [
                [ 72,  27,  36,  36,  40,  49,  52,  64,  87,  37],   // top
                [108,  69,  78,  71,  75,  84,  87,  98, 121,  79],   // right
                [ 72, 111, 120, 112, 116, 125, 128,  64,  87, 123],   // bottom
                [ 36,  69,  78,  71,  75,  84,  87,  30,  53,  79],   // left
            ],
            text: [24, 10, 9, 8], battery_line: 51, logo_wrap: 12, bt_y: 119, qt_y: 121, icon_alone_x: 0, bt_x: 33, qt_x: 114, hand_inset: 1, dial_corner: 15, major_w: 62, major_h: 72, minor_w: 66, minor_h: 76, centre: 7, inner_centre: 1, back_len: 22
        },
        "round": {
            slot: [
                [ 90,  45,  45,  38,  42,  49,  53,  81, 106,  45],   // top
                [135,  90,  90,  79,  83,  90,  94, 119, 144,  87],   // right
                [ 90, 135, 135, 124, 128, 135, 139,  81, 106, 129],   // bottom
                [ 45,  90,  90,  79,  83,  90,  94,  45,  70,  87],   // left
            ],
            text: [28, 10, 9, 8], battery_line: 51, logo_wrap: 12, bt_y: 105, qt_y: 106, icon_alone_x: 90, bt_x: 80, qt_x: 100, hand_inset: 11, centre: 7, inner_centre: 1, back_len: 22
        },
        "default": {
            slot: [
                [ 72,  42,  42,  38,  42,  49,  53,  63,  88,  42],   // top
                [108,  84,  84,  73,  77,  84,  88,  97, 122,  81],   // right
                [ 72, 126, 126, 115, 119, 126, 129,  63,  88, 125],   // bottom
                [ 36,  84,  84,  73,  77,  84,  88,  30,  55,  81],   // left
            ],
            text: [24, 10, 9, 8], battery_line: 51, logo_wrap: 12, bt_y: 119, qt_y: 121, icon_alone_x: 0, bt_x: 33, qt_x: 114, hand_inset: 1, dial_corner: 15, major_w: 62, major_h: 72, minor_w: 66, minor_h: 76, centre: 7, inner_centre: 1, back_len: 22
        }
    };
    var ROLE = { digits: 0, battery: 1, date: 2, logo: 3 };
    var SLOT_NAMES = ["Top", "Right", "Bottom", "Left"];
    var OWN_COLOURS = SLOT_NAMES.concat(["Top2", "Bottom2"]), OWN_COLOUR_KEYS = [];
    OWN_COLOURS.concat("Line").forEach(function(name) { OWN_COLOUR_KEYS.push("OwnColour" + name, "Colour" + name); });
    var X = 0, DIGITS_Y = 1, AMPM_Y = 2, BATTERY_Y = 3, BATTERY_ALONE_Y = 4, LINE_Y = 5, LOGO_Y = 6, WEEKDAY_X = 7, DAY_X = 8, DATE_Y = 9;
    var BITMAP_CAP_MIDDLE = { C: [31, 13, 11, 10], J: [29, 12, 11, 10] };   // half pixels
    var ICON_MIDDLE = 16;                                                   // (the weather icons')
    var CAP_HEIGHT = { C: 806 / 1152, J: 904 / 1152 };                      // of the em, as in the .ffont files
    var FIX = 16;
    var idiv = function(a, b) { var q = a / b; return q < 0 ? Math.ceil(q) : Math.floor(q); };   // C's division

    // What the preview shows: 9:50 (a single-figure hour, so the leading zero settings show),
    // Wednesday 30 September (week 40), 80% battery, both icons
    var SAMPLE = { hour: 9, minute: 50, weekday: 3, month: 8, day: 30, week: 40, battery: 80, ampm: "AM", steps: 6432,
                   sunrise: 7 * 60 + 2, sunset: 18 * 60 + 41 };   // (weather: weatherText)
    var APP_TEXTS = (config.meta && config.meta.userData && config.meta.userData.appTexts) || [];   // as the watch last got them
    // weekday.c's and month.c's names (date_names.json, through index.js), by language
    var DATE_NAMES = (config.meta && config.meta.userData && config.meta.userData.dates) || {};
    var WEEK_WORDS = { es: "SEM", fr: "SEM", pt: "SEM", it: "SETT", de: "KW", sv: "V", da: "UGE", no: "UKE", nb: "UKE", fi: "VK", nl: "WK" };
    var DATE_KEYS = ["DateTop", "DateRight", "DateBottom", "DateLeft"];
    var FALLBACK_NAMES = { weekdays: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
                           months: ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] };
    // prv_date_text: a date in one of the formats
    var dateText = function(m, format, shortMonth, weekday, month, day, week) {
        var name = m.names.months[month];
        if (shortMonth) name = name.slice(0, 3);
        return [m.names.weekdays[weekday] + " " + day, name + " " + day, day + " " + name, String(day), (day < 10 ? "0" : "") + day,
                (WEEK_WORDS[m.language] || "WK") + " " + week, m.names.weekdays[weekday], name][format];
    };

    // 12h or 24h: the page can't ask the watch, so the preview opens on 12h and the switch under it
    // changes it. The leading zero settings each belong to one of the two, so changing one switches
    // to its clock (initFaceRules).
    var preview24h = false;
    var clockButtons = null;
    var showClock = function(is24h) {
        preview24h = is24h;
        if (clockButtons) clockButtons.forEach(function(b) {
            var on = b.is24h === is24h;
            b.el.style.background = on ? "#ff4700" : "#484848";
            b.el.style.color = on ? "#fff" : "#bbb";
            b.el.setAttribute("aria-pressed", on ? "true" : "false");
        });
        drawPreview();
    };

    var getPreviewModel = function() {
        var screen = getPreviewScreen();
        var bw = screen.bw;
        var L = LAYOUTS[screen.geom];
        var theme = (bw ? PREVIEW_BW_THEMES : PREVIEW_THEMES)[getVal(bw ? "BWThemeSelect" : "ThemeSelect", "wh")];
        var background = !bw && BACKGROUND_STYLES[String(getIntVal("BackgroundStyle", 0))];
        if (theme && background) theme = ON_BACKGROUND_THEMES[background.onTop] || theme;
        var map = bw ? BW_PRESET_TO_CUSTOM : PRESET_TO_CUSTOM;
        var c = {};
        Object.keys(map).forEach(function(key) {
            var colour = theme ? theme[map[key]] : getColourVal(key, "#000000");
            c[map[key]] = bw ? colour : applySunlightCorrection(colour);
        });
        if (!bw && theme) {   // (Custom has a colour for each position instead: slotColours)
            c.digits = applySunlightCorrection(theme.digits);
            c.text = applySunlightCorrection(theme.text);
        }
        if (bw) { c.major = c.minor = c.ticks; c.line = c.hand; }
        var shadowOn = getBoolVal(bw ? "BWShadowOn" : "ShadowOn", true);
        if (!shadowOn) c.shadow = c.bg;
        var m = {
            w: screen.w, h: screen.h, round: screen.round, bw: bw, colours: c, L: L,
            background: bw ? 0 : getIntVal("BackgroundStyle", 0),
            scales: getVal("PreviewPlatformOverride", "auto") === "aplite" ? false : !!config.getItemByMessageKey("SizeTop"),
            font: String(getVal("Font", "1")) === "2" ? "J" : "C",
            roundDial: screen.round || getBoolVal("ForegroundShape", true),
            digitalHour: getBoolVal("DigitalHour", true),
            major: getBoolVal("showMajorTick", true), minor: getBoolVal("showMinorTick", true),
            minorCount: getIntVal("MinorTickCount", 60),
            battery: getBoolVal("EnableBattery", true),
            batteryLine: getBoolVal("EnableBatteryLine", true),   // (m.line is each position's line of text)
            icons: getBoolVal("ShowBTQTIcons", true),
            thickness: getIntVal("HandThickness", 2), centre: getIntVal("CentreSize", L.centre),
            inner: getIntVal("InnerCentreSize", L.inner_centre), end: getIntVal("BackSize", 4), endLength: getIntVal("BackLen", L.back_len)
        };
        m.shows = SLOT_NAMES.map(function(n, i) { return getVal("Pos" + n, ["lo", "ap", "dt", "hr"][i]); });
        if (!m.scales) m.shows = m.shows.map(function(s) { return isLine(s) ? "em" : s; });   // (aplite hasn't got them)
        // the top and bottom positions' second lines (prv_second_shows)
        m.second = SLOT_NAMES.map(function(n, i) {
            if ((i !== 0 && i !== 2) || (screen.geom !== "emery" && screen.geom !== "gabbro")) return null;
            var second = getVal("Pos" + n + "2", "em");
            return second === "em" || ["hr", "lo", "em"].indexOf(m.shows[i]) >= 0 ? null : second;
        });
        m.secondDate = SLOT_NAMES.map(function(n) { return getIntVal("Date" + n + "2", 0); });
        m.lineAt = getIntVal("BatteryLineAt", 0);
        m.zone = getVal("TimeZone", "UTC");
        m.zoneLabel = fontText(m.font + (m.bw ? "8" : ""), String(getVal("TZLabel", "")).toUpperCase()).slice(0, 3).trim();
        m.zoneAmPm = getBoolVal("TZShowAMPM", false);   // (and after sunrise, sunset and complications' times)
        m.narrow = [];
        m.stepSeparator = getIntVal("StepSeparator", 0);
        m.sizes = SLOT_NAMES.map(function(n) { return m.scales ? getIntVal("Size" + n, 100) : 100; });
        m.logoText = fontText(m.font + (m.bw ? "8" : ""), String(getVal("LogoText", "monologue"))).slice(0, 17) || "monologue";
        m.shadow = shadowOn || !m.background;   // (a gap round the hand would show on a pattern)
        m.is24h = preview24h;
        m.zero = preview24h ? !getBoolVal("RemoveZero24h", false) : getBoolVal("AddZero12h", false);
        var zero = preview24h ? !getBoolVal("RemoveZero24h", false) : getBoolVal("AddZero12h", false);
        var hour = (zero && SAMPLE.hour < 10 ? "0" : "") + SAMPLE.hour;
        m.digits = m.digitalHour ? hour : (SAMPLE.minute < 10 ? "0" : "") + SAMPLE.minute;
        // the date language, or with "auto" the watch's own (as weekday.c: whole locales only)
        var locale = getVal("DateLanguage", "auto"), info = config.meta && config.meta.activeWatchInfo;
        if (locale === "auto") locale = (info && info.language) || "en_US";
        m.language = locale.slice(0, 2);
        var known = ["es_ES", "fr_FR", "de_DE", "it_IT", "pt_PT", "sv_SE", "nl_NL", "da_DK", "no_NO", "fi_FI"].indexOf(locale) >= 0;
        m.names = DATE_NAMES[known ? m.language : "en"] || FALLBACK_NAMES;
        m.dates = DATE_KEYS.map(function(key) { return getIntVal(key, 0); });
        placeSlots(m);
        m.iconRaise = iconRaise(m);
        return m;
    };

    // ---- Sizes (prv_slot_box, prv_box_fits, prv_fit_slot): 16ths of a pixel, as on the watch
    var textWidth = function(m, role, text) {
        var glyphs = (PEBBLE_FONTS[m.font] || { glyphs: {} }).glyphs, width = 0;
        for (var i = 0; i < text.length; i++) { if (glyphs[text[i]]) width += Math.round(glyphs[text[i]].adv * 1152); }
        return idiv(width * m.L.text[role] * FIX, 1152);
    };
    var capHeight = function(m, role) { return idiv(Math.round(CAP_HEIGHT[m.font] * 1152) * m.L.text[role] * FIX, 1152); };
    var capMiddle = function(m, role, y, fromMiddle) {
        if (m.bw) return y * FIX + BITMAP_CAP_MIDDLE.C[role] * FIX / 2;
        return y * FIX + idiv(m.L.text[role] * FIX * (fromMiddle ? 58 : 519), 1152);
    };
    var dateX = function(m, l, day) {
        var closer = m.font === "J" ? idiv(m.L.text[ROLE.date], m.bw ? 8 : 4) : 0;
        return day ? l[DAY_X] - closer : l[WEEKDAY_X] + closer;
    };
    var wrapLogo = function(m) {   // [line] or [line 1, line 2]
        if (m.logoText.length <= m.L.logo_wrap) return [m.logoText];
        for (var i = m.L.logo_wrap; i > 0; i--) {
            if (m.logoText[i] === ' ') return [m.logoText.slice(0, i), m.logoText.slice(i + 1)];
        }
        return [m.logoText];
    };
    var showsBattery = function(m, slot) { return m.shows[slot] === "lo" || m.shows[slot] === "ba"; };
    var showsLogo = function(m, slot) { return m.shows[slot] === "lo" || m.shows[slot] === "lg"; };
    var logoWidth = function(m, slot, text) {   // prv_logo_width
        var oneWord = text.indexOf(" ") < 0;
        if (slot === 0 || slot === 2) return oneWord ? 100 : 68;
        return oneWord ? m.w / 2 : m.w / 2 - 8;
    };
    var secondLogoLine = function(m, slot) {   // prv_logo_second_line
        if (m.bw && m.sizes[slot] === 100) { var b = bitmapLogoLines(m, slot); return (b.lines.length - 1) * b.height * FIX; }
        return wrapLogo(m)[1] !== undefined ? (m.L.text[ROLE.logo] + 2) * FIX : 0;
    };
    var batteryLogoExtent = function(m, slot, l) {   // prv_battery_logo_extent
        var capPct = m.font === "J" ? 78 : 70, middle, half;
        var value = showsBattery(m, slot) && m.battery, line = showsBattery(m, slot) && m.batteryLine;
        var e = { top: (l[LINE_Y] + 1) * FIX, bottom: (l[LINE_Y] + 1) * FIX };
        if (value) {
            middle = capMiddle(m, ROLE.battery, line ? l[BATTERY_Y] : l[BATTERY_ALONE_Y], false);
            half = idiv(m.L.text[ROLE.battery] * FIX * capPct, 200);
            e.top = middle - half;
            if (!line) e.bottom = middle + half;
        }
        if (line) { e.bottom += FIX; if (!value) e.top -= FIX; }
        if (showsLogo(m, slot)) {
            middle = capMiddle(m, ROLE.logo, l[LOGO_Y], false);
            half = idiv(m.L.text[ROLE.logo] * FIX * capPct, 200);
            if (!value && !line) e.top = middle - half;
            e.bottom = middle + half + secondLogoLine(m, slot);
        }
        return e;
    };
    // Bitmap fonts: weather icons are in one of their own (prv_next_piece, prv_piece_width)
    var pieces = function(text) {
        var out = text.match(/[\uf000-\uf0ff]|[^\uf000-\uf0ff]+/g) || [];
        return out.map(function(t, i) { return { text: t, icon: hasIcon(t), last: i === out.length - 1 }; });
    };
    var pieceWidth = function(m, role, p) {
        var font = PEBBLE_FONTS[p.icon ? "W13" : m.font + m.L.text[role]], w = 0;
        for (var i = 0; i < p.text.length; i++) { var g = font && font.glyphs[p.text[i]]; if (g) w += g[4]; }
        return w + (p.icon && !p.last ? 2 : 0);
    };
    // Widths as the position is drawn: bitmap fonts at 100% on black & white watches (prv_width)
    var drawnWidth = function(m, slot, role, text) {
        if (!m.bw || m.sizes[slot] !== 100) return textWidth(m, role, text);
        var font = PEBBLE_FONTS[m.font + m.L.text[role]], w = 0;
        if (hasIcon(text)) pieces(text).forEach(function(p) { w += pieceWidth(m, role, p); });
        else for (var i = 0; i < text.length; i++) { var g = font && font.glyphs[text[i]]; if (g) w += g[4]; }
        return w * FIX;
    };
    var widestDate = function(m, slot, role) {
        var widest = 0;
        for (var i = 0; i < 12; i++) widest = Math.max(widest, drawnWidth(m, slot, role, dateText(m, m.dates[slot], m.shortMonth[slot], i % 7, i, 30, 30)));
        return widest;
    };
    var placeDate = function(m, slot, l) {   // prv_place_date
        m.dateRole[slot] = ROLE.date;
        m.shortMonth[slot] = false;
        if (!m.dates[slot] || slot === 0 || slot === 2) return;
        var half = m.w / 2, inner = m.centre + 3;
        var outer = (m.round ? half - 16 : m.roundDial ? half - 3 : m.L.major_w) - 1;
        var width = idiv(widestDate(m, slot, ROLE.date), FIX) + 1;
        if (width > outer - inner) {
            m.shortMonth[slot] = true;
            width = idiv(widestDate(m, slot, ROLE.date), FIX) + 1;
        }
        if (width > outer - inner) {
            m.dateRole[slot] = ROLE.logo;
            width = idiv(widestDate(m, slot, ROLE.logo), FIX) + 1;
        }
        if (addedLine(m, slot)) width = Math.max(width, m.L.battery_line);
        var fromMiddle = slot === 1 ? l[X] - half : half - l[X], halfWidth = idiv(width, 2);
        if (fromMiddle - halfWidth < inner) fromMiddle = inner + halfWidth;
        if (fromMiddle + halfWidth > outer) fromMiddle = outer - halfWidth;
        l[X] = slot === 1 ? half + fromMiddle : half - fromMiddle;
    };
    // ---- Steps, the second time zone, the Pebble app's complications: a line of text each
    var isLine = function(shows) { return /^(st|tz|p[1-5]|we|wi|wt|fi|hl|fc|sn|ss|mo)$/.test(shows); };
    var iconStep = function(m, role, above, below) {   // prv_icon_step
        return idiv(m.L.text[role] * (above ? 4 : 2), 5) + idiv(m.L.text[role] * (below ? 4 : 2), 5) + 4;
    };
    var hasIcon = function(text) { return /[\uf000-\uf0ff]/.test(text); };
    var isWeather = function(shows) { return /^(we|wi|wt|fi|hl|fc)$/.test(shows); };
    var clockText = function(m, hour, minute, amPm) {   // prv_clock_text
        var h = m.is24h ? hour : hour % 12 || 12;
        return (m.zero && h < 10 ? "0" : "") + h + ":" + (minute < 10 ? "0" : "") + minute +
               (amPm && !m.is24h ? (hour < 12 ? " AM" : " PM") : "");
    };
    // Minutes from this phone's time to the other zone's
    var zoneMinutes = function(zone) {
        var clock = function(options) {
            var v = {};
            options.hourCycle = "h23"; options.day = options.hour = options.minute = "numeric";
            new Intl.DateTimeFormat("en-US", options).formatToParts(new Date()).forEach(function(p) { v[p.type] = parseInt(p.value, 10); });
            return (v.hour % 24) * 60 + v.minute;
        };
        try { return clock({ timeZone: zone }) - clock({}); } catch (e) { return 0; }
    };
    // Text with only what a font can show (fontText in index.js)
    var fontText = function(font, text) {
        var glyphs = (PEBBLE_FONTS[font] || { glyphs: {} }).glyphs, out = "";
        var spelt = (config.meta && config.meta.userData && config.meta.userData.speltOut) || {};
        if (font[0] === "J") text = text.toUpperCase();
        if (text.normalize) text = text.normalize("NFC");
        text.split("").forEach(function(c) {
            (glyphs[c] ? c : spelt[c] || (c.normalize ? c.normalize("NFD") : c)).split("").forEach(function(p) { if (glyphs[p]) out += p; });
        });
        return out.trim();
    };
    var weatherText = function(m, slot, shows) {   // prv_weather_text, with sample weather
        var f = getBoolVal("WeatherUnit", false), side = slot === 1 || slot === 3;
        var highLow = f ? "61\u00b0 / 48\u00b0" : "16\u00b0 / 9\u00b0";
        if (side) highLow = highLow.replace(/ /g, "");
        var clock = function(minutes) { return clockText(m, Math.floor(minutes / 60), minutes % 60, m.zoneAmPm && !(shows === "ss" && m.narrow[slot])); };
        var temp = (f ? "57" : "14") + "\u00b0", gap = side ? " " : "";
        return { we: "\uf002" + gap + temp, wi: "\uf002", wt: temp, fi: "\uf002", hl: highLow, fc: "\uf002" + (side ? " " : "") + highLow, mo: "\uf09d",
                 sn: "\uf052" + gap + clock(SAMPLE.sunset),   // (at 9:50 the sun's up)
                 ss: "\uf051" + clock(SAMPLE.sunrise) + " \uf052" + clock(SAMPLE.sunset) }[shows];
    };
    var lineText = function(m, slot, shows, widest) {   // prv_line_text
        if (weatherText(m, slot, shows)) return weatherText(m, slot, shows);
        if (shows === "st") {
            var steps = widest ? 20000 : SAMPLE.steps, sep = ["", ",", ".", ""][m.stepSeparator];
            if (m.stepSeparator === 0) sep = m.language === "en" ? "," : ".";
            return Math.floor(steps / 1000) + sep + ("00" + steps % 1000).slice(-3);
        }
        if (shows === "tz") {
            var there = (SAMPLE.hour * 60 + SAMPLE.minute + zoneMinutes(m.zone) + 2880) % 1440;
            var time = widest ? (m.zoneAmPm && !m.is24h ? "00:00 PM" : "00:00") : clockText(m, Math.floor(there / 60), there % 60, m.zoneAmPm);
            return (m.zoneLabel ? m.zoneLabel + " " : "") + time;
        }
        var text = APP_TEXTS[shows[1] - 1];
        if (!text) return "APP " + shows[1];   // (not known until the watch has shown it)
        if (text.charCodeAt(0) !== 1) return fontText(m.font + (m.bw ? "8" : ""), text);
        var when = new Date(parseInt(text.slice(1), 10) * 1000);
        if (Math.abs(when - Date.now()) < 86400000) return clockText(m, when.getHours(), when.getMinutes(), m.zoneAmPm);
        return dateText(m, 2, true, when.getDay(), when.getMonth(), when.getDate(), 0);
    };
    var splitLine = function(text, nth) {   // prv_split_line: [text] or [first part, second part]
        var words = text.split(" ");
        return nth > 0 && words.length > nth ? [words.slice(0, nth).join(" "), words.slice(nth).join(" ")] : [text];
    };
    var lineReach = function(m, slot, y, half) {   // prv_line_reach
        var reach = m.w / 2 - 2, away = Math.abs(y - m.h / 2) + half;
        if (m.roundDial) {
            var radius = m.h / 2 - (m.major ? 16 : m.minor ? 8 : 0) - 1;
            reach = Math.min(reach, away < radius ? Math.floor(Math.sqrt(radius * radius - away * away)) - 1 : 0);
        } else if (m.major || m.minor) reach = Math.min(reach, (m.major ? m.L.major_w : m.L.minor_w) - 1);
        if (slot === 2 && m.icons && y + half > m.L.bt_y - 1 && y - half < m.L.bt_y + 17) {
            reach = Math.min(reach, m.w / 2 - (m.L.bt_x + 9), m.L.qt_x - 9 - m.w / 2);
        }
        return reach;
    };
    var tryLine = function(m, slot, l, text, role, split) {   // prv_try_line
        var line = m.line[slot], parts = splitLine(text, split), wide = 0;
        parts.forEach(function(p) { wide = Math.max(wide, drawnWidth(m, slot, role, p)); });
        line.role = role;
        line.split = split;
        var icon = hasIcon(text);
        line.step = parts.length < 2 ? 0 : icon ? iconStep(m, role, hasIcon(parts[0]), hasIcon(parts[1])) : m.L.text[role] + 1;
        // an icon alone above its text sits a little further off, or closer for the small sunrise and sunset ones
        if (parts.length > 1 && /^[\uf000-\uf0ff]$/.test(parts[0]) && !hasIcon(parts[1])) line.step += /[\uf051\uf052]/.test(parts[0]) ? -2 : 2;
        var y = idiv(capMiddle(m, role, l[DATE_Y], false), FIX);
        // (under an icon on its own, only the text's row is wide enough to matter)
        var under = parts.length > 1 && /^[\uf000-\uf0ff]$/.test(parts[0]) && !hasIcon(parts[1]);
        var half = idiv(idiv(m.L.text[role] * (under ? 4 : icon ? 8 : 4), 5) + line.step, 2) + 1;
        var reach = lineReach(m, slot, y, half), middle = m.w / 2, width = idiv(wide, FIX) + 1, wholeWidth = width;
        if (slot === 0 || slot === 2) {
            line.room = 2 * reach;
            l[X] = middle;
        } else {
            var inner = m.centre + 3, usual = Math.abs(m.L.slot[slot][X] - middle);
            line.room = reach - inner;
            if (addedLine(m, slot)) width = Math.max(width, m.L.battery_line);
            width = Math.min(width, line.room);
            if (usual - idiv(width, 2) < inner) usual = inner + idiv(width, 2);
            if (usual + idiv(width, 2) > reach) usual = reach - idiv(width, 2);
            l[X] = slot === 1 ? middle + usual : middle - usual;
        }
        line.pct = wholeWidth <= line.room ? 100 : line.room > 0 ? idiv(line.room * 100, wholeWidth) : 0;
        return line.pct;
    };
    var canNarrow = function(m, slot, shows) { return shows === "ss" && m.zoneAmPm && !m.is24h && !m.narrow[slot]; };
    var placeLine = function(m, slot, l) {   // prv_place_line (the sample high and low always fits, so only sunrise and sunset can need m.narrow)
        var line = m.line[slot] = {}, text = lineText(m, slot, m.shows[slot], true);
        var spaces = 0, split = 0, best = 20;
        for (var i = 0; i < text.length; i++) {
            if (text[i] !== " ") continue;
            spaces++;
            var longer = Math.max(i, text.length - i - 1);
            if (longer < best) { best = longer; split = spaces; }
        }
        if (split && m.shows[slot] === "tz" && m.zoneLabel) split = 1;
        if (isWeather(m.shows[slot]) && text.indexOf(" / ") >= 0) split = 0;
        // on the left and right an icon always goes above what follows it
        var above = (slot === 1 || slot === 3) && /^[\uf000-\uf0ff] /.test(text) && m.shows[slot] !== "ss";
        if (above) split = 1;
        for (var role = ROLE.date; role <= ROLE.logo; role++) {
            if (!above && tryLine(m, slot, l, text, role, 0) === 100) return;
            if (split && tryLine(m, slot, l, text, role, split) === 100) return;
        }
        if (above) {
            tryLine(m, slot, l, text, ROLE.logo, 1);
            line.pct = Math.max(line.pct, m.bw ? 100 : 85);
            return;
        }
        var one = tryLine(m, slot, l, text, ROLE.logo, 0);
        if (split && tryLine(m, slot, l, text, ROLE.logo, split) < one) tryLine(m, slot, l, text, ROLE.logo, 0);
        if (line.pct < (m.bw ? 100 : 85) && canNarrow(m, slot, m.shows[slot])) {
            m.narrow[slot] = true;
            placeLine(m, slot, l);
            return;
        }
        line.pct = Math.max(line.pct, m.bw ? 100 : 85);
    };
    var cutText = function(m, slot, role, room, text) {   // prv_cut_text
        while (text && idiv(drawnWidth(m, slot, role, text), FIX) > room) text = text.slice(0, -1).replace(/ +$/, "");
        return text;
    };

    // A position with a second line (prv_pair_text, prv_pair_width, prv_place_pair)
    var pairShows = function(m, slot, line) { return line ? m.second[slot] : m.shows[slot]; };
    var pairIcon = function(m, slot, line) { return hasIcon(pairText(m, slot, line, -1)); };
    var pairHalf = function(m, slot, line) { return idiv(m.L.text[ROLE.date] * (pairIcon(m, slot, line) ? 4 : 2), 5); };
    var pairStep = function(m, slot) {
        if (addedLine(m, slot)) return pairHalf(m, slot, 0) + pairHalf(m, slot, 1) + 2 + 2 * lineClear(m);
        var above = pairIcon(m, slot, 0), below = pairIcon(m, slot, 1);
        return above || below ? iconStep(m, ROLE.date, above, below) : m.L.text[ROLE.date] + 3;
    };
    var pairText = function(m, slot, line, sample) {   // sample: 0 - 11 for a widest one, or -1
        var shows = pairShows(m, slot, line), widest = sample >= 0;
        if (shows === "dt") {
            return dateText(m, line ? m.secondDate[slot] : m.dates[slot], false, widest ? sample % 7 : SAMPLE.weekday,
                            widest ? sample : SAMPLE.month, 30, widest ? 30 : SAMPLE.week);
        }
        if (shows === "ba") return (widest ? 100 : SAMPLE.battery) + "%";
        if (shows === "ap") return m.is24h ? "" : SAMPLE.ampm;
        if (shows === "lg") return m.logoText;
        return lineText(m, slot, shows, widest);
    };
    var pairWidth = function(m, slot, line, role) {
        var widest = 0;
        for (var i = 0; i < (pairShows(m, slot, line) === "dt" ? 12 : 1); i++) widest = Math.max(widest, textWidth(m, role, pairText(m, slot, line, i)));
        return widest;
    };
    var placePair = function(m, slot, l) {
        l[X] = m.w / 2;
        if (slot === 2 && m.icons && m.L.icon_alone_x) {   // clear of the icons above it
            var top = idiv(capMiddle(m, ROLE.date, l[DATE_Y] - idiv(pairStep(m, slot), 2), false), FIX) -
                      pairHalf(m, slot, 0) - 1;
            if (top < m.L.bt_y + 17) l[DATE_Y] += m.L.bt_y + 17 - top;
        }
        l[LINE_Y] = idiv(capMiddle(m, ROLE.date, l[DATE_Y] - idiv(pairStep(m, slot), 2), false), FIX) + pairHalf(m, slot, 0) + lineClear(m);
        var again = false;
        m.pair[slot] = [0, 1].map(function(i) {
            var line = { y: l[DATE_Y] - idiv(pairStep(m, slot), 2) + i * pairStep(m, slot), role: pairShows(m, slot, i) === "lg" ? ROLE.logo : ROLE.date };
            for (;;) {
                var middle = idiv(capMiddle(m, line.role, line.y, false), FIX), half = idiv(m.L.text[line.role] * (pairIcon(m, slot, i) ? 4 : 2), 5) + 1;
                line.room = 2 * lineReach(m, slot, middle, half);
                var width = idiv(pairWidth(m, slot, i, line.role), FIX) + 1;
                var pct = width <= line.room ? 100 : idiv(line.room * 100, width);
                if (pct < 85 && line.role === ROLE.logo && canNarrow(m, slot, pairShows(m, slot, i))) again = true;
                line.pct = Math.max(pct, 85);
                if (pct === 100 || line.role === ROLE.logo) return line;
                line.role = ROLE.logo;
            }
        });
        if (again) {
            m.narrow[slot] = true;
            placePair(m, slot, l);
        }
    };

    // The battery line added to the top or bottom position (prv_added_line, prv_text_bottom, prv_place_added_line)
    var lineClear = function(m) { return m.w >= 200 ? 4 : 3; };
    var addedLine = function(m, slot) {
        if (m.lineAt !== [1, 3, 2, 4][slot]) return false;
        var shows = m.shows[slot];
        if (shows === "hr" && (slot === 1 || slot === 3)) return false;
        return !!m.second[slot] || (shows !== "em" && shows !== "lo" && !(shows === "ba" && m.batteryLine));
    };
    var sideLine = function(m, slot) { return (slot === 1 || slot === 3) && (addedLine(m, slot) || (m.shows[slot] === "ba" && m.batteryLine)); };
    var placeSideLine = function(m, slot, l) {   // prv_place_side_line
        var line = m.line[slot], clear = lineClear(m), move;
        l[LINE_Y] = m.L.slot[slot][LINE_Y];
        if (line && line.split) {
            var half = splitLine(lineText(m, slot, m.shows[slot], true), line.split).map(function(t) { return idiv(m.L.text[line.role] * (hasIcon(t) ? 4 : 2), 5); });
            line.step = half[0] + half[1] + 2 + 2 * clear;
            move = l[LINE_Y] - clear - half[0] + idiv(line.step, 2) - idiv(capMiddle(m, line.role, l[DATE_Y], false), FIX);
        } else move = l[LINE_Y] - clear - idiv(textBottom(m, slot, l), FIX);
        if (m.shows[slot] === "dt" && !m.dates[slot]) {
            var left = dateX(m, l, false) - idiv(idiv(drawnWidth(m, slot, ROLE.date, m.names.weekdays[SAMPLE.weekday]), FIX), 2);
            var right = dateX(m, l, true) + idiv(idiv(drawnWidth(m, slot, ROLE.date, "30"), FIX), 2), across = l[X] - idiv(left + right, 2);
            l[WEEKDAY_X] += across;
            l[DAY_X] += across;
        }
        [AMPM_Y, BATTERY_ALONE_Y, LOGO_Y, DATE_Y].forEach(function(y) { l[y] += move; });
    };
    var textBottom = function(m, slot, l) {
        var shows = m.shows[slot], em = function(role) { return m.L.text[role] * FIX; };
        if (showsBattery(m, slot) || showsLogo(m, slot)) return batteryLogoExtent(m, slot, l).bottom;
        if (isLine(shows)) {
            var line = m.line[slot];
            return capMiddle(m, line.role, l[DATE_Y], false) + idiv(line.step * FIX, 2) +
                   idiv(em(line.role) * (hasIcon(lineText(m, slot, shows, true)) && !line.split ? 77 : 38), 100);
        }
        if (shows === "dt") return capMiddle(m, m.dateRole[slot], l[DATE_Y], false) + idiv(em(m.dateRole[slot]) * 38, 100);
        var role = shows === "hr" ? ROLE.digits : ROLE.battery;
        return capMiddle(m, role, l[shows === "hr" ? DIGITS_Y : AMPM_Y], true) + idiv(em(role) * 38, 100);
    };
    // A battery or logo on its own goes to the middle of its position (prv_place_slot)
    var placeSlots = function(m) {
        m.dateRole = [];
        m.shortMonth = [];
        m.line = [];
        m.pair = [];
        m.slot = m.L.slot.map(function(fixed, slot) {
            var l = placeText(m, fixed, slot);
            if (addedLine(m, slot) && sideLine(m, slot)) placeSideLine(m, slot, l);
            else if (addedLine(m, slot) && !m.second[slot]) {
                l[LINE_Y] = Math.min(idiv(textBottom(m, slot, l), FIX) + lineClear(m), slot === 0 ? m.h / 2 - m.centre - 4 : m.h - 16 - 5);
            }
            return l;
        });
    };
    var placeText = function(m, fixed, slot) {
        var l = fixed.slice();
        if (m.second[slot]) { placePair(m, slot, l); return l; }
        if (isLine(m.shows[slot])) { placeLine(m, slot, l); return l; }
        if (m.shows[slot] === "dt") { placeDate(m, slot, l); return l; }
        if (showsBattery(m, slot) === showsLogo(m, slot)) return l;
        if (showsBattery(m, slot) && m.batteryLine && sideLine(m, slot)) return l;
        var e = batteryLogoExtent(m, slot, l);
        var move = capMiddle(m, ROLE.battery, l[AMPM_Y], true) - idiv(e.top + e.bottom, 2);
        var px = idiv(move + (move < 0 ? -FIX / 2 : FIX / 2), FIX);
        [BATTERY_Y, BATTERY_ALONE_Y, LINE_Y, LOGO_Y].forEach(function(y) { l[y] += px; });
        if (m.w === 144 && showsLogo(m, slot) && !sideLine(m, slot)) l[X] += slot === 1 ? 2 : slot === 3 ? -2 : 0;
        return l;
    };
    var lineHeight = function(m, role, icon) { return icon ? idiv(m.L.text[role] * FIX * 8, 5) : capHeight(m, role); };
    var slotBox = function(m, slot) {   // prv_slot_box
        var box = textBox(m, slot);
        if (box && sideLine(m, slot)) {
            var top = box.cy - box.top, bottom = box.cy + box.bottom;
            box.cy = (m.slot[slot][LINE_Y] + 1) * FIX;
            box.top = Math.max(FIX, box.cy - top);
            box.bottom = Math.max(FIX, bottom - box.cy);
            box.left = box.right = Math.max(box.left, idiv(m.L.battery_line * FIX, 2));
        } else if (box && addedLine(m, slot) && !m.second[slot]) {
            box.left = box.right = Math.max(box.left, idiv(m.L.battery_line * FIX, 2));
            box.bottom = Math.max(box.bottom, (m.slot[slot][LINE_Y] + 2) * FIX - box.cy);
        }
        return box;
    };
    var textBox = function(m, slot) {
        var l = m.slot[slot], shows = m.shows[slot], box = { cx: l[X] * FIX };
        if (m.second[slot]) {
            var both = 0;
            m.pair[slot].forEach(function(line, i) { both = Math.max(both, idiv(pairWidth(m, slot, i, line.role) * line.pct, 100)); });
            var step = pairStep(m, slot), icon = pairIcon(m, slot, 0) || pairIcon(m, slot, 1);
            box.cy = capMiddle(m, ROLE.date, l[DATE_Y] - idiv(step, 2), false) + idiv(step * FIX, 2);
            if (addedLine(m, slot)) both = Math.max(both, m.L.battery_line * FIX);
            box.left = box.right = idiv(Math.min(both, m.w * FIX), 2);
            box.top = box.bottom = idiv(lineHeight(m, ROLE.date, icon) + step * FIX, 2);
            return box;
        }
        if (shows === "hr" || shows === "ap") {
            var digits = shows === "hr", role = digits ? ROLE.digits : ROLE.battery;
            box.cy = capMiddle(m, role, digits ? l[DIGITS_Y] : l[AMPM_Y], true);
            box.left = box.right = idiv(textWidth(m, role, digits ? "00" : "AM"), 2);
            box.top = box.bottom = idiv(capHeight(m, role), 2);
            return box;
        }
        if (shows === "dt" && m.dates[slot]) {
            var role = m.dateRole[slot];
            box.cy = capMiddle(m, role, l[DATE_Y], false);
            box.left = box.right = idiv(widestDate(m, slot, role), 2);
            box.top = box.bottom = idiv(capHeight(m, role), 2);
            return box;
        }
        if (shows === "dt") {
            var weekday = 0, day = textWidth(m, ROLE.date, "30");
            m.names.weekdays.forEach(function(d) { weekday = Math.max(weekday, textWidth(m, ROLE.date, d)); });
            var from = dateX(m, l, false) * FIX - idiv(weekday, 2), to = dateX(m, l, true) * FIX + idiv(day, 2);
            box.cx = idiv(from + to, 2);
            box.cy = capMiddle(m, ROLE.date, l[DATE_Y], false);
            box.left = box.right = idiv(to - from, 2);
            box.top = box.bottom = idiv(capHeight(m, ROLE.date), 2);
            return box;
        }
        if (isLine(shows)) {
            var line = m.line[slot], wide = 0;
            splitLine(lineText(m, slot, m.shows[slot], true), line.split).forEach(function(t) { wide = Math.max(wide, textWidth(m, line.role, t)); });
            wide = Math.min(wide, idiv(line.room * FIX * 100, line.pct));
            box.cy = capMiddle(m, line.role, l[DATE_Y], false);
            box.left = box.right = idiv(wide, 2);
            box.top = box.bottom = idiv(lineHeight(m, line.role, hasIcon(lineText(m, slot, shows, true))) + line.step * FIX, 2);
            return box;
        }
        var battery = showsBattery(m, slot), logo = showsLogo(m, slot);
        if (battery || logo) {
            var width = battery && m.batteryLine ? m.L.battery_line * FIX : 0;
            if (battery && m.battery) width = Math.max(width, textWidth(m, ROLE.battery, "100"));
            if (logo) wrapLogo(m).forEach(function(t) { width = Math.max(width, textWidth(m, ROLE.logo, t)); });
            box.cy = battery && logo ? (l[LINE_Y] + 1) * FIX : capMiddle(m, ROLE.battery, l[AMPM_Y], true);
            var e = batteryLogoExtent(m, slot, l);
            box.top = box.cy - e.top;
            box.bottom = e.bottom - box.cy;
            box.left = box.right = idiv(width, 2);
            return box;
        }
        return null;
    };
    // How far the icons move up from beside a wide logo (prv_place_icons)
    var iconRaise = function(m) {
        var L = m.L, l = m.slot[2], size = m.scales ? m.sizes[2] : 100;
        if (L.icon_alone_x || !m.icons || !showsLogo(m, 2)) return 0;
        var bitmap = m.bw && m.sizes[2] === 100, wide = 0;
        (bitmap ? bitmapLogoLines(m, 2).lines : wrapLogo(m)).forEach(function(t) {
            wide = Math.max(wide, bitmap ? drawnWidth(m, 2, ROLE.logo, t) : textWidth(m, ROLE.logo, t));
        });
        var width = idiv(idiv(wide * size, 100), FIX);
        if (idiv(width, 2) <= Math.min(l[X] - (L.bt_x + 5), L.qt_x - 8 - l[X]) - 4) return 0;
        var top = idiv(capMiddle(m, ROLE.logo, l[LOGO_Y], false) - idiv(idiv(L.text[ROLE.logo] * FIX * 39, 100) * size, 100), FIX);
        return Math.max(0, Math.min(16, L.qt_y + 17 - top));
    };
    var hitsIcon = function(x, y, l, t, r, b) {
        return r > (x - 8) * FIX && l < (x + 8) * FIX && b > (y - 1) * FIX && t < (y + 17) * FIX;
    };
    var boxFits = function(m, slot, l, t, r, b) {
        var L = m.L, cx = m.w * FIX / 2, cy = m.h * FIX / 2, top = 0, right = 1, bottom = 2, left = 3;
        var empty = function(s) { return m.shows[s] === "em"; };
        if (l < 2 * FIX || t < 2 * FIX || r > (m.w - 2) * FIX || b > (m.h - 2) * FIX) return false;
        if (m.roundDial) {
            var radius = m.h / 2 - (m.major ? 16 : m.minor ? 8 : 0) - 1;
            var x = idiv(Math.max(cx - l, r - cx), FIX), y = idiv(Math.max(cy - t, b - cy), FIX);
            if (x * x + y * y > radius * radius) return false;
        } else if (m.major || m.minor) {
            var halfW = m.major ? L.major_w : L.minor_w, halfH = m.major ? L.major_h : L.minor_h;
            if (Math.max(cx - l, r - cx) > (halfW - 1) * FIX || Math.max(cy - t, b - cy) > (halfH - 1) * FIX) return false;
        }
        var hub = (m.centre + 2) * FIX;
        if ((slot === top && b > cy - hub) || (slot === bottom && t < cy + hub) ||
            (slot === left && r > cx - hub) || (slot === right && l < cx + hub)) return false;
        var side = idiv(m.h * FIX, 10);
        if (slot === top || slot === bottom) {
            if (!(empty(left) && empty(right)) && (slot === top ? b > cy - side : t < cy + side)) return false;
        } else if ((!empty(top) && t < cy - side) || (!empty(bottom) && b > cy + side)) return false;
        return !(m.icons && (hitsIcon(L.bt_x, L.bt_y - m.iconRaise, l, t, r, b) || hitsIcon(L.qt_x, L.qt_y - m.iconRaise, l, t, r, b)));
    };
    var fitSlot = function(m, slot, box) {
        var wanted = m.sizes[slot], most = m.line[slot] ? m.line[slot].pct : 100;
        if (wanted <= 100 || most < 100 || !box) return { pct: Math.min(wanted, most), dx: 0, dy: 0 };
        var sideways = slot === 1 || slot === 3;
        for (var pct = wanted; pct > 100; pct -= 5) {
            for (var i = 0; i <= 32; i++) {
                var move = idiv(i + 1, 2) * (i % 2 ? 1 : -1), dx = sideways ? move : 0, dy = sideways ? 0 : move;
                var x = box.cx + dx * FIX, y = box.cy + dy * FIX;
                if (boxFits(m, slot, x - idiv(box.left * pct, 100), y - idiv(box.top * pct, 100),
                            x + idiv(box.right * pct, 100), y + idiv(box.bottom * pct, 100))) return { pct: pct, dx: dx, dy: dy };
            }
        }
        return { pct: 100, dx: 0, dy: 0 };
    };

    // ---- The dial's shapes (MathUtils.c)
    var cosOf = function(deg) { return Math.round(Math.cos(deg * Math.PI / 180) * 65535); };
    var sinOf = function(deg) { return Math.round(Math.sin(deg * Math.PI / 180) * 65535); };
    var polar = function(c, deg, distance) {
        return { x: c.x + idiv(distance * cosOf(deg), 65536), y: c.y + idiv(distance * sinOf(deg), 65536) };
    };
    var rectEdge = function(c, deg, w, h, overrun) {   // the screen's edge, and a bit beyond
        var dx = Math.cos(deg * Math.PI / 180), dy = Math.sin(deg * Math.PI / 180), t = Infinity;
        if (Math.abs(dx) > 1e-6) t = Math.min(t, (dx > 0 ? w - 1 - c.x : c.x) / Math.abs(dx));
        if (Math.abs(dy) > 1e-6) t = Math.min(t, (dy > 0 ? h - 1 - c.y : c.y) / Math.abs(dy));
        return { x: Math.round(c.x + dx * (t + overrun)), y: Math.round(c.y + dy * (t + overrun)) };
    };
    var roundedRectEdge = function(c, deg, halfW, halfH, r) {
        var dx = Math.cos(deg * Math.PI / 180), dy = Math.sin(deg * Math.PI / 180), t = Infinity;
        if (Math.abs(dx) > 1e-6) t = Math.min(t, (dx > 0 ? halfW - 1 : halfW) / Math.abs(dx));
        if (Math.abs(dy) > 1e-6) t = Math.min(t, (dy > 0 ? halfH - 1 : halfH) / Math.abs(dy));
        var px = dx * t, py = dy * t, inW = halfW - r, inH = halfH - r;
        if (Math.abs(px) > inW && Math.abs(py) > inH) {
            var ox = px > 0 ? inW : -inW, oy = py > 0 ? inH : -inH, ex = px - ox, ey = py - oy, len = Math.sqrt(ex * ex + ey * ey);
            if (len > 0) { px = ox + ex * r / len; py = oy + ey * r / len; }
        }
        return { x: c.x + Math.round(px), y: c.y + Math.round(py) };
    };

    // ---- Drawing
    var strokeLine = function(ctx, a, b, width, colour) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a.x + 0.5, a.y + 0.5);   // (a watch pixel's middle)
        ctx.lineTo(b.x + 0.5, b.y + 0.5);
        ctx.stroke();
    };
    var fillCircle = function(ctx, c, r, colour) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(c.x + 0.5, c.y + 0.5, r + 0.5, 0, 2 * Math.PI);
        ctx.fill();
    };
    // Black & white watches show grey as a checkerboard
    var bwPaint = function(ctx, m, colour) {
        if (!m.bw || (colour !== "#555555" && colour !== "#AAAAAA")) return colour;
        var tile = document.createElement("canvas");
        tile.width = tile.height = 2;
        var t = tile.getContext("2d");
        t.fillStyle = "#FFFFFF"; t.fillRect(0, 0, 2, 2);
        t.fillStyle = "#000000"; t.fillRect(0, 0, 1, 1); t.fillRect(1, 1, 1, 1);
        ctx.imageSmoothingEnabled = false;
        return ctx.createPattern(tile, "repeat");
    };

    // One piece of a position's text (prv_draw_text)
    var drawText = function(ctx, m, slot, fit, box, role, text, x, y, fromMiddle, colour, linePct) {
        if (m.bw && m.sizes[slot] === 100) {   // bitmap fonts
            var middles = BITMAP_CAP_MIDDLE;
            if (hasIcon(text)) {
                var at = x - idiv(idiv(drawnWidth(m, slot, role, text), FIX), 2);
                pieces(text).forEach(function(p) {
                    var top = p.icon ? ICON_MIDDLE : middles[m.font][role];
                    pebbleText(ctx, p.text, p.icon ? "W13" : m.font + m.L.text[role], { x: at, y: y + idiv(middles.C[role] - top, 2), w: 144, h: 40 }, colour, "left");
                    at += pieceWidth(m, role, p);
                });
                return;
            }
            var width = role === ROLE.logo && showsLogo(m, slot) ? logoWidth(m, slot, text) : 120;
            pebbleText(ctx, text, m.font + m.L.text[role],
                       { x: x - width / 2, y: y + idiv(middles.C[role] - middles[m.font][role], 2), w: width, h: 40 }, colour, "center");
            return;
        }
        var px = m.L.text[role] * fit.pct / 100 * (linePct || 100) / 100;
        var dx = x * FIX - box.cx, dy = capMiddle(m, role, y, fromMiddle) - box.cy;
        var middleX = (box.cx + fit.dx * FIX + idiv(dx * fit.pct, 100)) / FIX, middleY = (box.cy + fit.dy * FIX + idiv(dy * fit.pct, 100)) / FIX;
        // (no space after an icon that ends the line; a moon has none)
        if (/[\uf000-\uf0ff]$/.test(text) && !/[\uf095-\uf0b0]$/.test(text)) middleX += px * 0.157;
        fctxText(ctx, text, m.font, middleX, middleY + CAP_HEIGHT[m.font] * px / 2, px, colour, "center", "baseline");
    };
    // graphics_draw_text's own wrapping, for the bitmap logo: as many words as fit on each line
    var bitmapLogoLines = function(m, slot) {
        var font = PEBBLE_FONTS[m.font + m.L.text[ROLE.logo]], width = logoWidth(m, slot, m.logoText);
        var widthOf = function(t) { var w = 0; for (var i = 0; i < t.length; i++) { var g = font && font.glyphs[t[i]]; if (g) w += g[4]; } return w; };
        var lines = [""];
        m.logoText.split(" ").forEach(function(word) {
            var line = lines[lines.length - 1], longer = line ? line + " " + word : word;
            if (line && widthOf(longer) > width) lines.push(word); else lines[lines.length - 1] = longer;
        });
        return { lines: lines, height: font ? font.height : 10 };
    };

    // The colours for a position, or a second line ("Top2"): its own one if it has one (SLOT_COLOUR),
    // as every one does with Custom colours
    var slotColours = function(m, name) {
        if (m.bw || (!isCustomTheme() && !getBoolVal("OwnColour" + name, false))) return m.colours;
        var own = applySunlightCorrection(isCustomTheme() ? getColourVal("Custom" + name, "#555555") : getColourVal("Colour" + name, "#FF5500"));
        return { digits: own, text: own };
    };
    var drawSlot = function(ctx, m, slot) {
        var shows = m.shows[slot], l = m.slot[slot], c = slotColours(m, SLOT_NAMES[slot]), box = slotBox(m, slot);
        if (!box) return;
        var fit = fitSlot(m, slot, box);
        var text = function(role, t, x, y, fromMiddle, colour, linePct) { drawText(ctx, m, slot, fit, box, role, t, x, y, fromMiddle, colour, linePct); };
        var batteryLine = function() {   // prv_draw_battery_line
            var width = idiv(idiv(SAMPLE.battery * m.L.battery_line, 100) * fit.pct, 100);
            var lineMiddle = box.cy + idiv(((l[LINE_Y] + 1) * FIX - box.cy) * fit.pct, 100);
            var lineY = idiv(lineMiddle + FIX / 2, FIX) - 1 + fit.dy;
            ctx.fillStyle = !m.bw && !isCustomTheme() && getBoolVal("OwnColourLine", false) ? applySunlightCorrection(getColourVal("ColourLine", "#FF5500")) : m.colours.line;
            ctx.fillRect(l[X] + fit.dx - idiv(width, 2), lineY, width, 2);
        };
        if (addedLine(m, slot)) batteryLine();
        if (m.second[slot]) {
            m.pair[slot].forEach(function(line, i) {   // prv_draw_pair
                var t = cutText(m, slot, line.role, idiv(line.room * 100, line.pct), pairText(m, slot, i, -1));
                var own = i ? slotColours(m, SLOT_NAMES[slot] + "2") : c;
                text(line.role, t, l[X], line.y, false, pairShows(m, slot, i) === "ap" ? own.digits : own.text, line.pct);
            });
        } else if (isLine(shows)) {
            var line = m.line[slot], parts = splitLine(lineText(m, slot, m.shows[slot], false), line.split);
            var first = parts.length > 1 ? l[DATE_Y] - idiv(line.step, 2) : l[DATE_Y];
            parts.forEach(function(t, i) { text(line.role, cutText(m, slot, line.role, idiv(line.room * 100, line.pct), t), l[X], first + i * line.step, false, c.text); });
        } else if (shows === "hr") {
            text(ROLE.digits, m.digits, l[X], l[DIGITS_Y], true, c.digits);
        } else if (shows === "ap" && !m.is24h) {   // (the watch hides it on a 24h clock)
            text(ROLE.battery, SAMPLE.ampm, l[X], l[AMPM_Y], true, c.digits);
        } else if (shows === "dt" && m.dates[slot]) {
            text(m.dateRole[slot], dateText(m, m.dates[slot], m.shortMonth[slot], SAMPLE.weekday, SAMPLE.month, SAMPLE.day, SAMPLE.week), l[X], l[DATE_Y], false, c.text);
        } else if (shows === "dt") {
            text(ROLE.date, m.names.weekdays[SAMPLE.weekday], dateX(m, l, false), l[DATE_Y], false, c.text);
            text(ROLE.date, String(SAMPLE.day), dateX(m, l, true), l[DATE_Y], false, c.text);
        } else {
            var battery = showsBattery(m, slot);
            if (battery && m.battery) text(ROLE.battery, String(SAMPLE.battery), l[X], m.batteryLine ? l[BATTERY_Y] : l[BATTERY_ALONE_Y], false, c.text);
            if (showsLogo(m, slot)) {
                var lines = wrapLogo(m), step = m.L.text[ROLE.logo] + 2;
                if (m.bw && m.sizes[slot] === 100) { var b = bitmapLogoLines(m, slot); lines = b.lines; step = b.height; }
                lines.forEach(function(t, i) { text(ROLE.logo, t, l[X], l[LOGO_Y] + i * step, false, c.text); });
            }
            if (battery && m.batteryLine) batteryLine();
        }
    };

    var paintPreview = function(ctx, m, scale) {
        var c = m.colours, L = m.L, centre = { x: m.w / 2, y: m.h / 2 };
        var picture = m.background === 2 ? buildRosePreview(m.w, m.h, scale) :
                      m.background ? buildBackgroundPicture(m.background, m.w, m.h) : null;
        if (picture) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(picture, 0, 0, m.w, m.h);
        } else {
            ctx.fillStyle = bwPaint(ctx, m, c.bg);
            ctx.fillRect(0, 0, m.w, m.h);
        }

        // ticks
        var tick = function(deg, major, colour) {
            var from, to, length = major ? 16 : 8;
            if (m.roundDial) {
                from = polar(centre, deg, m.h / 2 - length);
                to = polar(centre, deg, m.h / 2);
            } else {
                from = roundedRectEdge(centre, deg, major ? L.major_w : L.minor_w, major ? L.major_h : L.minor_h, L.dial_corner);
                to = rectEdge(centre, deg, m.w, m.h, 10);
            }
            strokeLine(ctx, from, to, major ? 3 : 1, colour);
        };
        var i;
        if (m.minor) for (i = 0; i < m.minorCount; i++) tick(i * 360 / m.minorCount, false, c.minor);
        if (m.major) for (i = 0; i < 12; i++) tick(i * 30 - 90, true, i % 3 ? c.minor : c.major);

        if (m.icons) {
            pebbleText(ctx, "z", "ICONS", { x: L.bt_x - 16, y: L.bt_y - m.iconRaise, w: 32, h: 20 }, c.icons, "center");
            pebbleText(ctx, "\uE061", "ICONS", { x: L.qt_x - 16, y: L.qt_y - m.iconRaise, w: 32, h: 20 }, c.icons, "center");
        }
        for (i = 0; i < 4; i++) drawSlot(ctx, m, i);

        // the hand, over its shadow
        var angle = m.digitalHour ? SAMPLE.minute * 6 - 90 : (SAMPLE.hour % 12) * 30 + idiv(SAMPLE.minute, 2) - 90;
        var back = polar(centre, angle + 180, m.endLength);
        var tip = m.roundDial ? polar(centre, angle, m.w / 2 - L.hand_inset) :
                                roundedRectEdge(centre, angle, m.w / 2 - 10, m.h / 2 - 10, L.dial_corner);
        var shifted = function(p) { return { x: p.x + 2, y: p.y + 2 }; };
        var shadow = bwPaint(ctx, m, c.shadow);
        if (m.shadow) {
            strokeLine(ctx, shifted(back), shifted(tip), m.bw ? m.thickness * 2 : m.thickness, shadow);
            fillCircle(ctx, shifted(back), m.end, shadow);
            fillCircle(ctx, shifted(centre), m.centre, shadow);
        }
        strokeLine(ctx, back, tip, m.thickness, c.hand);
        fillCircle(ctx, back, m.end, c.hand);
        fillCircle(ctx, centre, m.centre, c.hand);
        fillCircle(ctx, centre, m.inner, bwPaint(ctx, m, c.bg));
    };

    // Every setting that changes the preview
    var PREVIEW_WATCHED_KEYS = ["PreviewPlatformOverride", "ThemeSelect", "BWThemeSelect", "ShadowOn", "BWShadowOn", "Font",
        "DigitalHour", "ForegroundShape", "PosTop", "PosRight", "PosBottom", "PosLeft", "SizeTop", "SizeRight", "SizeBottom", "SizeLeft",
        "DateTop", "DateRight", "DateBottom", "DateLeft", "DateLanguage",
        "AddZero12h", "RemoveZero24h", "EnableBattery", "EnableBatteryLine", "LogoText", "showMajorTick", "showMinorTick", "MinorTickCount",
        "HandThickness", "CentreSize", "InnerCentreSize", "BackSize", "BackLen", "ShowBTQTIcons", "BackgroundStyle",
        "TimeZone", "TZLabel", "TZShowAMPM", "StepSeparator", "PosTop2", "PosBottom2", "DateTop2", "DateBottom2", "BatteryLineAt", "WeatherUnit"].concat(OWN_COLOUR_KEYS, PIC_KEYS, CUSTOM_COLOUR_KEYS);
    // Text boxes to redraw on as the user types (they only send 'change' on losing focus)
    var PREVIEW_TYPED_KEYS = ["LogoText", "TZLabel"];

    var previewFontsReady = null;
    var loadPreviewFonts = function() {
        if (previewFontsReady) return previewFontsReady;
        if (!PREVIEW_FONTS.length || typeof FontFace === 'undefined' || !document.fonts) {
            previewFontsReady = Promise.resolve();
            return previewFontsReady;
        }
        previewFontsReady = Promise.all(PREVIEW_FONTS.map(function(f) {
            return new FontFace(f.family, "url(data:font/woff2;base64," + f.b64 + ")").load();
        })).then(function(faces) {
            faces.forEach(function(face) { document.fonts.add(face); });
        }).catch(function(err) {
            console.error("Preview font load failed, falling back to system fonts:", err);
        });
        return previewFontsReady;
    };

    // ---- Canvas placement ----
    // Every "text" item in config.js whose id starts with WATCH_PREVIEW becomes a preview canvas.
    // The first is pinned to the top of the page: moved out of its "text" item (whose small box
    // would leave it no room to stay put) to sit directly in Clay's page-long <form>, with
    // position: sticky. If the web view takes that, the other previews are hidden; if not, they
    // stay spread down the page.
    var PREVIEW_ANCHOR_IDS = ["WATCH_PREVIEW", "WATCH_PREVIEW_2", "WATCH_PREVIEW_3", "WATCH_PREVIEW_4"];   // (older Clay)
    var getPreviewAnchorIds = function() {
        if (typeof config.getAllItems !== 'function') return PREVIEW_ANCHOR_IDS;
        var ids = [];
        config.getAllItems().forEach(function(item) {
            if (item.id && /^WATCH_PREVIEW/.test(item.id) && ids.indexOf(item.id) === -1) ids.push(item.id);
        });
        return ids;
    };

    var previewInstances = [];   // [{ id, canvas, ctx, pinned, sizeIcon }]
    var previewBuiltIds = [];
    var stickyPreview = false;
    var PREVIEW_SMALL_PCT = 60;   // the pinned preview's size, folded
    var previewSmall = true;
    try { previewSmall = window.localStorage.getItem(FACE_ID + "PreviewFull") !== "1"; } catch (e) { /* default */ }

    var sizeIconSvg = function(d) {
        return '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="#FFFFFF" stroke-width="2" ' +
               'stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>';
    };
    var SIZE_ICON_EXPAND = sizeIconSvg("M12 3h5v5M17 3l-6 6M8 17H3v-5M3 17l6-6");
    var SIZE_ICON_SHRINK = sizeIconSvg("M16 9h-5V4M11 9l6-6M4 11h5v5M9 11l-6 6");
    var previewCssWidth = function(inst, w) {
        return inst.pinned && previewSmall ? Math.round(w * PREVIEW_SMALL_PCT / 100) : w;
    };

    // Moves the first preview's wrapper to the top of the form and pins it. True if it pinned.
    var pinPreview = function(wrapper, item) {
        var form = document.getElementById ? document.getElementById("main-form") : null;
        if (!form || !wrapper.style || !window.getComputedStyle) return false;
        var top = wrapper;
        while (top && top.parentNode !== form) top = top.parentNode;
        if (!top) return false;
        wrapper.style.position = '-webkit-sticky';
        wrapper.style.position = 'sticky';
        wrapper.style.top = '0';
        wrapper.style.zIndex = '50';   // under the colour picker (100)
        wrapper.style.padding = '8px 0';
        var bodyStyle = window.getComputedStyle(document.body);   // full width, over the body's padding
        wrapper.style.marginLeft = '-' + bodyStyle.paddingLeft;
        wrapper.style.marginRight = '-' + bodyStyle.paddingRight;
        wrapper.style.background = bodyStyle.backgroundColor || '#333333';
        wrapper.style.boxShadow = '0 2px 6px rgba(0, 0, 0, 0.5)';
        form.insertBefore(wrapper, top);
        var pos = window.getComputedStyle(wrapper).position;
        if (pos !== 'sticky' && pos !== '-webkit-sticky') return false;
        if (item) item.hide();   // the anchor's now-empty box
        return true;
    };

    var ensurePreviewCanvases = function() {
        var anchorIds = getPreviewAnchorIds();
        var spares = [];
        for (var i = 0; i < anchorIds.length; i++) {
            var id = anchorIds[i];
            if (previewBuiltIds.indexOf(id) >= 0) continue;
            // A "text" item's id is a ClayItem property, not an HTML id: go through its
            // $manipulatorTarget (the inner <p>)
            var anchor = config.getItemById(id);
            var container = anchor && anchor.$manipulatorTarget ? (anchor.$manipulatorTarget[0] || anchor.$manipulatorTarget) : null;
            if (!container || !container.parentNode) continue;   // not in this watch's page

            var wrapper = document.createElement('div');
            wrapper.style.display = 'flex';
            wrapper.style.justifyContent = 'center';
            wrapper.style.padding = '12px 0';
            var canvas = document.createElement('canvas');
            canvas.style.height = 'auto';
            canvas.style.maxWidth = '100%';
            canvas.style.border = '1px solid #888';
            wrapper.appendChild(canvas);
            container.parentNode.replaceChild(wrapper, container);

            previewBuiltIds.push(id);
            var inst = { id: id, canvas: canvas, ctx: canvas.getContext('2d'), pinned: false };
            if (previewBuiltIds.length === 1) {
                var pinned = false;
                try { pinned = pinPreview(wrapper, anchor); } catch (e) { console.error("Couldn't pin the preview:", e); }
                if (pinned) {
                    stickyPreview = inst.pinned = true;
                    var toggleSize = function() {
                        previewSmall = !previewSmall;
                        try { window.localStorage.setItem(FACE_ID + "PreviewFull", previewSmall ? "0" : "1"); } catch (e) { /* memory only */ }
                        drawPreview();
                    };
                    // The size icon sits just off the canvas's bottom-right corner: beside the face,
                    // not over it (outside the circle on round watches)
                    var holder = document.createElement('div');
                    holder.style.position = 'relative';
                    holder.style.display = 'inline-block';
                    holder.style.lineHeight = '0';
                    wrapper.replaceChild(holder, canvas);
                    holder.appendChild(canvas);
                    var icon = document.createElement('div');
                    icon.style.position = 'absolute';
                    icon.style.left = '100%';
                    icon.style.bottom = '0';
                    icon.style.marginLeft = '6px';
                    icon.style.padding = '4px';
                    icon.style.opacity = '0.7';
                    icon.style.cursor = 'pointer';
                    icon.setAttribute('role', 'button');
                    icon.setAttribute('aria-label', 'Change preview size');
                    holder.appendChild(icon);
                    inst.sizeIcon = icon;
                    canvas.style.cursor = 'pointer';
                    canvas.addEventListener('click', toggleSize);
                    icon.addEventListener('click', toggleSize);
                }
            } else {
                spares.push(anchor);
            }
            previewInstances.push(inst);
        }
        if (stickyPreview) {   // the pinned preview stands in for the rest
            spares.forEach(function(a) { a.hide(); });
            previewInstances = previewInstances.filter(function(p) { return p.pinned; });
        }
        return previewInstances.length > 0;
    };

    // The preview is a nicety: if it fails, say so on the preview (visible on a phone) and leave
    // the rest of the page working
    var drawPreview = function() {
        try {
            drawPreviewUnsafe();
        } catch (err) {
            console.error("Preview failed to draw:", err);
            try {
                previewInstances.forEach(function(inst) {
                    var c = inst.canvas, ctx = c && c.getContext && c.getContext("2d");
                    if (!ctx) return;
                    ctx.save();
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    var size = Math.max(10, Math.round(c.width / 22));
                    ctx.font = size + "px sans-serif";
                    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
                    ctx.fillRect(0, c.height - size * 5, c.width, size * 5);
                    ctx.fillStyle = "#ff6060";
                    var text = "Preview error: " + (err && (err.message || err)) +
                               (err && err.stack ? " @ " + String(err.stack).split("\n").slice(0, 2).join(" ") : "");
                    var words = text.split(" "), line = "", y = c.height - size * 4;
                    words.forEach(function(word) {
                        if (ctx.measureText(line + word).width > c.width - 8 && line) { ctx.fillText(line, 4, y); y += size; line = ""; }
                        line += word + " ";
                    });
                    ctx.fillText(line, 4, y);
                    ctx.restore();
                });
            } catch (e) { /* nothing more to do */ }
        }
    };

    var drawPreviewUnsafe = function() {
        if (!ensurePreviewCanvases()) return;
        var model = getPreviewModel();
        // 2-3x, so shapes stay crisp when the canvas is scaled up
        var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 2;
        var scale = Math.max(2, Math.min(3, Math.ceil(dpr)));
        previewInstances.forEach(function(inst) {
            inst.canvas.width = model.w * scale;
            inst.canvas.height = model.h * scale;
            inst.canvas.style.width = previewCssWidth(inst, model.w) + 'px';
            if (inst.sizeIcon) inst.sizeIcon.innerHTML = previewSmall ? SIZE_ICON_EXPAND : SIZE_ICON_SHRINK;
            inst.canvas.style.borderRadius = model.round ? '50%' : '4px';
            inst.ctx.save();
            inst.ctx.scale(scale, scale);
            paintPreview(inst.ctx, model, scale);
            inst.ctx.restore();
        });
    };

    var initPreview = function() {
        PREVIEW_WATCHED_KEYS.forEach(function(key) {
            var item = config.getItemByMessageKey(key);
            if (item) item.on('change', drawPreview);
        });
        PREVIEW_TYPED_KEYS.forEach(function(key) {
            var input = inputOf(config.getItemByMessageKey(key));
            if (input && input.addEventListener) input.addEventListener('input', drawPreview);
        });
        drawPreview();                         // system fonts first,
        loadPreviewFonts().then(drawPreview);  // then again with the real ones
    };

    // =================================================================
    // Tabs (and landscape)
    // =================================================================
    // FACE: the tabs and the headings ("heading" items' text) that go in each. Each setting goes
    // with the heading above it; what comes before a section's first heading goes with that
    // heading. Tabs hide with their own class, so Clay's hide/show still works inside a tab.
    // Only the last Save button is kept, at the end of whichever tab is open.
    var TABS = [
        { name: "Layout", heads: ["Style", "Positions"] },
        { name: "Text", heads: ["Time", "Date", "Battery & Logo", "Weather"] },
        { name: "Dial", heads: ["Tickmarks", "Hand"] },
        { name: "Colours", heads: ["Background", "Colours", "Position Colours", "Custom Colours"] },
        { name: "Alerts", heads: ["Bluetooth & Quiet Time"] }
    ];
    // FACE (optional): move items between tabs or sections before they're tagged
    var beforeTabs = function(form, tabOfHeading) { };
    // FACE (optional): controls that sit under the pinned preview, above the tab bar (Phoenix's
    // Day/Night preview switch). `box` is the pinned preview's box (or the tab bar's own holder
    // when the preview couldn't be pinned). They stay with the preview in landscape.
    // Monologue: the 12h / 24h switch
    var underPreview = function(box) {
        var row = document.createElement("div");
        row.style.cssText = "display:flex;margin-top:6px;border-radius:4px;overflow:hidden;flex:none;";
        clockButtons = [false, true].map(function(is24h) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = is24h ? "24h" : "12h";
            b.setAttribute("aria-label", "Preview a " + b.textContent + " clock");
            b.style.cssText = "width:auto;min-width:0;height:auto;margin:0;padding:4px 14px;border:0;border-radius:0;" +
                              "box-shadow:none;font:inherit;font-size:13px;line-height:1.3;text-transform:none;";
            b.addEventListener("click", function(e) { e.stopPropagation(); showClock(is24h); });
            row.appendChild(b);
            return { el: b, is24h: is24h };
        });
        box.appendChild(row);
        showClock(preview24h);
    };
    // FACE (optional): runs whenever a tab is shown (at the start too), with the tab's name
    // (Phoenix: the preview shows night colours on the Night tab)
    var onTabChange = function(tabName, byUser) { };

    var initTabs = function() {
        var form = document.getElementById ? document.getElementById("main-form") : null;
        if (!form || !form.querySelectorAll) return;
        var tabOfHeading = function(el) {
            var text = (el.textContent || "").trim().toLowerCase();
            for (var t = 0; t < TABS.length; t++) {
                for (var h = 0; h < TABS[t].heads.length; h++) {
                    if (TABS[t].heads[h].toLowerCase() === text) return t;
                }
            }
            return -1;
        };
        beforeTabs(form, tabOfHeading);

        var sections = [].slice.call(form.querySelectorAll(".section"));
        var tagged = [];   // [{ el, tab }]
        sections.forEach(function(section) {
            var comps = [].slice.call(section.children);
            var tab = -1;
            comps.some(function(c) {
                if (c.classList.contains("component-heading")) { tab = tabOfHeading(c); return tab >= 0; }
                return false;
            });
            comps.forEach(function(c) {
                if (c.classList.contains("component-heading")) {
                    var t = tabOfHeading(c);
                    if (t >= 0) tab = t;
                }
                if (c.classList.contains("component-submit")) return;
                tagged.push({ el: c, tab: tab });
            });
        });
        if (!tagged.length) return;
        var submits = [].slice.call(form.querySelectorAll(".component-submit"));
        submits.forEach(function(c, k) { if (k < submits.length - 1) c.classList.add(FACE_ID + "-tab-off"); });

        var style = document.createElement("style");
        style.textContent =
            "." + FACE_ID + "-tab-off { display: none !important; }" +
            "." + FACE_ID + "-tabs { display: flex; width: 100%; overflow-x: auto; scrollbar-width: none; margin-top: 8px;" +
            "  border-top: 1px solid #484848; }" +
            "." + FACE_ID + "-tabs::-webkit-scrollbar { display: none; }" +
            "." + FACE_ID + "-tabs button { flex: 1 1 auto; width: auto !important; min-width: 0 !important; height: auto !important;" +
            "  line-height: 1.2 !important; margin: 0 !important; padding: 11px 6px 8px; background: none !important;" +
            "  border: 0; border-radius: 0; border-bottom: 3px solid transparent; box-shadow: none; color: #bbb;" +
            "  font: inherit; font-size: 15px; text-transform: none; white-space: nowrap; }" +
            "." + FACE_ID + "-tabs button.on { color: #fff; border-bottom-color: #ff4700; }";
        document.head.appendChild(style);

        // The bar goes in the pinned preview, so it stays on screen; if the preview couldn't be
        // pinned, it's pinned on its own at the top of the settings
        var pinned = null;
        previewInstances.forEach(function(p) { if (p.pinned) pinned = p.canvas; });
        while (pinned && pinned.parentNode !== form) pinned = pinned.parentNode;
        var bar = document.createElement("div");
        bar.className = FACE_ID + "-tabs";
        bar.setAttribute("role", "tablist");
        var marker = document.createElement("div");   // where the settings start, to scroll back to
        if (pinned) {
            pinned.style.flexDirection = "column";
            pinned.style.alignItems = "center";
            pinned.style.paddingBottom = "0";
            try { underPreview(pinned); } catch (e) { console.log('underPreview: ' + e); }
            pinned.appendChild(bar);
            form.insertBefore(marker, pinned);
        } else {
            var holder = document.createElement("div");
            holder.style.position = "-webkit-sticky";
            holder.style.position = "sticky";
            holder.style.top = "0";
            holder.style.zIndex = "50";
            holder.style.background = "#333333";
            try { underPreview(holder); } catch (e) { console.log('underPreview: ' + e); }
            holder.appendChild(bar);
            form.insertBefore(holder, sections[0]);
            form.insertBefore(marker, holder);
        }

        var buttons = TABS.map(function(t, i) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = t.name;
            b.setAttribute("role", "tab");
            b.addEventListener("click", function() { select(i, true); });
            bar.appendChild(b);
            return b;
        });
        var select = function(i, byUser) {
            buttons.forEach(function(b, k) {
                b.classList.toggle("on", k === i);
                b.setAttribute("aria-selected", k === i ? "true" : "false");
            });
            tagged.forEach(function(t) { t.el.classList.toggle(FACE_ID + "-tab-off", t.tab !== i); });
            sections.forEach(function(section) {   // (no empty section boxes)
                var any = tagged.some(function(t) { return t.tab === i && t.el.parentNode === section; });
                section.classList.toggle(FACE_ID + "-tab-off", !any);
            });
            try { window.localStorage.setItem(FACE_ID + "Tab", String(i)); } catch (e) { /* memory only */ }
            try { onTabChange(TABS[i].name, byUser); } catch (e) { console.log('onTabChange: ' + e); }
            if (byUser) {   // back to the start of the tab, if scrolled past it
                var top = marker.getBoundingClientRect().top + (window.pageYOffset || 0);
                if ((window.pageYOffset || 0) > top) window.scrollTo(0, top);
            }
        };
        // A tab with nothing to show on this watch is left out
        var offered = TABS.map(function(t, i) {
            return tagged.some(function(x) {
                return x.tab === i && !x.el.classList.contains("hide") && !x.el.classList.contains("component-heading");
            });
        });
        buttons.forEach(function(b, i) { if (!offered[i]) b.style.display = "none"; });
        var first = offered.indexOf(true);
        if (first < 0) first = 0;
        try {
            var saved = parseInt(window.localStorage.getItem(FACE_ID + "Tab"), 10);
            if (saved >= 0 && saved < TABS.length && offered[saved]) first = saved;
        } catch (e) { /* first tab */ }
        select(first, false);

        // Landscape on a phone (wider than tall, and short): the page has hardly any height, so the
        // pinned preview moves to a column of its own on the left, and the tabs are pinned at the
        // top of the settings beside it. Back as it was when the phone turns upright.
        if (!pinned) return;
        var side = null;
        var landscape = false;
        var toLandscape = function() {
            var body = document.body;
            var box = pinned.firstChild;   // the canvas's box: the preview and its size icon
            var width = Math.min(Math.round(window.innerWidth * 0.4), (box ? box.offsetWidth : 140) + 56);
            pinned.dataset.portraitStyle = pinned.getAttribute("style") || "";
            pinned.style.position = "fixed";
            pinned.style.left = "0";
            pinned.style.top = "0";
            pinned.style.bottom = "0";
            pinned.style.width = width + "px";
            pinned.style.margin = "0";
            pinned.style.padding = "8px 0";
            pinned.style.justifyContent = "center";
            pinned.style.boxShadow = "2px 0 6px rgba(0, 0, 0, 0.5)";
            pinned.style.overflowY = "auto";
            pinned.style.overflowX = "hidden";   // (the size icon sits just outside the canvas)
            body.dataset.portraitPadding = body.style.paddingLeft || "";
            var bodyLeft = parseFloat(window.getComputedStyle(body).paddingLeft) || 0;
            body.style.paddingLeft = (width + bodyLeft) + "px";
            if (!side) {
                side = document.createElement("div");
                side.style.position = "-webkit-sticky";
                side.style.position = "sticky";
                side.style.top = "0";
                side.style.zIndex = "50";
                side.style.background = window.getComputedStyle(body).backgroundColor || "#333333";
                side.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.5)";
            }
            side.style.marginLeft = "-" + bodyLeft + "px";
            side.style.marginRight = "-" + (parseFloat(window.getComputedStyle(body).paddingRight) || 0) + "px";
            form.insertBefore(side, pinned);
            side.appendChild(bar);
            bar.style.marginTop = "0";
            bar.style.borderTop = "0";
        };
        var toPortrait = function() {
            pinned.setAttribute("style", pinned.dataset.portraitStyle || "");
            document.body.style.paddingLeft = document.body.dataset.portraitPadding || "";
            pinned.appendChild(bar);
            bar.style.marginTop = "";
            bar.style.borderTop = "";
            if (side && side.parentNode) side.parentNode.removeChild(side);
        };
        var layout = function(force) {
            var want = window.innerWidth > window.innerHeight && window.innerHeight <= 500;
            if (landscape && (!want || force)) { toPortrait(); landscape = false; }   // (force: re-measure)
            if (want && !landscape) { toLandscape(); landscape = true; }
        };
        layout();
        window.addEventListener("resize", function() { layout(); });
        pinned.addEventListener("click", function() { setTimeout(function() { layout(true); }, 50); });   // (size change)
        window.addEventListener("orientationchange", function() { setTimeout(layout, 200); });
    };

    // =================================================================
    // Guard against restored form values
    // =================================================================
    // Some web views (the Pebble Android app's especially) "restore" a page's controls from an
    // earlier visit when settings open again, matching them by position, not by setting: sliders
    // and menus can show stale or other settings' values, and Save then sends them. So every
    // control is autocomplete="off", and until the user first touches, clicks, types or moves
    // focus, any setting that changes without this page's own code setting it is put back.
    // Call acceptPageChanges(['Key']) when the page itself fills a setting in before then.
    var acceptPageChanges = function() {};
    var readItem = function(item) { try { return item.get(); } catch (e) { return undefined; } };
    var guardAgainstFormRestore = function() {
        var controls = document.querySelectorAll('form, input, select, textarea');
        for (var c = 0; c < controls.length; c++) controls[c].setAttribute('autocomplete', 'off');
        if (typeof config.getAllItems !== 'function') return;
        var items = config.getAllItems().filter(function(item) {
            return item.messageKey && typeof item.get === 'function' && typeof item.set === 'function';
        });
        var saved = {};
        items.forEach(function(item) { saved[item.messageKey] = readItem(item); });
        acceptPageChanges = function(keys) {
            keys.forEach(function(key) {
                var item = config.getItemByMessageKey(key);
                if (item && key in saved) saved[key] = readItem(item);
            });
        };
        var active = true;
        var putBack = function(when) {
            if (!active) return;
            items.forEach(function(item) {
                var want = saved[item.messageKey], have = readItem(item);
                if (String(have) !== String(want)) {
                    console.log('Settings page: ' + item.messageKey + ' put back to ' + want + ' (changed to ' + have + ' by itself, ' + when + ')');
                    item.set(want);
                }
            });
            // custom pickers standing in for hidden settings: show those settings again
            var inputs = document.querySelectorAll('input');
            for (var i = 0; i < inputs.length; i++) {
                if (inputs[i].facePicker && inputs[i].facePicker.sync) inputs[i].facePicker.sync();
            }
        };
        var stop = function() {
            if (!active) return;
            active = false;
            acceptPageChanges = function() {};
            ['touchstart', 'mousedown', 'keydown', 'focusin'].forEach(function(type) {
                document.removeEventListener(type, stop, true);
            });
        };
        ['touchstart', 'mousedown', 'keydown', 'focusin'].forEach(function(type) {
            document.addEventListener(type, stop, true);
        });
        window.addEventListener('pageshow', function() { putBack('page shown'); });
        window.addEventListener('load', function() { putBack('page loaded'); });
        [100, 500, 1500, 3000].forEach(function(ms) { setTimeout(function() { putBack('after ' + ms + 'ms'); }, ms); });
        setTimeout(stop, 3100);
    };

    // =================================================================
    // Android sliders
    // =================================================================
    // On Android, Chrome's slider jumps to wherever a finger lands on its track before it can tell
    // a scroll from a tap, so starting a scroll on a slider moved it. iPhones only drag from the
    // thumb. So on Android: the slider takes no touches itself, and its box handles them:
    //  - a touch on the thumb drags it once it moves sideways (up or down scrolls the page)
    //  - a tap on the track moves the slider there when the finger lifts
    //  - anything else (a scroll starting on the track) only scrolls
    var SLIDER_SLOP = 8;   // px a finger may move and still be a tap
    var sliderLikeIOS = function() {
        if (!/Android/i.test(navigator.userAgent || '')) return;
        if (typeof config.getAllItems !== 'function') return;
        var style = document.createElement('style');
        style.textContent = '.component-slider input[type=range] { pointer-events: none; }' +
                            '.component-slider .input { touch-action: pan-y; }';
        document.head.appendChild(style);
        config.getAllItems().forEach(function(item) {
            if (!item || !item.config || item.config.type !== 'slider') return;
            var range = inputOf(item);
            var box = range && range.parentNode;
            if (!box || !box.addEventListener) return;
            var min = parseFloat(range.min) || 0, max = parseFloat(range.max), step = parseFloat(range.step) || 1;
            if (!(max > min)) return;
            var geometry = function() {   // (the thumb is as wide as the slider is tall)
                var r = range.getBoundingClientRect();
                return { left: r.left + r.height / 2, span: Math.max(1, r.width - r.height), half: r.height / 2 };
            };
            var valueAt = function(x) {
                var g = geometry();
                var f = Math.max(0, Math.min(1, (x - g.left) / g.span));
                var v = min + Math.round(f * (max - min) / step) * step;
                return Math.max(min, Math.min(max, parseFloat(v.toFixed(6))));
            };
            var setTo = function(v) { if (item.get() !== v) item.set(v); };
            var touch = null;
            box.addEventListener('touchstart', function(e) {
                var t = e.touches && e.touches.length === 1 ? e.touches[0] : null;
                if (!t) { touch = null; return; }
                var g = geometry();
                var thumb = g.left + g.span * (item.get() - min) / (max - min);
                touch = { x: t.clientX, y: t.clientY, offset: t.clientX - thumb,
                          onThumb: Math.abs(t.clientX - thumb) <= g.half + SLIDER_SLOP, mode: null };
            }, { passive: true });
            box.addEventListener('touchmove', function(e) {
                var t = e.touches && e.touches[0];
                if (!touch || !t || touch.mode === 'scroll') return;
                var dx = Math.abs(t.clientX - touch.x), dy = Math.abs(t.clientY - touch.y);
                if (!touch.mode) {
                    if (dx <= SLIDER_SLOP && dy <= SLIDER_SLOP) return;
                    touch.mode = (touch.onThumb && dx >= dy) ? 'drag' : 'scroll';
                }
                if (touch.mode === 'drag') {
                    if (e.cancelable) e.preventDefault();
                    setTo(valueAt(t.clientX - touch.offset));
                }
            }, { passive: false });
            box.addEventListener('touchend', function(e) {
                if (touch && !touch.mode) {
                    setTo(valueAt(touch.onThumb ? touch.x - touch.offset : touch.x));
                    if (e.cancelable) e.preventDefault();
                }
                touch = null;
            });
            box.addEventListener('touchcancel', function() { touch = null; });
            // (the slider sits in a <label>: a click would focus the number box and open the keyboard)
            box.addEventListener('click', function(e) { e.preventDefault(); });
        });
    };

    // =================================================================
    // FACE: the face's own show/hide rules go here, each run once at build and on 'change'.
    // =================================================================
    // The second time zone's search shows every zone that has all the words typed, in its name or its country's.
    var TIME_ZONES = (config.meta && config.meta.userData && config.meta.userData.timeZones) || [];
    var plain = function(text) {
        text = String(text).toLowerCase().replace(/_/g, " ");
        return text.normalize ? text.normalize("NFD").replace(/[\u0300-\u036f]/g, "") : text;
    };
    var findZones = function(typed) {
        var words = plain(typed).split(/[\s,]+/).filter(function(w) { return w; });
        var whole = [], starts = [], rest = [];   // the best matches first: the first word typed as a whole word, or starting one
        TIME_ZONES.forEach(function(zone) {
            var text = plain(zone.join(" "));
            if (!words.every(function(w) { return text.indexOf(w) >= 0; })) return;
            text = " " + text.replace(/[\/,()]+/g, " ") + " ";
            var first = words[0] || "";
            (text.indexOf(" " + first + " ") >= 0 ? whole : text.indexOf(" " + first) >= 0 ? starts : rest).push(zone);
        });
        return whole.concat(starts, rest);
    };
    // A text box with a list to pick from under it. find(typed, show) calls show([[label, value]...], what to
    // say if there are none) with what matches; done(typed, value) gets the value picked, or undefined if the
    // box was left without picking, and returns the text the box is to keep.
    var searchBox = function(item, onOpen, find, done) {
        var input = inputOf(item);
        if (!input) return;
        var box = document.createElement("ul"), row = "padding:0.5rem 0.6rem;";
        box.className = "zone-list";
        box.style.cssText = "position:absolute;top:100%;left:0;right:0;z-index:1000;list-style:none;margin:0;padding:0;" +
            "background:#333;color:#fff;border:1px solid #767676;border-radius:0.25rem;max-height:14rem;overflow-y:auto;display:none";
        input.parentNode.style.position = "relative";
        input.parentNode.insertBefore(box, input.nextSibling);
        ["autocapitalize", "autocorrect", "spellcheck"].forEach(function(a) { input.setAttribute(a, a === "spellcheck" ? "false" : "off"); });
        var keep = function(typed, value) {
            var text = done(typed, value);
            if (item.get() !== text || input.value !== text) item.set(text);
        };
        var show = function(found, none) {
            if (document.activeElement !== input) return;   // (left while a search was still going)
            box.innerHTML = "";
            found.forEach(function(entry) {
                var li = document.createElement("li");
                li.style.cssText = row + "cursor:pointer;border-bottom:1px solid #484848";
                li.textContent = entry[0];
                li.addEventListener("mousedown", function(e) {   // (before the box loses focus)
                    e.preventDefault();
                    keep(entry[0], entry[1]);
                    input.blur();
                });
                box.appendChild(li);
            });
            if (!found.length && none) {
                var li = document.createElement("li");
                li.style.cssText = row + "color:#aaa";
                li.textContent = none;
                box.appendChild(li);
            }
            box.scrollTop = 0;
            box.style.display = found.length || none ? "block" : "none";
        };
        box.addEventListener("click", function(e) { e.preventDefault(); });   // (it's inside the box's label, which would focus it again)
        input.addEventListener("focus", function() { input.select(); if (onOpen) find("", show); });
        input.addEventListener("input", function() { find(input.value, show); });
        input.addEventListener("blur", function() {
            box.style.display = "none";
            keep(input.value, undefined);
        });
    };

    var initTimeZone = function() {
        var item = config.getItemByMessageKey("TimeZone");
        if (!item || !TIME_ZONES.length) return;
        var kept = item.get();
        searchBox(item, true, function(typed, show) {
            show(findZones(typed).map(function(zone) {
                return [zone[0].replace(/_/g, " ") + (zone[1] ? " (" + zone[1] + ")" : ""), zone[0]];
            }), "No time zone matches");
        }, function(typed, zone) {
            // typed in full counts; anything else goes back to the last one picked
            var whole = zone ? null : TIME_ZONES.filter(function(z) { return plain(z[0]) === plain(typed).trim(); })[0];
            kept = zone || (whole ? whole[0] : kept);
            return kept;
        });
    };

    // Places for the weather, from Photon (OpenStreetMap), as Tangent. Lat and Long are only ever set by picking
    // one; leaving the box empty goes back to the phone's location.
    var initPlaceSearch = function() {
        var item = config.getItemByMessageKey("LocationQuery");
        var lat = config.getItemByMessageKey("Lat"), lon = config.getItemByMessageKey("Long");
        if (!item || !lat || !lon) return;
        lat.hide();
        lon.hide();
        var timer = null, latest = 0, kept = item.get();
        searchBox(item, false, function(typed, show) {
            clearTimeout(timer);
            var mine = ++latest;
            if (typed.trim().length < 2) { show([]); return; }
            timer = setTimeout(function() {
                var xhr = new XMLHttpRequest();
                var failed = function() { if (mine === latest) show([], "The search didn't work: check the phone's internet"); };
                xhr.onload = function() {
                    if (mine !== latest) return;
                    var found = [], seen = {};
                    try {
                        JSON.parse(xhr.responseText).features.forEach(function(f) {
                            var p = f.properties || {}, at = f.geometry.coordinates;   // (longitude first)
                            var name = p.name || p.city || p.street;
                            if (!name) return;
                            var label = [name, p.county, p.state, p.country].filter(function(part, i, all) {
                                return part && all.indexOf(part) === i;
                            }).join(", ");
                            if (seen[label]) return;
                            seen[label] = true;
                            found.push([label, { lat: at[1], lon: at[0] }]);
                        });
                    } catch (e) { failed(); return; }
                    show(found, "No place matches");
                };
                xhr.onerror = xhr.ontimeout = failed;
                xhr.open("GET", "https://photon.komoot.io/api/?limit=8&lang=en&q=" + encodeURIComponent(typed));
                xhr.timeout = 8000;
                xhr.send();
            }, 300);
        }, function(typed, place) {
            if (place) {
                kept = typed;
                lat.set(String(place.lat));
                lon.set(String(place.lon));
            } else if (!typed.trim()) {
                kept = "";
                lat.set("");
                lon.set("");
            }
            return kept;
        });
    };

    var initFaceRules = function() {
        // [ the settings it depends on, the rule ]
        var rules = [
            // the reconnect buzz follows the disconnect one, so there's nothing to choose with "Never"
            [["VibeMode"], function() { setVisible(config.getItemByMessageKey("ReconnectBuzz"), getVal("VibeMode", "0") !== "2"); }],
            // a leading zero setting shows on its own clock (not when the page opens)
            [["AddZero12h"], function() { if (clockButtons) showClock(false); }],
            [["RemoveZero24h"], function() { if (clockButtons) showClock(true); }],
            [["showMinorTick"], function() { setVisible(config.getItemByMessageKey("MinorTickCount"), getBoolVal("showMinorTick", true)); }]
        ];
        // an empty position has no size, and only a date has a date format
        ["Top", "Right", "Bottom", "Left"].forEach(function(name) {
            rules.push([["Pos" + name], function() {
                setVisible(config.getItemByMessageKey("Size" + name), getVal("Pos" + name, "em") !== "em");
                setVisible(config.getItemByMessageKey("Date" + name), getVal("Pos" + name, "em") === "dt");
            }]);
        });
        // what steps, the second time zone and the Pebble app's complications need, while a position shows them
        var positions = SLOT_NAMES.map(function(n) { return "Pos" + n; });
        var hasSecond = function(key) { return ["hr", "lo", "em"].indexOf(getVal(key, "em")) < 0; };   // (prv_second_shows)
        rules.push([positions.concat(["PosTop2", "PosBottom2", "WeatherProv"]), function() {
            var shown = positions.map(function(key) { return getVal(key, "em"); });
            ["Top", "Bottom"].forEach(function(name) {
                var second = config.getItemByMessageKey("Pos" + name + "2"), on = hasSecond("Pos" + name);
                setVisible(second, on);
                setVisible(config.getItemByMessageKey("Date" + name + "2"), on && !!second && second.get() === "dt");
                if (on && second) shown.push(second.get());
            });
            var any = function(pattern) { return shown.some(function(s) { return pattern.test(s); }); };
            ["TimeZone", "TZLabel"].forEach(function(key) { setVisible(config.getItemByMessageKey(key), any(/^tz$/)); });
            setVisible(config.getItemByMessageKey("TZShowAMPM"), any(/^(tz|sn|ss|p[1-5])$/));
            setVisible(config.getItemByMessageKey("StepSeparator"), any(/^st$/));
            setVisible(config.getItemById("APP_HELP"), any(/^p[1-5]$/));
            var weather = any(/^(we|wi|wt|fi|hl|fc)$/), place = weather || any(/^(sn|ss|mo)$/);
            setVisible(config.getItemById("WEATHER_NONE"), !place);
            setVisible(config.getItemByMessageKey("LocationQuery"), place);
            ["WeatherUnit", "WeatherProv", "UpSlider", "RefreshWeatherOnLaunch", "ShakeToRefreshWeather"].forEach(function(key) {
                setVisible(config.getItemByMessageKey(key), weather);
            });
            setVisible(config.getItemByMessageKey("APIKEY_User"), weather && getVal("WeatherProv", "ds") !== "ds");
        }]);
        // a colour for each position and second line that shows something: with Custom colours just a picker,
        // with a theme a switch, and its picker while it's on
        rules.push([positions.concat(["PosTop2", "PosBottom2", "EnableBatteryLine", "BatteryLineAt", "ThemeSelect"], OWN_COLOUR_KEYS), function() {
            var custom = isCustomTheme();
            ["POSITION_COLOURS_HEADING", "POSITION_COLOURS_HELP"].forEach(function(id) { setVisible(config.getItemById(id), !custom); });
            // the battery line's, while there is one (not with a second line, which takes its place)
            // (addedLine: an added one needs a position that shows something and hasn't a line of its own)
            var room = ["Top", "Bottom", "Right", "Left"].map(function(name, i) {   // (as BatteryLineAt counts them)
                var shows = getVal("Pos" + name, "em"), two = i < 2 && hasSecond("Pos" + name) && getVal("Pos" + name + "2", "em") !== "em";
                return two || !((shows === "hr" && i > 1) || shows === "em" || shows === "lo" || (shows === "ba" && getBoolVal("EnableBatteryLine", true)));
            });
            setVisible(config.getItemByMessageKey("BatteryLineAt"), room.indexOf(true) >= 0);
            var line = !!room[getIntVal("BatteryLineAt", 0) - 1] || getBoolVal("EnableBatteryLine", true) && SLOT_NAMES.some(function(name) {
                var shows = getVal("Pos" + name, "em");
                return shows === "lo" || (shows === "ba" && getVal("Pos" + name + "2", "em") === "em");
            });
            setVisible(config.getItemByMessageKey("BatteryLineColor"), line && custom);
            setVisible(config.getItemByMessageKey("OwnColourLine"), line && !custom);
            setVisible(config.getItemByMessageKey("ColourLine"), line && !custom && getBoolVal("OwnColourLine", false));
            OWN_COLOURS.forEach(function(name) {
                var second = /2$/.test(name), used = getVal("Pos" + name, "em") !== "em" && (!second || hasSecond("Pos" + name.slice(0, -1)));
                setVisible(config.getItemByMessageKey("Custom" + name), used && custom);
                setVisible(config.getItemByMessageKey("OwnColour" + name), used && !custom);
                setVisible(config.getItemByMessageKey("Colour" + name), used && !custom && getBoolVal("OwnColour" + name, false));
            });
        }]);
        rules.forEach(function(rule) {
            rule[0].forEach(function(key) {
                var item = config.getItemByMessageKey(key);
                if (item) item.on('change', rule[1]);
            });
            rule[1]();
        });
    };

    config.on(config.EVENTS.AFTER_BUILD, function() {
        try { sliderLikeIOS(); } catch (e) { console.log('sliders: ' + e); }
        initFaceRules();
        try { initTimeZone(); } catch (e) { console.log('time zone: ' + e); }
        try { initPlaceSearch(); } catch (e) { console.log('places: ' + e); }
        try { initBackgrounds(); } catch (e) { console.log('backgrounds: ' + e); }
        THEME_SELECT_KEYS.forEach(function(key) {
            var item = config.getItemByMessageKey(key);
            if (item) item.on('change', updateCustomColourVisibility);
        });
        updateCustomColourVisibility();
        initPresetLoaders();
        initPreview();
        try { initTabs(); } catch (e) { console.error("Couldn't add the tabs:", e); }   // after the preview: the bar goes in it
        guardAgainstFormRestore();   // last: what the page shows now is what it keeps
    });
};
