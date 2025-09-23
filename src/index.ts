// QR generation uses the 'qrcode' npm package (dynamically imported when needed)
const qs = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

// UI Elements
const btnModeScan = qs<HTMLButtonElement>('#mode-scan');
const btnModeGenerate = qs<HTMLButtonElement>('#mode-generate');
const scannerSection = qs<HTMLElement>('#scanner-section');
const generatorSection = qs<HTMLElement>('#generator-section');

const video = qs<HTMLVideoElement>('#video');
const overlay = qs<HTMLCanvasElement>('#overlay');
const startBtn = qs<HTMLButtonElement>('#start-scan');
const stopBtn = qs<HTMLButtonElement>('#stop-scan');
const deviceSelect = qs<HTMLSelectElement>('#camera-select');
const statusEl = qs<HTMLDivElement>('#scan-status');
const resultsEl = qs<HTMLUListElement>('#results');

const qrText = qs<HTMLTextAreaElement>('#qr-text');
const makeQrBtn = qs<HTMLButtonElement>('#make-qr');
const clearQrBtn = qs<HTMLButtonElement>('#clear-qr');
const qrcodeContainer = qs<HTMLDivElement>('#qrcode');

// State
let stream: MediaStream | null = null;
let rafId: number | null = null;
let detector: any = null; // Will hold BarcodeDetector-compatible class instance
let lastResultsText = '';
let currentDeviceId: string | undefined;

// Responsive layout: desktop shows both panes side by side
const layoutMql = window.matchMedia('(min-width: 900px)');
const isDesktop = () => layoutMql.matches;

function applyLayout() {
    if (isDesktop()) {
        // Always show both sections on desktop
        scannerSection.classList.remove('hidden');
        generatorSection.classList.remove('hidden');
    } else {
        // On small screens, show only the active mode
        const scanActive = btnModeScan.getAttribute('aria-pressed') === 'true';
        scannerSection.classList.toggle('hidden', !scanActive);
        generatorSection.classList.toggle('hidden', scanActive);
    }
}

function setMode(mode: 'scan' | 'generate') {
    const scanActive = mode === 'scan';
    btnModeScan.classList.toggle('active', scanActive);
    btnModeScan.setAttribute('aria-pressed', String(scanActive));
    btnModeGenerate.classList.toggle('active', !scanActive);
    btnModeGenerate.setAttribute('aria-pressed', String(!scanActive));

    if (isDesktop()) {
        // On desktop both panes are visible
        scannerSection.classList.remove('hidden');
        generatorSection.classList.remove('hidden');
        // Do not stop camera when switching away on desktop
    } else {
        // Mobile: toggle visibility and stop camera if switching away
        scannerSection.classList.toggle('hidden', !scanActive);
        generatorSection.classList.toggle('hidden', scanActive);
        if (!scanActive) stopCamera();
    }
}

btnModeScan.addEventListener('click', () => setMode('scan'));
btnModeGenerate.addEventListener('click', () => setMode('generate'));

async function listVideoInputs() {
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videos = devices.filter((d) => d.kind === 'videoinput');
        deviceSelect.innerHTML = '';
        for (const d of videos) {
            const opt = document.createElement('option');
            opt.value = d.deviceId;
            opt.textContent = d.label || `Camera ${deviceSelect.length + 1}`;
            deviceSelect.appendChild(opt);
        }
        if (videos.length > 0) {
            currentDeviceId = currentDeviceId || videos[0].deviceId;
            deviceSelect.value = currentDeviceId;
        }
    } catch (e) {
        console.warn('enumerateDevices failed', e);
    }
}

deviceSelect.addEventListener('change', async () => {
    currentDeviceId = deviceSelect.value;
    if (stream) {
        await stopCamera();
        await startCamera();
    }
});

async function ensureDetector(): Promise<any> {
    // Prefer native if available
    let Det: any = (window as any).BarcodeDetector;
    if (!Det) {
        try {
            const mod: any = await import('barcode-detector');
            // Try common export shapes
            Det = mod.BarcodeDetector || mod.default || mod;
        } catch (e) {
            console.error('Failed to load barcode-detector ponyfill', e);
        }
    }
    if (!Det) throw new Error('BarcodeDetector not available. Your browser may not support it.');
    if (!detector) {
        try {
            detector = new Det({
                formats: [
                    'aztec', 'code_128', 'code_39', 'code_93', 'codabar', 'databar', 'databar_expanded',
                    'data_matrix', 'ean_13', 'ean_8', 'itf', 'pdf417', 'qr_code', 'upc_a', 'upc_e'
                ],
            });
        } catch {
            // Some implementations don't accept options
            detector = new Det();
        }
    }
    return detector;
}

function fitOverlayToVideo() {
    if (!video.videoWidth || !video.videoHeight) return;
    overlay.width = video.clientWidth;
    overlay.height = video.clientHeight;
}

async function startCamera() {
    try {
        startBtn.disabled = true;
        statusEl.textContent = 'Starting camera...';

        const constraints: MediaStreamConstraints = {
            video: currentDeviceId ? {deviceId: {exact: currentDeviceId}} : {facingMode: 'environment'},
            audio: false,
        };

        stream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = stream;
        await video.play().catch(() => {
        });

        // After permissions, labels become available
        await listVideoInputs();

        stopBtn.disabled = false;
        statusEl.textContent = 'Camera started. Detecting...';

        window.addEventListener('resize', fitOverlayToVideo);
        video.addEventListener('loadedmetadata', () => {
            fitOverlayToVideo();
            loopDetect();
        }, {once: true});

        if (video.readyState >= 2) {
            fitOverlayToVideo();
            loopDetect();
        }
    } catch (err: any) {
        console.error(err);
        startBtn.disabled = false;
        stopBtn.disabled = true;
        statusEl.textContent = err?.name === 'NotAllowedError'
            ? 'Permission denied. Please allow camera access.'
            : 'Failed to start camera. See console for details.';
    }
}

async function stopCamera() {
    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    const ctx = overlay.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (stream) {
        for (const track of stream.getTracks()) track.stop();
    }
    stream = null;
    video.srcObject = null;
    startBtn.disabled = false;
    stopBtn.disabled = true;
    statusEl.textContent = 'Camera stopped.';
}

async function loopDetect() {
    try {
        await ensureDetector();
    } catch (e: any) {
        statusEl.textContent = e?.message || 'BarcodeDetector not available.';
        return;
    }
    const ctx = overlay.getContext('2d');

    const tick = async () => {
        if (!video.srcObject || video.readyState < 2) {
            rafId = requestAnimationFrame(tick);
            return;
        }
        // Ensure overlay matches current rendered size
        fitOverlayToVideo();

        try {
            const results = await detector.detect(video);

            // Draw overlay
            if (ctx) {
                ctx.clearRect(0, 0, overlay.width, overlay.height);
                ctx.lineWidth = 3;
                for (const r of results) {
                    const box = r.boundingBox as DOMRectReadOnly;
                    // Map video natural size to displayed size
                    const scaleX = overlay.width / video.videoWidth;
                    const scaleY = overlay.height / video.videoHeight;
                    ctx.strokeStyle = '#22d3ee';
                    ctx.strokeRect(box.x * scaleX, box.y * scaleY, box.width * scaleX, box.height * scaleY);
                }
            }

            const text = results.map((r: any) => `${r.format || 'code'}: ${r.rawValue || r.raw || r.value || ''}`).join('\n');
            if (text && text !== lastResultsText) {
                lastResultsText = text;
                renderResults(results);
            } else if (!text) {
                resultsEl.innerHTML = '';
            }
            statusEl.textContent = results.length ? `Detected ${results.length} code(s)` : 'Scanning...';
        } catch (e) {
            // Swallow intermittent detect errors
        }

        rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
}

function renderResults(results: any[]) {
    resultsEl.innerHTML = '';
    for (const r of results) {
        const li = document.createElement('li');
        const fmt = r.format || 'code';
        const val = r.rawValue || r.raw || r.value || '';
        li.innerHTML = `<strong>${fmt.toUpperCase()}</strong>: <code>${escapeHtml(val)}</code>`;
        li.addEventListener('click', () => copyToClipboard(val));
        resultsEl.appendChild(li);
    }
}

function escapeHtml(s: string) {
    return s.replace(/[&<>"]|'/g, (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        '\'': '&#39;'
    } as any)[c]);
}

async function copyToClipboard(text: string) {
    try {
        await navigator.clipboard.writeText(text);
        statusEl.textContent = 'Copied to clipboard!';
    } catch {
    }
}

startBtn.addEventListener('click', async () => {
    await listVideoInputs();
    await startCamera();
});
stopBtn.addEventListener('click', stopCamera);

// QR generation using 'qrcode' package (lazy loaded)
makeQrBtn.addEventListener('click', async () => {
    const text = (qrText.value || '').trim();
    if (!text) {
        qrcodeContainer.innerHTML = '<em>Enter some text to generate a QR code.</em>';
        return;
    }
    qrcodeContainer.innerHTML = '';
    const canvas = document.createElement('canvas');
    qrcodeContainer.appendChild(canvas);
    try {
        const QRCode = (await import('qrcode')).default;
        await QRCode.toCanvas(canvas, text, {
            width: 220,
            errorCorrectionLevel: 'H',
            color: { dark: '#000000', light: '#ffffff' },
            margin: 2,
        });
    } catch (e) {
        console.error('Failed to generate QR code', e);
        qrcodeContainer.innerHTML = '<em>Failed to generate QR code. See console.</em>';
    }
});

clearQrBtn.addEventListener('click', () => {
    qrcodeContainer.innerHTML = '';
    qrText.value = '';
});

// Initialize
setMode('scan');
applyLayout();
layoutMql.addEventListener('change', applyLayout);
listVideoInputs();

// Helpful: close camera if page becomes hidden
document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopCamera();
});
