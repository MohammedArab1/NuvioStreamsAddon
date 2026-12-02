/**
 * Shared provider parsing helpers.
 *
 * Keep display/label normalization consistent across provider adapters without
 * touching each upstream parser.
 */

function normalizeQualityLabel(quality) {
    const value = String(quality || 'Auto').trim();
    const resolution = value.match(/^\d{3,4}x(\d{3,4})$/i);
    if (resolution) return `${resolution[1]}p`;
    return value;
}

function normalizeSizeLabel(size) {
    if (!size || typeof size !== 'string') return null;
    const value = size.trim();
    if (!value || value.toLowerCase() === 'unknown size') return null;
    return value;
}

module.exports = {
    normalizeQualityLabel,
    normalizeSizeLabel
};
