# QuickShare Clip

A minimal TypeScript web app bundled with Rsbuild that:
- Scans barcodes/QR codes from your webcam using the `barcode-detector` npm package (with native API or ponyfill).
- Generates a QR code from entered text using the `qrcode` npm package (dynamically imported on demand).

## Prerequisites
- Node.js 18+

## Install
```bash
npm install
```

## Development
Run a local dev server with HMR at http://localhost:5173
```bash
npm run dev
```

Note: Webcam access requires HTTPS or `localhost`.

## Build
```bash
npm run build
```
The production bundle is generated in `dist/`.

## Preview production build
```bash
npm run preview
```

## Notes
- The app prefers the native `BarcodeDetector` if supported by your browser; otherwise it loads the npm `barcode-detector` ponyfill.
- QR generation uses the npm package `qrcode`, which is bundled via npm and lazy-loaded at runtime when you click Generate (no global window variables required).
- Styles are inlined directly in `index.html`; no CSS is imported from TypeScript.
- All third-party libraries are installed via npm and included in the build output. No CDN is used at runtime.
