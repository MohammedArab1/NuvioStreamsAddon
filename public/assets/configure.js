(function () {
    const keyInput = document.getElementById('accessKey');
    const form = document.getElementById('keyForm');
    const generateBtn = document.getElementById('generateBtn');
    const testBtn = document.getElementById('testBtn');
    const copyBtn = document.getElementById('copyBtn');
    const status = document.getElementById('status');
    const result = document.getElementById('result');
    const manifestUrlInput = document.getElementById('manifestUrl');
    const installLink = document.getElementById('installLink');

    function setStatus(message, kind) {
        status.textContent = message;
        status.className = 'status' + (kind ? ' ' + kind : '');
    }

    function buildManifestUrl() {
        const key = keyInput.value.trim();
        if (!key) return '';
        const encoded = encodeURIComponent(JSON.stringify({ key }));
        return window.location.origin + '/' + encoded + '/manifest.json';
    }

    function toStremioUrl(url) {
        return url.replace(/^https?:\/\//i, 'stremio://');
    }

    function update() {
        const manifestUrl = buildManifestUrl();
        const hasKey = Boolean(manifestUrl);
        generateBtn.disabled = !hasKey;
        testBtn.disabled = !hasKey;
        copyBtn.disabled = !hasKey;

        if (!hasKey) {
            result.hidden = true;
            setStatus('', '');
            return;
        }

        manifestUrlInput.value = manifestUrl;
        installLink.href = toStremioUrl(manifestUrl);
        result.hidden = false;
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        update();
        if (manifestUrlInput.value) setStatus('Install link ready.', 'ok');
    });

    testBtn.addEventListener('click', async function () {
        update();
        if (!manifestUrlInput.value) return;

        setStatus('Testing key…', '');
        testBtn.disabled = true;

        try {
            const response = await fetch(manifestUrlInput.value, {
                headers: { Accept: 'application/json' },
                cache: 'no-store'
            });

            if (response.ok) {
                setStatus('Key accepted. You can install the addon.', 'ok');
            } else if (response.status === 401) {
                setStatus('Key rejected. Check the value in ADDON_ACCESS_KEY.', 'err');
            } else {
                setStatus('Manifest returned HTTP ' + response.status + '.', 'err');
            }
        } catch (_) {
            setStatus('Could not reach the addon manifest.', 'err');
        } finally {
            testBtn.disabled = false;
        }
    });

    copyBtn.addEventListener('click', async function () {
        if (!manifestUrlInput.value) return;
        try {
            await navigator.clipboard.writeText(manifestUrlInput.value);
            setStatus('Manifest URL copied.', 'ok');
        } catch (_) {
            setStatus('Copy failed; select the URL manually.', 'err');
        }
    });

    keyInput.addEventListener('input', update);
})();
