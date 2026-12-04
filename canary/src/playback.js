'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const DASH_MARKER = /^\s*D\s+dash\b/m;
const DASH_MANIFEST = /\.mpd(?:$|[?#])/i;
const VIDLINK_DASH_MANIFEST = /\/proxy\/vidlink\/manifest(?:$|[?#])/i;

let dashSupport = null;

function inputArgs(url) {
    return VIDLINK_DASH_MANIFEST.test(String(url)) ? ['-f', 'dash'] : [];
}

function headerArgs(headers) {
    if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return [];

    const lines = [];
    for (const [name, value] of Object.entries(headers).slice(0, 20)) {
        const key = String(name || '').trim();
        if (!/^[A-Za-z0-9-]{1,64}$/.test(key)) continue;
        const text = String(value ?? '')
            .replace(/[\r\n]+/g, ' ')
            .trim()
            .slice(0, 2048);
        if (!text) continue;
        lines.push(`${key}: ${text}`);
    }

    return lines.length > 0 ? ['-headers', `${lines.join('\r\n')}\r\n`] : [];
}

async function detectDashSupport(config) {
    if (dashSupport !== null) return dashSupport;
    try {
        const { stdout } = await execFileAsync(config.ffmpegPath, ['-hide_banner', '-demuxers'], {
            timeout: 10000,
            maxBuffer: 1024 * 1024
        });
        dashSupport = DASH_MARKER.test(stdout);
    } catch (_) {
        dashSupport = false;
    }
    return dashSupport;
}

function commandError(error) {
    const stderr = String(error.stderr || '').trim();
    const stdout = String(error.stdout || '').trim();
    return (stderr || stdout || error.message || 'command failed').replace(/\s+/g, ' ').slice(0, 500);
}

async function probe(url, config, options = {}) {
    const args = [
        '-v',
        'error',
        '-rw_timeout',
        '15000000',
        ...inputArgs(url),
        ...headerArgs(options.headers),
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        url
    ];
    const { stdout } = await execFileAsync(config.ffprobePath, args, {
        timeout: config.ffprobeTimeoutMs,
        maxBuffer: 2 * 1024 * 1024
    });
    const data = JSON.parse(stdout);
    const streams = Array.isArray(data.streams) ? data.streams : [];
    return {
        duration: Number(data.format?.duration) || null,
        hasVideo: streams.some((stream) => stream.codec_type === 'video'),
        hasAudio: streams.some((stream) => stream.codec_type === 'audio'),
        format: data.format?.format_name || null
    };
}

async function decode(url, seekSeconds, config, options = {}) {
    const args = ['-v', 'error', '-xerror', '-nostdin', '-rw_timeout', '15000000'];
    if (seekSeconds > 0) args.push('-ss', String(seekSeconds));
    args.push(...inputArgs(url), ...headerArgs(options.headers), '-i', url, '-t', '6', '-f', 'null', '-');
    await execFileAsync(config.ffmpegPath, args, {
        timeout: config.ffmpegTimeoutMs,
        maxBuffer: 2 * 1024 * 1024
    });
}

async function playbackCheck(url, config, options = {}) {
    const needsDash = DASH_MANIFEST.test(url) || VIDLINK_DASH_MANIFEST.test(url);
    if (needsDash && !(await detectDashSupport(config))) {
        return {
            status: 'skipped',
            reason: 'dash_demuxer_missing'
        };
    }

    let metadata;
    try {
        metadata = await probe(url, config, options);
    } catch (error) {
        return {
            status: 'fail',
            errorClass: 'probe',
            message: commandError(error)
        };
    }

    if (!metadata.hasVideo) {
        return {
            status: 'fail',
            errorClass: 'no_video',
            message: 'ffprobe found no video stream'
        };
    }

    try {
        await decode(url, 0, config, options);
    } catch (error) {
        return {
            status: 'fail',
            errorClass: 'decode_start',
            message: commandError(error)
        };
    }

    if (metadata.duration && metadata.duration > 20) {
        try {
            await decode(url, 5, config, options);
        } catch (error) {
            return {
                status: 'fail',
                errorClass: 'decode_seek',
                message: commandError(error)
            };
        }
    }

    return {
        status: 'pass',
        duration: metadata.duration,
        hasAudio: metadata.hasAudio,
        hasVideo: metadata.hasVideo,
        format: metadata.format
    };
}

module.exports = {
    commandError,
    decode,
    detectDashSupport,
    headerArgs,
    inputArgs,
    playbackCheck,
    probe
};
