/**
 * Pure stream filtering helpers.
 *
 * Kept separate from provider dispatch so quality/codec behavior can be tested
 * without network access or cache state.
 */

function parseQuality(qualityString) {
    if (!qualityString || typeof qualityString !== 'string') return 0;

    const quality = qualityString.toLowerCase();
    if (quality.includes('4k') || quality.includes('2160')) return 2160;
    if (quality.includes('1440')) return 1440;
    if (quality.includes('1080')) return 1080;
    if (quality.includes('720')) return 720;
    if (quality.includes('576')) return 576;
    if (quality.includes('480')) return 480;
    if (quality.includes('360')) return 360;
    if (quality.includes('240')) return 240;

    const kbpsMatch = quality.match(/(\d+)k/);
    if (kbpsMatch && kbpsMatch[1]) {
        return parseInt(kbpsMatch[1], 10) / 1000;
    }

    if (quality.includes('hd')) return 720;
    if (quality.includes('sd')) return 480;
    if (quality.includes('cam') || quality.includes('camrip')) return 100;
    if (quality.includes('ts') || quality.includes('telesync')) return 200;
    if (quality.includes('scr') || quality.includes('screener')) return 300;
    if (quality.includes('dvdscr')) return 350;
    if (quality.includes('r5') || quality.includes('r6')) return 400;
    if (quality.includes('org')) return 4320;

    return 0;
}

function parseSize(sizeString) {
    if (!sizeString || typeof sizeString !== 'string') return 0;

    const match = sizeString.match(/([\d.]+)\s*(GB|MB|KB)/i);
    if (!match) return 0;

    const value = parseFloat(match[1]);
    const unit = match[2].toUpperCase();
    if (unit === 'GB') return value * 1024;
    if (unit === 'MB') return value;
    return value / 1024;
}

function filterStreamsByQuality(streams, minQualitySetting, providerName) {
    if (!minQualitySetting || minQualitySetting.toLowerCase() === 'all') {
        return streams;
    }

    const minQualityNumeric = parseQuality(minQualitySetting);
    if (minQualityNumeric === 0) {
        console.warn(`[${providerName}] Minimum quality setting '${minQualitySetting}' was not recognized.`);
        return streams;
    }

    return streams.filter((stream) => parseQuality(stream.quality) >= minQualityNumeric);
}

function filterStreamsByCodecs(streams, excludeCodecSettings, providerName) {
    if (!excludeCodecSettings || Object.keys(excludeCodecSettings).length === 0) {
        return streams;
    }

    const excludeDV = excludeCodecSettings.excludeDV === true;
    const excludeHDR = excludeCodecSettings.excludeHDR === true;
    if (!excludeDV && !excludeHDR) return streams;

    return streams.filter((stream) => {
        if (!stream.codecs || !Array.isArray(stream.codecs)) return true;
        if (excludeDV && stream.codecs.includes('DV')) return false;
        if (
            excludeHDR &&
            (stream.codecs.includes('HDR') || stream.codecs.includes('HDR10') || stream.codecs.includes('HDR10+'))
        ) {
            return false;
        }
        return true;
    });
}

function applyAllStreamFilters(streams, providerName, minQualitySetting, excludeCodecSettings) {
    const filteredByQuality = filterStreamsByQuality(streams, minQualitySetting, providerName);
    return filterStreamsByCodecs(filteredByQuality, excludeCodecSettings, providerName);
}

module.exports = {
    applyAllStreamFilters,
    filterStreamsByCodecs,
    filterStreamsByQuality,
    parseQuality,
    parseSize
};
