/**
 * Outbound URL safety checks.
 *
 * The addon resolves provider-controlled URLs and proxies HLS playlists and
 * segments. Public internet hosts are allowed; loopback, private, link-local,
 * metadata, and other reserved addresses are not.
 */

const dns = require('node:dns');
const net = require('node:net');

function ipv4ToInt(address) {
    const parts = address.split('.').map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
        return null;
    }
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function inIpv4Range(value, base, mask) {
    return (value & mask) === (base & mask);
}

function isPrivateIpv4(address) {
    const value = ipv4ToInt(address);
    if (value === null) return true;

    return (
        inIpv4Range(value, 0x00000000, 0xff000000) || // 0.0.0.0/8
        inIpv4Range(value, 0x0a000000, 0xff000000) || // 10/8
        inIpv4Range(value, 0x64400000, 0xffc00000) || // 100.64/10
        inIpv4Range(value, 0x7f000000, 0xff000000) || // 127/8
        inIpv4Range(value, 0xa9fe0000, 0xffff0000) || // 169.254/16
        inIpv4Range(value, 0xac100000, 0xfff00000) || // 172.16/12
        inIpv4Range(value, 0xc0a80000, 0xffff0000) || // 192.168/16
        inIpv4Range(value, 0xc0000000, 0xffffff00) || // 192.0.0/24
        inIpv4Range(value, 0xc0000200, 0xffffff00) || // 192.0.2/24
        inIpv4Range(value, 0xc6120000, 0xfffe0000) || // 198.18/15
        inIpv4Range(value, 0xc6336400, 0xffffff00) || // 198.51.100/24
        inIpv4Range(value, 0xcb007100, 0xffffff00) || // 203.0.113/24
        inIpv4Range(value, 0xe0000000, 0xf0000000) || // 224/4
        inIpv4Range(value, 0xf0000000, 0xf0000000) || // 240/4
        value === 0xffffffff
    );
}

function isPrivateIpv6(address) {
    const value = String(address || '')
        .toLowerCase()
        .split('%')[0];

    if (value === '::' || value === '::1') return true;
    if (/^f[cd]/.test(value)) return true; // fc00::/7 unique local
    if (/^fe[89ab]/.test(value)) return true; // fe80::/10 link local
    if (/^ff/.test(value)) return true; // multicast
    if (value.startsWith('2001:db8:')) return true; // documentation
    if (value.startsWith('100:')) return true; // discard-only
    if (value.startsWith('2001:10:') || value.startsWith('2001:20:')) return true; // ORCHID
    if (value.startsWith('64:ff9b:')) return true; // NAT64

    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIpv4(mapped[1]);

    return false;
}

function isPrivateIp(address) {
    const value = String(address || '').replace(/^\[|\]$/g, '');
    const version = net.isIP(value);
    if (version === 4) return isPrivateIpv4(value);
    if (version === 6) return isPrivateIpv6(value);
    return true;
}

function isBlockedHostname(hostname) {
    const value = String(hostname || '')
        .replace(/^\[|\]$/g, '')
        .toLowerCase();

    if (!value) return true;
    if (value === 'localhost' || value.endsWith('.localhost')) return true;
    if (value.endsWith('.local') || value.endsWith('.internal')) return true;
    if (value === 'metadata.google.internal' || value === 'instance-data') return true;

    return net.isIP(value) ? isPrivateIp(value) : false;
}

function assertHttpUrl(raw) {
    let parsed;
    try {
        parsed = new URL(String(raw || ''));
    } catch (error) {
        throw new Error('Invalid upstream URL', { cause: error });
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Unsupported upstream protocol');
    }
    if (parsed.username || parsed.password) {
        throw new Error('Upstream URL must not contain credentials');
    }
    if (isBlockedHostname(parsed.hostname)) {
        throw new Error('Upstream URL resolves to a blocked host');
    }

    return parsed;
}

function safeLookup(hostname, options, callback) {
    const lookupOptions =
        typeof options === 'object' && options !== null ? { ...options, all: true } : { family: options, all: true };

    dns.lookup(hostname, lookupOptions, (error, addresses) => {
        if (error) return callback(error);

        const list = Array.isArray(addresses) ? addresses : [];
        if (list.length === 0) return callback(new Error('Upstream host did not resolve'));

        const blocked = list.find((entry) => isPrivateIp(entry.address));
        if (blocked) return callback(new Error('Upstream host resolves to a blocked address'));

        if (options && typeof options === 'object' && options.all) {
            return callback(null, list);
        }
        return callback(null, list[0].address, list[0].family);
    });
}

function redirectGuard(options) {
    assertHttpUrl(options.href || `${options.protocol}//${options.hostname}${options.path || ''}`);
}

module.exports = {
    assertHttpUrl,
    isBlockedHostname,
    isPrivateIp,
    redirectGuard,
    safeLookup
};
