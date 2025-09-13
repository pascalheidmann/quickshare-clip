(function(){
  'use strict';

  // Elements
  const openBtn = document.getElementById('openCameraBtn');
  const statusEl = document.getElementById('scanStatus');
  const videoEl = document.getElementById('video');
  const resultEl = document.getElementById('scanResult');
  const inputEl = document.getElementById('qrInput');
  const qrOutEl = document.getElementById('qrcode');

  // State
  let mediaStream = null;
  let scanning = false;
  let detector = null;
  let rafId = 0;

  // Helper: debounce
  function debounce(fn, delay){
    let t; return function(...args){ clearTimeout(t); t = setTimeout(()=>fn.apply(this,args), delay); };
  }

  // UI helpers
  function setStatus(msg){ statusEl.textContent = msg || ''; }

  // QR Generation (right column)
  let qr = null;
  function ensureQr(){
    if (!qr) {
      qr = new QRCode(qrOutEl, { width: 256, height: 256, correctLevel: QRCode.CorrectLevel.M });
    }
    return qr;
  }
  function updateQr(text){
    const q = ensureQr();
    if (!text) {
      // Clear the QR output area
      qrOutEl.innerHTML = '';
      qr = null; // reset instance so size recalculates next time
      return;
    }
    q.makeCode(text);
  }

  const onInputChanged = debounce(() => {
    updateQr(inputEl.value.trim());
  }, 150);

  // Initialize QR with empty state
  updateQr('');
  inputEl.addEventListener('input', onInputChanged);
  inputEl.addEventListener('change', onInputChanged);
  inputEl.addEventListener('paste', () => setTimeout(onInputChanged, 0));

  // QR Scanning (left column)
  async function initDetector(){
    if (!('BarcodeDetector' in window)) {
      throw new Error('BarcodeDetector API not supported in this browser. Try a recent Chromium-based browser.');
    }
    const supported = await window.BarcodeDetector.getSupportedFormats?.();
    if (Array.isArray(supported) && !supported.includes('qr_code')) {
      throw new Error('This browser does not support QR code detection via BarcodeDetector.');
    }
    detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    return detector;
  }

  async function openCamera(){
    if (scanning) return;
    setStatus('Requesting camera permission...');
    try {
      // Prefer rear camera when available
      mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (e) {
      console.error(e);
      setStatus('Camera access denied or unavailable.');
      return;
    }
    videoEl.srcObject = mediaStream;
    try { await videoEl.play(); } catch(_) {}

    try {
      await initDetector();
      setStatus('Camera on. Looking for QR codes...');
      scanning = true;
      scanLoop();
    } catch (e) {
      console.warn(e);
      setStatus(e.message || 'QR scanning not supported in this browser.');
    }
  }

  async function scanOnce(){
    if (!detector || !videoEl.srcObject) return [];
    try {
      // BarcodeDetector can take the <video> element directly
      const barcodes = await detector.detect(videoEl);
      return barcodes || [];
    } catch (e) {
      // Some implementations may throw if the frame is not ready
      return [];
    }
  }

  async function scanLoop(){
    if (!scanning) return;
    const barcodes = await scanOnce();
    if (barcodes.length) {
      const code = barcodes[0];
      const text = code.rawValue || '';
      if (text) {
        resultEl.value = text;
        setStatus('QR detected.');
      }
    }
    rafId = requestAnimationFrame(scanLoop);
  }

  function stopCamera(){
    scanning = false;
    cancelAnimationFrame(rafId);
    if (mediaStream) {
      for (const track of mediaStream.getTracks()) track.stop();
      mediaStream = null;
    }
    videoEl.srcObject = null;
  }

  // Wire up open camera button
  openBtn.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('Camera API not available in this browser.');
      return;
    }
    if (!scanning) {
      await openCamera();
      if (scanning) {
        openBtn.textContent = 'Stop Camera';
      }
    } else {
      stopCamera();
      setStatus('Camera stopped.');
      openBtn.textContent = 'Open Camera';
    }
  });

  // Cleanup when page unloads
  window.addEventListener('pagehide', stopCamera);
  window.addEventListener('beforeunload', stopCamera);
})();