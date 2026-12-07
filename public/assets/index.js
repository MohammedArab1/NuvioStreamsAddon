const PROVIDERS = [
    { id: 'cimacloud', name: 'CimaCloud (Arabic)', note: 'Arabic-focused catalogue; coverage varies' },
    { id: 'akwam', name: 'Akwam (Arabic)', note: 'Arabic movies/series with season-aware matching' },
    { id: 'arabseed', name: 'ArabSeed (Arabic)', note: 'Arabic movies/series via MySeed direct mirrors' },
    { id: 'vidlink', name: 'VidLink', note: 'DASH 480p via signed proxy' },
    { id: 'castle', name: 'Castle', note: 'Encrypted API; 720p HLS via signed proxy' },
    { id: 'vegamovies', name: 'VegaMovies', note: 'Hindi/English; direct Google MKV links' },
    { id: 'streamflix', name: 'StreamFlix (Movies)', note: 'Direct MKV mirrors; TV episode API blocked' },
    { id: 'showbox', name: 'ShowBox', note: 'FebBox cookie improves quality and quota' },
    { id: 'moviebox', name: 'MovieBox', note: 'H5 playback with CDN referer' },
    { id: 'nocturne', name: 'Nocturne', note: 'Direct signed HLS; 4K/1080p/720p/480p' },
    { id: '4khdhub', name: '4KHDHub', note: 'Multiple servers and quality options' },
    { id: 'hdhub4u', name: 'HDHub4u', note: 'Search-based movie and TV links' },
    { id: 'moviesdrive', name: 'MoviesDrive', note: 'PixelDrain mirrors via HubCloud' },
    { id: 'vidsrc', name: 'VidSrc', note: 'IMDb-based streams with signed proxy' },
    { id: 'vidzee', name: 'VidZee', note: 'Signed HLS proxy playback' },
    { id: 'vixsrc', name: 'Vixsrc', note: 'Tokenized master playlist' }
];

const providerList = document.getElementById('providerList');
const form = document.getElementById('configForm');
const regionInput = document.getElementById('region');
const cookieInput = document.getElementById('cookie');
const qualitySelect = document.getElementById('quality');
const excludeDV = document.getElementById('excludeDV');
const excludeHDR = document.getElementById('excludeHDR');
const validateCookieBtn = document.getElementById('validateCookie');
const testManifestBtn = document.getElementById('testManifest');
const result = document.getElementById('result');
const manifestUrlInput = document.getElementById('manifestUrl');
const installLink = document.getElementById('installLink');
const copyManifestBtn = document.getElementById('copyManifest');
const configStatus = document.getElementById('status');
const defaultInstall = document.getElementById('defaultInstall');
const defaultCopy = document.getElementById('defaultCopy');
const defaultStatus = document.getElementById('defaultStatus');

const defaultManifestUrl = window.location.origin + '/manifest.json';

function setStatus(element, message, kind = '') {
    element.textContent = message;
    element.className = 'status' + (kind ? ' ' + kind : '');
}

function toStremioUrl(url) {
    return url.replace(/^https?:\/\//i, 'stremio://');
}

function selectedProviderIds() {
    return Array.from(providerList.querySelectorAll('input[name="provider"]:checked')).map((input) => input.value);
}

function buildManifestUrl() {
    const selected = selectedProviderIds();
    if (selected.length === 0) {
        return { error: 'Select at least one provider.' };
    }

    const region = regionInput.value.trim().toUpperCase();
    if (region && !/^[A-Z]{2}$/.test(region)) {
        return { error: 'Region must be a two-letter country code.' };
    }

    const params = new URLSearchParams();
    if (selected.length !== PROVIDERS.length) {
        params.set('providers', selected.join(','));
    }
    if (region) params.set('region', region);

    const cookie = cookieInput.value.trim();
    if (cookie) params.set('cookie', cookie);

    const quality = qualitySelect.value;
    if (quality !== 'all') {
        const qualities = Object.fromEntries(selected.map((id) => [id, quality]));
        params.set('min_qualities', JSON.stringify(qualities));
    }

    const exclude = {};
    if (excludeDV.checked || excludeHDR.checked) {
        for (const id of selected) {
            exclude[id] = { excludeDV: excludeDV.checked, excludeHDR: excludeHDR.checked };
        }
        params.set('exclude_codecs', JSON.stringify(exclude));
    }

    const query = params.toString();
    return { url: defaultManifestUrl + (query ? '?' + query : '') };
}

async function copyText(text, element) {
    try {
        await navigator.clipboard.writeText(text);
        setStatus(element, 'Manifest URL copied.', 'ok');
    } catch (_) {
        setStatus(element, 'Copy failed; select the URL manually.', 'err');
    }
}

function renderProviders() {
    for (const provider of PROVIDERS) {
        const label = document.createElement('label');
        label.className = 'provider';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.name = 'provider';
        input.value = provider.id;
        input.checked = true;

        const text = document.createElement('span');
        const name = document.createElement('strong');
        name.textContent = provider.name;
        const note = document.createElement('small');
        note.textContent = provider.note;
        text.append(name, note);

        label.append(input, text);
        providerList.append(label);
    }
}

async function validateCookie() {
    const cookie = cookieInput.value.trim();
    if (!cookie) {
        setStatus(configStatus, 'Enter a FebBox cookie first.', 'err');
        return;
    }

    validateCookieBtn.disabled = true;
    setStatus(configStatus, 'Validating cookie…');

    try {
        const response = await fetch('/api/validate-cookie', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cookie })
        });

        if (response.status === 401) {
            setStatus(configStatus, 'This page is available only when addon auth is disabled.', 'err');
            return;
        }

        const body = await response.json();
        if (body.isValid) {
            setStatus(configStatus, 'Cookie accepted.', 'ok');
        } else {
            setStatus(configStatus, body.message || 'Cookie was rejected.', 'err');
        }
    } catch (_) {
        setStatus(configStatus, 'Could not reach the cookie validation endpoint.', 'err');
    } finally {
        validateCookieBtn.disabled = false;
    }
}

async function testManifest() {
    const built = buildManifestUrl();
    if (built.error) {
        setStatus(configStatus, built.error, 'err');
        return;
    }

    testManifestBtn.disabled = true;
    setStatus(configStatus, 'Testing manifest…');
    try {
        const response = await fetch(built.url, {
            headers: { Accept: 'application/json' },
            cache: 'no-store'
        });
        setStatus(
            configStatus,
            response.ok ? 'Manifest is reachable.' : `Manifest returned HTTP ${response.status}.`,
            response.ok ? 'ok' : 'err'
        );
    } catch (_) {
        setStatus(configStatus, 'Could not reach the manifest.', 'err');
    } finally {
        testManifestBtn.disabled = false;
    }
}

function showGenerated() {
    const built = buildManifestUrl();
    if (built.error) {
        result.hidden = true;
        setStatus(configStatus, built.error, 'err');
        return;
    }

    manifestUrlInput.value = built.url;
    installLink.href = toStremioUrl(built.url);
    result.hidden = false;
    setStatus(configStatus, 'Install link ready.', 'ok');
}

renderProviders();
defaultInstall.href = toStremioUrl(defaultManifestUrl);

form.addEventListener('submit', (event) => {
    event.preventDefault();
    showGenerated();
});

defaultCopy.addEventListener('click', () => copyText(defaultManifestUrl, defaultStatus));
copyManifestBtn.addEventListener('click', () => {
    if (manifestUrlInput.value) copyText(manifestUrlInput.value, configStatus);
});
validateCookieBtn.addEventListener('click', validateCookie);
testManifestBtn.addEventListener('click', testManifest);
