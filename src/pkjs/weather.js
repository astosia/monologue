// Shared weather module for astosia's watchfaces (see references/weather-suncalc.md).
// Built from Tangent's weather.js (providers, icon tables, WBGT) and HybridWeather (suncalc,
// wind, pressure trend, finding the hour/day from timestamps). Promise-based; never rejects.

var WEATHER_MAX = 118;

function clampIcon(idx) {
    var n = parseInt(idx, 10);
    if (isNaN(n) || n < 0 || n > WEATHER_MAX) {
        return 0;
    }
    return n;
}

// ---- Weather icons: ONE standard for every provider (references/weather-suncalc.md, "Icons") ----
//
// The watch's weather_conditions[] (Weather.c, the same 0-118 table in Tangent, HybridWeather and
// Phoenix) is ordered by OpenWeatherMap condition: row 0 is "unknown", then two rows (day, night)
// per OWM code in the order below, so 200 day = 1, 200 night = 2, 201 day = 3 ... 804 night = 110.
// Rows 111-118 are spare icons.
//  - OpenWeatherMap: each code goes to its own labelled row (day or night from the icon's d/n).
//  - Open-Meteo: each WMO code goes to the OWM condition that means the same thing, so the same
//    weather shows the same icon whichever provider the user picks.
var OWM_CODES = [200, 201, 202, 210, 211, 212, 221, 230, 231, 232,
                 300, 301, 302, 310, 311, 312, 313, 314, 321,
                 500, 501, 502, 503, 504, 511, 520, 521, 522, 531,
                 600, 601, 602, 611, 612, 613, 615, 616, 620, 621, 622,
                 701, 711, 721, 731, 741, 751, 761, 762, 771, 781,
                 800, 801, 802, 803, 804];

function iconFromOWM(id, iconSuffix) {
    var k = OWM_CODES.indexOf(parseInt(id, 10));
    if (k < 0) return 0;
    return clampIcon(2 * k + (String(iconSuffix) === 'n' ? 2 : 1));
}

// Open-Meteo / WMO 4677 weather_code -> the OWM condition with the same meaning
var WMO_TO_OWM = {
    0: 800,   // clear sky
    1: 801,   // mainly clear            -> few clouds
    2: 802,   // partly cloudy           -> scattered clouds
    3: 804,   // overcast
    45: 741,  // fog
    48: 741,  // depositing rime fog     -> fog
    51: 300,  // light drizzle
    53: 301,  // moderate drizzle        -> drizzle
    55: 302,  // dense drizzle           -> heavy intensity drizzle
    56: 511,  // light freezing drizzle  -> freezing rain
    57: 511,  // dense freezing drizzle  -> freezing rain
    61: 500,  // slight rain             -> light rain
    63: 501,  // moderate rain
    65: 502,  // heavy rain              -> heavy intensity rain
    66: 511,  // light freezing rain     -> freezing rain
    67: 511,  // heavy freezing rain     -> freezing rain
    71: 600,  // slight snow             -> light snow
    73: 601,  // moderate snow           -> snow
    75: 602,  // heavy snow
    77: 600,  // snow grains             -> light snow
    80: 520,  // slight rain showers     -> light intensity shower rain
    81: 521,  // moderate rain showers   -> shower rain
    82: 531,  // violent rain showers    -> ragged shower rain (the rain-and-wind icon)
    85: 620,  // slight snow showers     -> light shower snow
    86: 622,  // heavy snow showers      -> heavy shower snow
    95: 201,  // thunderstorm            -> thunderstorm with rain
    96: 202,  // thunderstorm, slight hail -> thunderstorm with heavy rain (no hail icon)
    99: 202   // thunderstorm, heavy hail  -> thunderstorm with heavy rain
};

function iconFromOpenMeteo(weatherCode, isDay) {
    var owm = WMO_TO_OWM[parseInt(weatherCode, 10)];
    return owm === undefined ? 0 : iconFromOWM(owm, isDay ? 'd' : 'n');
}

// ---- Wet Bulb Globe Temperature (WBGT) -----------------------------------
//
// WBGT = 0.7*Tnwb + 0.2*Tg + 0.1*Ta, where Tnwb is natural wet-bulb temp,
// Tg is black-globe temp, and Ta is plain air temp (all Celsius).
//
// The full Liljegren et al. (2008) method gets Tnwb and Tg by iterating a
// heat/mass-balance equation for a wetted wick and a black globe until they
// converge - it's the reference-accuracy method WBGT sensors are checked
// against, but it's overkill for a watchface (no iterative solver, no need
// to track atmospheric pressure to 3 decimal places).
//
// Instead this uses the Dimiceli/Piltz reduced model (Dimiceli, Piltz &
// Amburn, 2011; adopted operationally by NOAA/NWS for gridded WBGT via
// NDFD), which starts from the same Hunter & Minyard (1999) black-globe
// heat-balance equation Liljegren himself builds on, but linearizes it so
// Tg drops out in closed form instead of needing iteration - matches
// full Liljegren globe temps to within about 0.7 degC in their field tests.
// Tnwb still comes from Stull's (2011) psychrometric approximation, which
// is standalone and doesn't depend on wind/solar the way Liljegren's own
// wick-balance equation does; treat that piece as the main remaining gap
// vs "true" Liljegren.
//
// The three thresholds below turn WBGT into a 0-3 level:
//   0 = White/Green (safe)  -> no icon
//   1 = Yellow                -> first warning icon
//   2 = Red                   -> second warning icon
//   3 = Black                 -> highest warning icon
//
// There isn't one single official breakpoint set for these flag colours -
// sports bodies and heat-stress guidelines differ - the values below are a
// commonly used starting point (roughly the thresholds used by several US
// high-school athletics associations). Tune them to whatever standard you
// want to follow.
var WBGT_YELLOW_C = 27; // below this: White/Green, no icon
var WBGT_RED_C = 29;
var WBGT_BLACK_C = 32;

function saturationVaporPressureHPa(tempC) {
    // Buck equation, hPa, tempC in Celsius.
    return 6.112 * Math.exp((17.502 * tempC) / (240.97 + tempC));
}

// Fallback used only if a full calc isn't possible (e.g. missing data) -
// the old Australian BOM approximation: no solar, no wind.
function calcSimplifiedWBGT(tempC, relHumidityPercent) {
    var e = (relHumidityPercent / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
    return 0.567 * tempC + 0.393 * e + 3.94;
}

function wbgtLevelFromCelsius(wbgtC) {
    if (wbgtC >= WBGT_BLACK_C) return 3;
    if (wbgtC >= WBGT_RED_C) return 2;
    if (wbgtC >= WBGT_YELLOW_C) return 1;
    return 0;
}

// ---- Solar geometry --------------------------------------------------
//
// cosSolarZenith(lat, lon, date) -> cosine of the solar zenith angle, using
// standard declination + hour-angle astronomy (Cooper's equation for
// declination, a low-order equation-of-time correction for solar noon).
// Good to a couple of minutes of solar time, which is plenty here - Tg is
// fairly insensitive to small zenith errors except right at sunrise/sunset,
// which is exactly where Liljegren-family models are all known to be
// noisiest anyway (see Kong & Huber 2022).
function dayOfYearUTC(date) {
    var start = Date.UTC(date.getUTCFullYear(), 0, 1);
    return Math.floor((date.getTime() - start) / 86400000) + 1;
}

function cosSolarZenith(lat, lon, date) {
    var doy = dayOfYearUTC(date);
    var gamma = (2 * Math.PI / 365) * (doy - 1 + (date.getUTCHours() - 12) / 24);

    // Declination (radians), Spencer's Fourier expansion.
    var decl = 0.006918
        - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
        - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
        - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);

    // Equation of time (minutes).
    var eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
        - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));

    var utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    var solarTimeMinutes = utcMinutes + eqTime + 4 * lon; // 4 min per degree longitude
    var hourAngleDeg = (solarTimeMinutes / 4) - 180;      // 0 at local solar noon
    var hourAngle = hourAngleDeg * Math.PI / 180;

    var latRad = lat * Math.PI / 180;
    var cosZ = Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
    return Math.max(cosZ, 0); // 0 once the sun's below the horizon
}

// ---- Clear-sky solar estimate (used only for the OWM fallback, which has
// no radiation field of its own) -----------------------------------------
//
// Kasten & Czeplak (1980): clear-sky GHI from solar elevation, then their
// companion cloud-cover attenuation curve (N in oktas, 0-8) to knock it
// down for cloud cover. This is the same clear-sky model OSHA's own WBGT
// calculator uses for exactly this "no measured solar" situation.
function kastenCzeplakClearSkyWpm2(cosZenith) {
    var elevationDeg = Math.asin(cosZenith) * 180 / Math.PI;
    if (elevationDeg <= 1.15) return 0; // formula breaks down near the horizon
    var ghi = 910 * Math.sin(elevationDeg * Math.PI / 180) - 30;
    return Math.max(ghi, 0);
}

function kastenCzeplakCloudAttenuation(clearSkyWpm2, cloudFractionPercent) {
    var oktas = Math.max(0, Math.min(8, (cloudFractionPercent / 100) * 8));
    return clearSkyWpm2 * (1 - 0.75 * Math.pow(oktas / 8, 3.4));
}

// Rough direct/diffuse split when we only know total cloud cover (Open-Meteo
// gives direct_radiation/diffuse_radiation directly, so this is only used
// for the OWM fallback path). Clear sky -> mostly direct; overcast -> mostly
// diffuse. This is a heuristic, not a measured split - flag it as such if
// you're chasing more accuracy than the rest of the fallback already costs you.
function estimateDirectDiffuseFraction(cloudFractionPercent) {
    var cloudFrac = Math.max(0, Math.min(1, cloudFractionPercent / 100));
    var clearSkyDirectFraction = 0.85;
    var fdb = clearSkyDirectFraction * (1 - cloudFrac);
    return { fdb: fdb, fdif: 1 - fdb };
}

// ---- Natural wet-bulb temperature (Stull 2011 psychrometric approximation)
//
// Good to about +/-0.3 degC for RH 5-99% and T -20 to +50 degC without
// needing pressure. This part doesn't vary with wind/solar the way
// Liljegren's own wick heat-balance equation does - see note above.
function calcStullWetBulb(tempC, relHumidityPercent) {
    var T = tempC;
    var Rh = relHumidityPercent;
    return T * Math.atan(0.151977 * Math.pow(Rh + 8.313659, 0.5)) +
        Math.atan(T + Rh) -
        Math.atan(Rh - 1.676331) +
        0.00391838 * Math.pow(Rh, 1.5) * Math.atan(0.023101 * Rh) -
        4.686035;
}

// ---- Black-globe temperature (Dimiceli/Piltz/Amburn 2011 reduced model) --
//
// Closed-form linearization of the Hunter & Minyard (1999) globe
// heat-balance equation; see the block comment above. tempC/humidity/
// windMps/solarWpm2 are the usual met variables; fdb+fdif (0-1, should sum
// to ~1) are the direct-beam and diffuse fractions of that solar
// irradiance; cosZenith from cosSolarZenith(); pressureHPa is optional
// (defaults to sea-level standard - it only nudges the vapour-pressure term
// by a fraction of a percent, so it's fine to omit).
function calcDimiceliGlobeTempC(tempC, relHumidityPercent, windMps, solarWpm2, fdb, fdif, cosZenith, pressureHPa) {
    var sigma = 5.67e-8;
    var P = pressureHPa || 1013.25;
    var S = Math.max(solarWpm2, 0);

    // Actual vapour pressure (hPa) from RH and air temp, then thermal
    // (atmospheric) emissivity per Hunter & Minyard.
    var ea = (relHumidityPercent / 100) * saturationVaporPressureHPa(tempC) * (1.0007 + 0.00000346 * P);
    var epsA = 0.575 * Math.pow(ea, 1 / 7);

    // Convective heat-transfer coefficient prefactor. The regression
    // Dimiceli fit for this (h = a*S^b*cos(z)^c) needs field-calibrated
    // coefficients that aren't published in reusable form; NWS's own
    // operational NDFD implementation instead uses this same constant
    // (Boyer, NDFD WBGT Algorithm and Software Design), so that's what's
    // used here too. Wind still enters explicitly below via u^0.58.
    var h = 0.315;

    // Wind speed in meters/hour, adjusted from 10m (typical API height) down
    // to the ~2m reference height these coefficients were fit at, using a
    // simple 1/7-power-law wind profile.
    var windMps2m = Math.max(windMps, 0.1) * Math.pow(2 / 10, 1 / 7);
    var windMph = windMps2m * 3600;

    var cosZ = Math.max(cosZenith, 0.01); // avoid divide-by-zero right at the horizon
    var C = (h * Math.pow(windMph, 0.58)) / 5.3865e-8;
    var B = S * (fdb / (4 * sigma * cosZ) + (1.2 / sigma) * fdif) + epsA * Math.pow(tempC, 4);

    // Linearized quartic solve for Tg (Celsius) - see derivation notes above.
    var tg = (B + C * tempC + 7680000) / (C + 256000);
    return tg;
}

// ---- Full WBGT combine ----------------------------------------------------
//
// tempC/relHumidityPercent/windMps are standard met values; solarWpm2 is
// total (global horizontal) shortwave radiation; fdb/fdif are direct/diffuse
// fractions of it; cosZenith from cosSolarZenith(); pressureHPa optional.
function calcWBGTLiljegren(tempC, relHumidityPercent, windMps, solarWpm2, fdb, fdif, cosZenith, pressureHPa) {
    var tnwb = calcStullWetBulb(tempC, relHumidityPercent);
    var tg = calcDimiceliGlobeTempC(tempC, relHumidityPercent, windMps, solarWpm2, fdb, fdif, cosZenith, pressureHPa);
    return 0.7 * tnwb + 0.2 * tg + 0.1 * tempC;
}

// Celsius -> the unit the user asked for, rounded for display
function toDisplayTemp(tempC, useFahrenheit) {
    return Math.round(useFahrenheit ? (tempC * 9 / 5) + 32 : tempC);
}

// mm of rain expected in the next hour -> an index into the watch's 11-icon rain-amount
// set (nomos.c's rain_amount[], glyphs U+F0F6..U+F100): 0 = under 0.5mm, 1 = 0.5-1.5mm,
// ..., 10 = 9.5mm or more. Round-half-up matches those boundaries directly.
function rainAmountIndex(mm) {
    var n = Math.round(mm);
    if (isNaN(n) || n < 0) return 0;
    if (n > 10) return 10;
    return n;
}

// ---- Networking helper -------------------------------------------------

function xhrGetJSON(url, timeoutMs) {
    return new Promise(function(resolve, reject) {
        var xhr = new XMLHttpRequest();
        var timeoutId = setTimeout(function() {
            xhr.abort();
            reject(new Error('Weather request timed out'));
        }, timeoutMs || 10000);

        xhr.onload = function() {
            clearTimeout(timeoutId);
            if (xhr.status === 200) {
                try {
                    resolve(JSON.parse(xhr.responseText));
                } catch (e) {
                    reject(new Error('Failed to parse weather response: ' + e.message));
                }
            } else {
                reject(new Error('Weather GET failed with status ' + xhr.status));
            }
        };
        xhr.onerror = function() {
            clearTimeout(timeoutId);
            reject(new Error('Weather GET network error'));
        };

        xhr.open('GET', url);
        xhr.send();
    });
}

// ---- Location helper -----------------------------------------------------
// Uses manual lat/lon if provided, otherwise falls back to device geolocation

function resolveLocation(lat, lon) {
    return new Promise(function(resolve, reject) {
        if (lat !== undefined && lat !== null && lat !== '' &&
            lon !== undefined && lon !== null && lon !== '') {
            resolve({ lat: parseFloat(lat), lon: parseFloat(lon) });
            return;
        }

        navigator.geolocation.getCurrentPosition(
            function(pos) {
                resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude });
            },
            function(err) {
                reject(new Error('Geolocation failed: ' + err.message));
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
        );
    });
}

// ---- Suncalc (sunrise, sunset, moon phase), worked out on the phone with no request ----------

var suncalc = require('./suncalc.js');

var MOON_MAX = 28;   // the watch's moon_phase[] has 29 entries (0 = new moon)
var WIND_VARIABLE = 16;   // the watch's wind_direction[]: 0-15 by 22.5 degrees, 16 = variable

// Degrees (0-360, from) -> index into the watch's wind_direction[] (N = 0, NNE = 1 ... NNW = 15)
function windDirIndex(deg) {
    var n = parseFloat(deg);
    if (isNaN(n) || n < 0 || n > 360) return WIND_VARIABLE;
    return Math.round(n / 22.5) % 16;
}

function pad2(n) { return ('0' + n).slice(-2); }

// Hours and minutes of `date` as a clock at the forecast location shows them: utcOffsetSec is the
// location's offset from UTC (from the provider); unknown means the phone's own timezone.
function clockAt(date, utcOffsetSec) {
    if (typeof utcOffsetSec === 'number' && isFinite(utcOffsetSec)) {
        var shifted = new Date(date.getTime() + utcOffsetSec * 1000);
        return { h: shifted.getUTCHours(), m: shifted.getUTCMinutes() };
    }
    return { h: date.getHours(), m: date.getMinutes() };
}

function clockStrings(date, utcOffsetSec) {
    if (!date || isNaN(date.getTime())) {
        return { minutes: -1, str24: '--:--', str12: '--:--' };
    }
    var c = clockAt(date, utcOffsetSec);
    return {
        minutes: c.h * 60 + c.m,                       // minutes after midnight, location time
        str24: pad2(c.h) + ':' + pad2(c.m),            // "06:36"
        str12: (c.h % 12 || 12) + ':' + pad2(c.m)      // "6:36"
    };
}

// Sunrise, sunset and moon phase for lat/lon, today. Works with weather off and with no network.
function getSuncalc(lat, lon, utcOffsetSec) {
    var now = new Date();
    var times = suncalc.getTimes(now, lat, lon);
    var rise = clockStrings(times.sunrise, utcOffsetSec);
    var set = clockStrings(times.sunset, utcOffsetSec);
    var phase = Math.round(suncalc.getMoonIllumination(now).phase * MOON_MAX);
    if (isNaN(phase) || phase < 0 || phase > MOON_MAX) phase = 0;
    return {
        sunrise: rise.minutes, sunset: set.minutes,
        sunriseStr: rise.str24, sunsetStr: set.str24,
        sunriseStr12h: rise.str12, sunsetStr12h: set.str12,
        moonPhase: phase === MOON_MAX ? 0 : phase   // 28/28 is the next new moon
    };
}

// ---- Provider fetchers -------------------------------------------------------------------------

// Rain counts as "likely in the next hour" from this precipitation probability (%)
var RAIN_THRESHOLD_PERCENT = 30;
// Pressure trend: rising/falling once it has moved more than this (hPa) in 3 hours
var PRESSURE_TREND_HPA = 1.1;

// The index of the latest entry starting at or before now (unix seconds), or `fallback`
function indexAtOrBefore(times, nowSec, fallback) {
    if (!times || !times.length) return fallback;
    var idx = -1;
    for (var t = 0; t < times.length; t++) {
        if (times[t] <= nowSec) idx = t; else break;
    }
    return idx < 0 ? fallback : idx;
}

function pressureTrend(now, before) {
    if (typeof now !== 'number' || typeof before !== 'number') return 0;
    if (now > before + PRESSURE_TREND_HPA) return 1;   // rising
    if (now < before - PRESSURE_TREND_HPA) return 2;   // falling
    return 0;                                           // steady
}

// Every provider resolves to this shape (Celsius, m/s, hPa, mm, unix seconds), and getWeather turns
// it into the display values. A field the provider doesn't give is undefined.
function fetchOpenMeteo(lat, lon) {
    // timezone=auto: hourly/daily are laid out in the forecast location's own days.
    // past_days=1 + forecast_days=2: the next hour and 3 hours ago always exist, even around
    // midnight. The current hour and day are found from the timestamps, so the phone's timezone
    // doesn't matter.
    var url = 'https://api.open-meteo.com/v1/forecast' +
        '?latitude=' + lat + '&longitude=' + lon +
        '&current=temperature_2m,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,' +
            'shortwave_radiation,direct_radiation,diffuse_radiation,surface_pressure,uv_index' +
        '&hourly=precipitation_probability,precipitation,surface_pressure' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,' +
            'wind_speed_10m_mean,wind_direction_10m_dominant,precipitation_sum,precipitation_probability_max' +
        '&past_days=1&forecast_days=2&timezone=auto&timeformat=unixtime&wind_speed_unit=ms';

    return xhrGetJSON(encodeURI(url)).then(function(json) {
        var cur = json.current || {};
        var hourly = json.hourly || {};
        var daily = json.daily || {};
        var nowSec = Math.floor(Date.now() / 1000);
        var hourIdx = indexAtOrBefore(hourly.time, nowSec, 24);
        var nextHourIdx = Math.min(hourIdx + 1, ((hourly.time && hourly.time.length) || 1) - 1);
        var past3Idx = Math.max(hourIdx - 3, 0);
        var dayIdx = indexAtOrBefore(daily.time, nowSec, 1);
        var at = function(list, i) { return list && typeof list[i] === 'number' ? list[i] : undefined; };

        var tempC = cur.temperature_2m;
        var solar = cur.shortwave_radiation || 0;
        var fdb = solar > 0 ? Math.min((cur.direct_radiation || 0) / solar, 0.9) : 0;
        var wbgtC = calcWBGTLiljegren(tempC, cur.relative_humidity_2m, cur.wind_speed_10m || 0, solar,
                                      fdb, 1 - fdb, cosSolarZenith(lat, lon, new Date()), cur.surface_pressure);
        var forecastCode = at(daily.weather_code, dayIdx);
        return {
            icon: iconFromOpenMeteo(cur.weather_code, cur.is_day),
            forecastIcon: forecastCode === undefined ? 0 : iconFromOpenMeteo(forecastCode, 1),
            tempC: tempC,
            highC: at(daily.temperature_2m_max, dayIdx), lowC: at(daily.temperature_2m_min, dayIdx),
            rainChance: at(hourly.precipitation_probability, nextHourIdx) || 0,
            rainMm: at(hourly.precipitation, nextHourIdx) || 0,   // rain, showers and snow, as water
            precipMm: at(hourly.precipitation, nextHourIdx) || 0,
            dayRainMm: at(daily.precipitation_sum, dayIdx), dayRainChance: at(daily.precipitation_probability_max, dayIdx),
            wbgtLevel: wbgtLevelFromCelsius(wbgtC),
            uvNow: cur.uv_index, uvMax: at(daily.uv_index_max, dayIdx),
            windMs: cur.wind_speed_10m, windDeg: cur.wind_direction_10m,
            windAvgMs: at(daily.wind_speed_10m_mean, dayIdx), windAvgDeg: at(daily.wind_direction_10m_dominant, dayIdx),
            pressureHPa: cur.surface_pressure,
            pressureTrend: pressureTrend(cur.surface_pressure, at(hourly.surface_pressure, past3Idx)),
            sunrise: at(daily.sunrise, dayIdx), sunset: at(daily.sunset, dayIdx),
            utcOffsetSec: json.utc_offset_seconds
        };
    });
}

// OpenWeatherMap One Call 3.0: one request. Needs the account subscribed to "One Call by Call"
// (1,000 free calls a day, opted into separately from a plain key), or it fails with 401.
function fetchOpenWeatherMap(lat, lon, apiKey) {
    var url = 'https://api.openweathermap.org/data/3.0/onecall?lat=' + lat + '&lon=' + lon +
              '&units=metric&exclude=minutely,alerts&appid=' + apiKey;
    return xhrGetJSON(encodeURI(url)).then(function(json) {
        var hourly = json.hourly || [];
        // (no hourly history: the trend compares now with 3 hours ahead, reversed)
        return owmResult(json.current, (json.daily || [])[0], hourly[1], hourly[3], lat, lon, json.timezone_offset);
    });
}

// One Call 4.0 (June 2026): the same data split over three endpoints, so three calls a refresh.
// Its own subscription, like 3.0. Docs: https://openweathermap.org/api/one-call-4
function fetchOpenWeatherMap4(lat, lon, apiKey) {
    var base = 'https://api.openweathermap.org/data/4.0/onecall/';
    var query = '?lat=' + lat + '&lon=' + lon + '&units=metric&appid=' + apiKey;
    return Promise.all([
        xhrGetJSON(encodeURI(base + 'current' + query)),
        xhrGetJSON(encodeURI(base + 'timeline/1h' + query)),
        xhrGetJSON(encodeURI(base + 'timeline/1day' + query))
    ]).then(function(r) {
        var current = asArray(r[0].data)[0] || null;
        var hours = asArray(r[1].data);
        var days = asArray(r[2].data);
        var now = Date.now() / 1000;
        var upcoming = hours.filter(function(h) { return h.dt > now; });
        var offset = r[2].timezone_offset || r[0].timezone_offset || 0;
        var todayLocal = Math.floor((now + offset) / 86400);
        var today = days.filter(function(d) { return Math.floor((d.dt + offset) / 86400) === todayLocal; })[0];
        if (!current || !current.weather || !current.weather[0]) {
            throw new Error('One Call 4.0: no current conditions in the response');
        }
        return owmResult(current, today || days[0] || null, upcoming[0] || null, upcoming[2] || null, lat, lon, offset);
    });
}

function asArray(data) {
    if (!data) return [];
    return Array.isArray(data) ? data : [data];
}

// One Call 3.0 and 4.0 records have the same fields: `current`, `today` (a daily record),
// `nextHour` and `laterHour` (hourly records, 1 and 3 hours ahead). Asked for in metric units.
function owmResult(current, today, nextHour, laterHour, lat, lon, utcOffsetSec) {
    var w = current.weather[0];
    var cosZ = cosSolarZenith(lat, lon, new Date());
    var cloud = current.clouds !== undefined ? current.clouds : 50;
    var solar = kastenCzeplakCloudAttenuation(kastenCzeplakClearSkyWpm2(cosZ), cloud);
    var split = estimateDirectDiffuseFraction(cloud);
    var wbgtC = calcWBGTLiljegren(current.temp, current.humidity, current.wind_speed || 0, solar,
                                  split.fdb, split.fdif, cosZ, current.pressure);
    var rainMm = (nextHour && nextHour.rain && nextHour.rain['1h']) || 0;
    var snowMm = (nextHour && nextHour.snow && nextHour.snow['1h']) || 0;
    var later = laterHour && laterHour.pressure;
    return {
        icon: iconFromOWM(w.id, String(w.icon).slice(-1)),
        forecastIcon: today && today.weather && today.weather[0] ? iconFromOWM(today.weather[0].id, 'd') : 0,
        tempC: current.temp,
        highC: today && today.temp ? today.temp.max : current.temp,
        lowC: today && today.temp ? today.temp.min : current.temp,
        rainChance: nextHour ? Math.round((nextHour.pop || 0) * 100) : 0,
        rainMm: rainMm, precipMm: rainMm + snowMm,
        dayRainMm: today ? ((today.rain || 0) + (today.snow || 0)) : undefined,
        dayRainChance: today && typeof today.pop === 'number' ? Math.round(today.pop * 100) : undefined,
        wbgtLevel: wbgtLevelFromCelsius(wbgtC),
        uvNow: current.uvi, uvMax: today ? today.uvi : undefined,
        windMs: current.wind_speed, windDeg: current.wind_deg,
        windAvgMs: today ? today.wind_speed : undefined, windAvgDeg: today ? today.wind_deg : undefined,
        pressureHPa: current.pressure,
        // forecast pressure 3h ahead against now: the same rise/fall, looked at from the other end
        pressureTrend: typeof later === 'number' ? pressureTrend(later, current.pressure) : 0,
        sunrise: current.sunrise || (today && today.sunrise), sunset: current.sunset || (today && today.sunset),
        utcOffsetSec: utcOffsetSec
    };
}

// ---- Display values ----------------------------------------------------------------------------

function roundOr(value, fallback) {
    return (typeof value === 'number' && isFinite(value)) ? Math.round(value) : fallback;
}

var WIND_UNITS = {   // m/s ->
    ms: function(v) { return v; },
    kph: function(v) { return v * 3.6; },
    mph: function(v) { return v * 2.2369362920544; },
    kts: function(v) { return v * 1.9438444924574; }
};
var PRESSURE_UNITS = {   // hPa ->  (tenths are kept by the caller where it needs them)
    mb: function(v) { return v; },
    hg: function(v) { return v / 33.8639; },
    tor: function(v) { return v / 1.333; },
    atm: function(v) { return v / 1013.25; }
};

// The result with nothing known: what the watch shows as "--". Suncalc fields are filled in
// separately whenever a location is known.
function emptyResult() {
    return {
        ok: false, provider: 'none', icon: 0, forecastIcon: 0,
        temp: '--', tempFore: '--|--', high: '--', low: '--',
        rainSoon: 0, rainAmount: 0, rainChance: -1, precipChance: -1, precipTenthMm: -1,
        dayRainTenthMm: -1, dayRainChance: -1, wbgtLevel: 0, uvNow: -1, uvMax: -1,
        wind: -1, windDir: WIND_VARIABLE, windAvg: -1, windAvgDir: WIND_VARIABLE,
        pressure: -1, pressureTrend: 0,
        sunrise: -1, sunset: -1, sunriseStr: '--:--', sunsetStr: '--:--', sunriseStr12h: '--:--', sunsetStr12h: '--:--',
        moonPhase: 0, location: '', lat: null, lon: null, fetchedAt: 0
    };
}

function display(raw, opts, loc, provider) {
    var f = !!opts.fahrenheit;
    var t = function(c) { return typeof c === 'number' ? String(Math.round(f ? c * 9 / 5 + 32 : c)) : '--'; };
    var wind = WIND_UNITS[opts.windUnit || 'ms'] || WIND_UNITS.ms;
    var pres = PRESSURE_UNITS[opts.pressureUnit || 'mb'] || PRESSURE_UNITS.mb;
    var out = emptyResult();
    // Sunrise/sunset: the provider's if it gave them, else suncalc's (both in location time)
    var sc = getSuncalc(loc.lat, loc.lon, raw.utcOffsetSec);
    var rise = raw.sunrise ? clockStrings(new Date(raw.sunrise * 1000), raw.utcOffsetSec) : null;
    var set = raw.sunset ? clockStrings(new Date(raw.sunset * 1000), raw.utcOffsetSec) : null;
    out.ok = true;
    out.provider = provider;
    out.icon = raw.icon;
    out.forecastIcon = raw.forecastIcon || 0;
    out.temp = t(raw.tempC);
    out.high = t(raw.highC);
    out.low = t(raw.lowC);
    out.tempFore = out.high + ' | ' + out.low;
    out.rainChance = roundOr(raw.rainChance, -1);
    out.rainSoon = raw.rainChance >= RAIN_THRESHOLD_PERCENT ? 1 : 0;
    out.rainAmount = rainAmountIndex(raw.rainMm || 0);
    out.precipChance = out.rainChance;
    out.precipTenthMm = roundOr((raw.precipMm || 0) * 10, -1);
    out.dayRainTenthMm = roundOr(typeof raw.dayRainMm === 'number' ? raw.dayRainMm * 10 : undefined, -1);
    out.dayRainChance = roundOr(raw.dayRainChance, -1);
    out.wbgtLevel = raw.wbgtLevel || 0;
    out.uvNow = roundOr(raw.uvNow, -1);
    out.uvMax = roundOr(raw.uvMax, -1);
    out.wind = roundOr(typeof raw.windMs === 'number' ? wind(raw.windMs) : undefined, -1);
    out.windDir = windDirIndex(raw.windDeg);
    out.windAvg = roundOr(typeof raw.windAvgMs === 'number' ? wind(raw.windAvgMs) : undefined, -1);
    out.windAvgDir = windDirIndex(raw.windAvgDeg);
    out.pressure = typeof raw.pressureHPa === 'number' ? Math.round(pres(raw.pressureHPa) * 100) / 100 : -1;
    out.pressureTrend = raw.pressureTrend || 0;
    out.sunrise = rise ? rise.minutes : sc.sunrise;
    out.sunset = set ? set.minutes : sc.sunset;
    out.sunriseStr = rise ? rise.str24 : sc.sunriseStr;
    out.sunsetStr = set ? set.str24 : sc.sunsetStr;
    out.sunriseStr12h = rise ? rise.str12 : sc.sunriseStr12h;
    out.sunsetStr12h = set ? set.str12 : sc.sunsetStr12h;
    out.moonPhase = sc.moonPhase;
    out.lat = loc.lat;
    out.lon = loc.lon;
    out.location = Math.round(loc.lat * 100) / 100 + ',' + Math.round(loc.lon * 100) / 100;
    out.fetchedAt = Math.floor(Date.now() / 1000);
    return out;
}

// ---- Public API --------------------------------------------------------------------------------

// Weather counts as on while the setting is unset (installs that haven't saved settings since
// the switch was added); only an explicit false turns it off.
function weatherOn(settings) {
    var v = settings ? settings.UseWeather : undefined;
    return !(v === false || v === 0 || v === '0' || v === 'false');
}

// One fetch at a time: a second call while one is running gets the same promise rather than
// starting another (GPS with high accuracy can answer several times; the watch can ask twice).
var inFlight = null;

// get(settings[, opts]) -> Promise of the result above. Never rejects: on failure it resolves
// to emptyResult() with ok: false and `error`, plus suncalc if the location was found.
//
// settings (friendly names, as Clay saves them):
//   UseWeather   - on unless explicitly false
//   WeatherProv  - 'ds' (Open-Meteo, default, no key) | 'owm' (One Call 3.0) | 'owm4' (One Call 4.0)
//   Lat, Long    - manual location (from the settings page's place search); else GPS
//   APIKEY_User  - the user's own OpenWeatherMap key (never a key built into the code)
//   WeatherUnit  - truthy = Fahrenheit
// opts: { windUnit: 'ms'|'kph'|'mph'|'kts', pressureUnit: 'mb'|'hg'|'tor'|'atm',
//         fahrenheit (overrides WeatherUnit), providerCodes: ['ds','owm',...] for numeric dropdowns }
function getWeather(settings, opts) {
    settings = settings || {};
    opts = opts || {};
    if (inFlight) return inFlight;
    var provider = settings.WeatherProv || 'ds';
    if (opts.providerCodes && /^\d+$/.test(String(provider))) {   // a numeric dropdown value
        provider = opts.providerCodes[parseInt(provider, 10)] || 'ds';
    }
    var fahrenheit = opts.fahrenheit !== undefined ? !!opts.fahrenheit : !!settings.WeatherUnit;
    var useWeather = weatherOn(settings);
    var loc = null;

    inFlight = resolveLocation(settings.Lat, settings.Long).then(function(l) {
        loc = l;
        if (!useWeather) throw new Error('weather is off');
        if (provider === 'owm' || provider === 'owm4') {
            if (!settings.APIKEY_User) throw new Error('OpenWeatherMap selected but no API key set');
            return provider === 'owm4' ? fetchOpenWeatherMap4(l.lat, l.lon, settings.APIKEY_User)
                                       : fetchOpenWeatherMap(l.lat, l.lon, settings.APIKEY_User);
        }
        provider = 'ds';
        return fetchOpenMeteo(l.lat, l.lon);
    }).then(function(raw) {
        var out = display(raw, { fahrenheit: fahrenheit, windUnit: opts.windUnit, pressureUnit: opts.pressureUnit }, loc, provider);
        console.log('weather (' + provider + '): icon=' + out.icon + ' temp=' + out.temp + ' ' + out.tempFore +
                    ' rain=' + out.rainChance + '% sun=' + out.sunriseStr + '-' + out.sunsetStr + ' moon=' + out.moonPhase);
        return out;
    }).catch(function(err) {
        var out = emptyResult();
        out.error = (err && err.message) || String(err);
        if (loc) {   // still worth sending: sunrise, sunset and moon need no weather service
            var sc = getSuncalc(loc.lat, loc.lon);
            Object.keys(sc).forEach(function(k) { out[k] = sc[k]; });
            out.lat = loc.lat;
            out.lon = loc.lon;
        }
        console.log('weather: ' + out.error + (loc ? ' (suncalc sent)' : ''));
        return out;
    }).then(function(out) {
        inFlight = null;
        return out;
    });
    return inFlight;
}

// The parts of a result a face uses, under its message keys:
//   toMessage(result, { IconNow: 'icon', WeatherTemp: 'temp', TempFore: 'tempFore', MoonPhase: 'moonPhase' })
// messageKeys is require('message_keys'); keys the face doesn't have are skipped, with a log line.
function toMessage(result, mapping, messageKeys, msg) {
    msg = msg || {};
    Object.keys(mapping).forEach(function(key) {
        var field = mapping[key];
        var value = typeof field === 'function' ? field(result) : result[field];
        if (value === undefined) return;
        var id = messageKeys ? messageKeys[key] : key;
        if (id === undefined) { console.log('weather: no message key ' + key); return; }
        msg[id] = value;
    });
    return msg;
}

// After a failed fetch (often the first one after saving, while the phone is still asking the
// user to allow internet or location access): try again after 20s, 1 and 3 minutes, stopping at
// the first success. `attempt` is function() -> Promise of a result; `onResult` gets each success.
var RETRY_DELAYS_MS = [20000, 60000, 180000];
var retryTimer = null;
function retrySoon(attempt, onResult) {
    if (retryTimer) clearTimeout(retryTimer);
    var n = 0;
    var go = function() {
        retryTimer = null;
        attempt().then(function(result) {
            if (result && result.ok) { onResult(result); return; }
            n++;
            if (n < RETRY_DELAYS_MS.length) retryTimer = setTimeout(go, RETRY_DELAYS_MS[n]);
        });
    };
    retryTimer = setTimeout(go, RETRY_DELAYS_MS[0]);
}

module.exports = {
    get: getWeather,
    getSuncalc: getSuncalc,
    weatherOn: weatherOn,
    toMessage: toMessage,
    retrySoon: retrySoon,
    emptyResult: emptyResult,
    windDirIndex: windDirIndex,
    iconFromOpenMeteo: iconFromOpenMeteo,
    iconFromOWM: iconFromOWM,
    OWM_CODES: OWM_CODES,
    WMO_TO_OWM: WMO_TO_OWM
};
