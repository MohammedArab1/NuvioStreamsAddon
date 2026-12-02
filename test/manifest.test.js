const assert = require('node:assert/strict');
const test = require('node:test');

const manifest = require('../manifest.json');
const pkg = require('../package.json');

test('manifest version matches the package version', () => {
    assert.equal(manifest.version, pkg.version);
});

test('manifest advertises the stream resource and supported types', () => {
    assert.ok(manifest.resources.includes('stream'));
    assert.deepEqual(manifest.types, ['movie', 'series']);
    assert.ok(manifest.idPrefixes.includes('tt'));
});

test('manifest stays under the 8 KB addon-collection limit', () => {
    assert.ok(Buffer.byteLength(JSON.stringify(manifest), 'utf8') < 8192);
});

test('manifest has owned branding and no stale directory signature', () => {
    assert.equal(manifest.name, 'Nuvio Streams');
    assert.ok(!manifest.name.includes('Elfhosted'));
    assert.match(manifest.logo, /\/public\/assets\/logo\.svg$/);
    assert.equal(manifest.stremioAddonsConfig, undefined);
});
