import './sw-register';
// QR generation uses the 'qrcode' npm package (dynamically imported when needed)
const qs = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

// UI Elements
const btnModeScan = qs<HTMLButtonElement>('#mode-scan');
const btnModeGenerate = qs<HTMLButtonElement>('#mode-generate');
const scannerSection = qs<HTMLElement>('#scanner-section');
const generatorSection = qs<HTMLElement>('#generator-section');

const video = qs<HTMLVideoElement>('#video');
const overlay = qs<HTMLCanvasElement>('#overlay');
const toggleCameraBtn = qs<HTMLButtonElement>('#toggle-camera');
let isCameraActive = false;
const deviceSelect = qs<HTMLSelectElement>('#camera-select');
const statusEl = qs<HTMLDivElement>('#scan-status');
const historyEl = qs<HTMLUListElement>('#history');
const qrDetailsDialog = qs<HTMLDialogElement>('#qr-details-dialog');
const qrDetailsText = qs<HTMLParagraphElement>('#qr-details-text');
const qrDetailsCopyBtn = qs<HTMLButtonElement>('#qr-details-copy');
const qrDetailsCanvas = qs<HTMLCanvasElement>('#qr-details-canvas');

const qrText = qs<HTMLTextAreaElement>('#qr-text');
const makeQrBtn = qs<HTMLButtonElement>('#make-qr');
const clearQrBtn = qs<HTMLButtonElement>('#clear-qr');
const qrcodeContainer = qs<HTMLDivElement>('#qrcode');
const charCounter = qs<HTMLSpanElement>('#char-counter');
const generatorHistoryEl = qs<HTMLUListElement>('#generator-history');
const generatorQrDetailsDialog = qs<HTMLDialogElement>('#generator-qr-details-dialog');
const generatorQrDetailsText = qs<HTMLParagraphElement>('#generator-qr-details-text');
const generatorQrDetailsCopyBtn = qs<HTMLButtonElement>('#generator-qr-details-copy');
const generatorQrDetailsCanvas = qs<HTMLCanvasElement>('#generator-qr-details-canvas');
const qrcodeImageDialog = qs<HTMLDialogElement>('#qrcode-image-dialog');
const qrcodeImage = qs<HTMLImageElement>('#qrcode-image');

const settingsBtn = qs<HTMLButtonElement>('#settings-btn');

// State
let stream: MediaStream | null = null;
let rafId: number | null = null;
let detector: any = null; // Will hold BarcodeDetector-compatible class instance
let currentDeviceId: string | undefined;
let qrCodeDataUrl: string = '';

// Persist a unique list of detected QR code values (not per-frame)
let qrHistory: string[] = JSON.parse(localStorage.getItem('qrHistory') || '[]');
let generatorQrHistory: string[] = JSON.parse(localStorage.getItem('generatorQrHistory') || '[]');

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

function setMode(mode: 'scan' | 'generate', updateUrl = true) {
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
    if (updateUrl) {
        history.pushState({mode}, '', `#/${mode}`);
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
    if (isCameraActive) return;

    try {
        toggleCameraBtn.disabled = true;
        statusEl.textContent = 'Starting camera...';

        const constraints: MediaStreamConstraints = {
            video: currentDeviceId ? {deviceId: {exact: currentDeviceId}} : {facingMode: 'environment'},
            audio: false,
        };

        stream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = stream;
        await video.play().catch(() => {
        });

        await listVideoInputs();

        isCameraActive = true;
        toggleCameraBtn.textContent = 'Stop Camera';
        toggleCameraBtn.disabled = false;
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
        isCameraActive = false;
        toggleCameraBtn.textContent = 'Start Camera';
        toggleCameraBtn.disabled = false;
        statusEl.textContent = err?.name === 'NotAllowedError'
            ? 'Permission denied. Please allow camera access.'
            : 'Failed to start camera. See console for details.';
    }
}

async function stopCamera() {
    if (!isCameraActive) return;

    if (rafId != null) cancelAnimationFrame(rafId);
    rafId = null;
    const ctx = overlay.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (stream) {
        for (const track of stream.getTracks()) track.stop();
    }
    stream = null;
    video.srcObject = null;

    isCameraActive = false;
    toggleCameraBtn.textContent = 'Start Camera';
    toggleCameraBtn.disabled = false;
    statusEl.textContent = 'Camera stopped.';
}

async function toggleCamera() {
    if (isCameraActive) {
        await stopCamera();
    } else {
        await startCamera();
    }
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

            // Accumulate unique QR code values
            let added = 0;
            for (const r of results) {
                const fmt = (r.format || '').toLowerCase();
                const val: string = r.rawValue || r.raw || r.value || '';
                if (fmt === 'qr_code' && val) {
                    if (!qrHistory.includes(val)) {
                        qrHistory.unshift(val);
                        added++;
                    }
                }
            }
            if (added > 0) {
                localStorage.setItem('qrHistory', JSON.stringify(qrHistory));
                renderHistory();
            }
            statusEl.textContent = results.length ? `Detected ${results.length} code(s)` : 'Scanning...';
        } catch (e) {
            // Swallow intermittent detect errors
        }

        rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
}

function renderHistory() {
    historyEl.innerHTML = '';
    for (const val of qrHistory) {
        const li = document.createElement('li');
        li.className = 'history-item';

        const text = document.createElement('span');
        text.className = 'result-text';
        text.textContent = val;
        text.addEventListener('click', async () => {
            qrDetailsText.textContent = val;
            qrDetailsCopyBtn.onclick = () => copyToClipboard(val, 'Copied from dialog!');
            await generateQrCode(qrDetailsCanvas, val);
            qrDetailsDialog.showModal();
        });

        const actions = document.createElement('div');
        actions.className = 'history-item-actions';

        const copyBtn = document.createElement('button');
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            copyToClipboard(val);
        });

        const deleteBtn = document.createElement('button');
        deleteBtn.innerHTML = '&#128465;'; // Trash icon
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            qrHistory = qrHistory.filter(item => item !== val);
            localStorage.setItem('qrHistory', JSON.stringify(qrHistory));
            renderHistory();
        });

        actions.appendChild(copyBtn);
        actions.appendChild(deleteBtn);
        li.appendChild(text);
        li.appendChild(actions);
        historyEl.appendChild(li);
    }
}

async function copyToClipboard(text: string, message = 'Copied to clipboard!') {
    try {
        await navigator.clipboard.writeText(text);
        statusEl.textContent = message;
    } catch {
    }
}

toggleCameraBtn.addEventListener('click', toggleCamera);

const settingsDialog = qs<HTMLDialogElement>('#settings-dialog');

settingsBtn.addEventListener('click', () => {
    settingsDialog.showModal();
});

settingsDialog.addEventListener('click', (e) => {
    if (e.target === settingsDialog) {
        settingsDialog.close();
    }
});

qrDetailsDialog.addEventListener('click', (e) => {
    if (e.target === qrDetailsDialog) {
        qrDetailsDialog.close();
    }
});

generatorQrDetailsDialog.addEventListener('click', (e) => {
    if (e.target === generatorQrDetailsDialog) {
        generatorQrDetailsDialog.close();
    }
});

qrcodeImageDialog.addEventListener('click', (e) => {
    if (e.target === qrcodeImageDialog) {
        qrcodeImageDialog.close();
    }
});

async function generateQrCode(canvas: HTMLCanvasElement, text: string) {
    try {
        const QRCode = (await import('qrcode')).default;
        await QRCode.toCanvas(canvas, text, {
            width: 220,
            errorCorrectionLevel: 'H',
            color: {dark: '#000000', light: '#ffffff'},
            margin: 2,
        });
        return canvas.toDataURL();
    } catch (e) {
        console.error('Failed to generate QR code', e);
        return '';
    }
}

// QR generation using 'qrcode' package (lazy loaded)
makeQrBtn.addEventListener('click', async () => {
    const text = (qrText.value || '').trim();
    if (!text) {
        qrcodeContainer.innerHTML = '<em>Enter some text to generate a QR code.</em>';
        return;
    }

    if (!generatorQrHistory.includes(text)) {
        generatorQrHistory.unshift(text);
        localStorage.setItem('generatorQrHistory', JSON.stringify(generatorQrHistory));
        renderGeneratorHistory();
    }

    qrcodeContainer.innerHTML = '';
    const canvas = document.createElement('canvas');
    qrcodeContainer.appendChild(canvas);
    qrCodeDataUrl = await generateQrCode(canvas, text);
    if (qrCodeDataUrl) {
        qrcodeContainer.onclick = () => {
            qrcodeImage.src = qrCodeDataUrl;
            qrcodeImageDialog.showModal();
        };
    } else {
        qrcodeContainer.innerHTML = '<em>Failed to generate QR code. See console.</em>';
    }
});

clearQrBtn.addEventListener('click', () => {
    qrcodeContainer.innerHTML = '';
    qrText.value = '';
    updateCharCounter();
});

function renderGeneratorHistory() {
    generatorHistoryEl.innerHTML = '';
    for (const val of generatorQrHistory) {
        const li = document.createElement('li');
        li.className = 'history-item';

        const text = document.createElement('span');
        text.className = 'result-text';
        text.textContent = val;
        text.addEventListener('click', async () => {
            generatorQrDetailsText.textContent = val;
            generatorQrDetailsCopyBtn.onclick = () => copyToClipboard(val, 'Copied from dialog!');
            await generateQrCode(generatorQrDetailsCanvas, val);
            generatorQrDetailsDialog.showModal();
        });

        const actions = document.createElement('div');
        actions.className = 'history-item-actions';

        const copyBtn = document.createElement('button');
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            copyToClipboard(val);
        });

        const deleteBtn = document.createElement('button');
        deleteBtn.innerHTML = '&#128465;'; // Trash icon
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            generatorQrHistory = generatorQrHistory.filter(item => item !== val);
            localStorage.setItem('generatorQrHistory', JSON.stringify(generatorQrHistory));
            renderGeneratorHistory();
        });

        actions.appendChild(copyBtn);
        actions.appendChild(deleteBtn);
        li.appendChild(text);
        li.appendChild(actions);
        generatorHistoryEl.appendChild(li);
    }
}

function updateCharCounter() {
    const maxLength = qrText.maxLength;
    const currentLength = qrText.value.length;
    charCounter.textContent = `${currentLength} / ${maxLength}`;
}

qrText.addEventListener('input', updateCharCounter);

renderHistory();
renderGeneratorHistory();
updateCharCounter();

// Initialize
const initialMode = window.location.hash === '#/generate' ? 'generate' : 'scan';
setMode(initialMode, false);
applyLayout();
layoutMql.addEventListener('change', applyLayout);
startCamera();

window.addEventListener('popstate', (event) => {
    const newMode = event.state?.mode ?? (window.location.hash === '#/generate' ? 'generate' : 'scan');
    setMode(newMode, false);
});

// Helpful: close camera if page becomes hidden
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        stopCamera();
    }
});