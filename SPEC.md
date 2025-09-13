# QuickShare Clip — Project Specification

Last updated: 2025-09-13

## Overview
A minimal, vanilla-JS web app with a two-column layout:
- Left: Open the device camera and attempt to scan QR codes. Display decoded text below.
- Right: A textarea where the user enters or pastes text that is converted into a QR code.

Only authorized library: QR code generation via https://github.com/davidshimjs/qrcodejs.
No other third-party libraries are used.

## Goals and Requirements
- Vanilla JavaScript (no frameworks or bundlers).
- Two-column responsive layout (stacks on small screens).
- QR generation using qrcodejs installed via npm (no third-party code committed). A postinstall step copies the browser build into vendor/ for local use.
- QR scanning using built-in browser capabilities only:
  - Prefer the Shape Detection API (BarcodeDetector with format "qr_code").
  - Access camera via MediaDevices.getUserMedia.
  - If scanning is not supported (e.g., no BarcodeDetector), show a clear message to the user.
- Clear, accessible UI with semantic elements and labels.
- No backend; static assets only.

## User Experience
- Left column
  - Button to open the camera.
  - Live video preview.
  - Status line (e.g., permissions, searching for QR code, detection result).
  - When a QR is detected, its decoded text is shown below the video. Continues scanning so it updates if a different QR is shown.
- Right column
  - Textarea updates the QR code live (debounced to avoid excessive updates).
  - The generated QR code is shown as a square image/canvas.

## Browser Support Notes
- Camera and BarcodeDetector require secure contexts (HTTPS) and user permission.
- BarcodeDetector is available on many Chromium-based browsers (desktop/mobile). Safari/Firefox support is limited; in such cases, the app will inform the user that scanning is unavailable.
- QR generation works broadly as it uses a client-side JS library.

## Architecture
- index.html: static markup and layout containers.
- styles.css: simple responsive two-column layout and basic styles.
- vendor/qrcode.min.js: generated on install from the npm qrcodejs package (not committed).
- app.js: event wiring, QR generation logic, camera + BarcodeDetector scanning logic, and UI updates.

## Error Handling & Edge Cases
- Missing camera or permission denied → Show status and keep the UI usable.
- BarcodeDetector unavailable or qr_code format unsupported → Show a helpful message about using a Chromium-based browser.
- Empty textarea → Clear QR code or show a placeholder.

## Setup
- Requires Node.js >= 18 and npm >= 10 (latest npm recommended). The project includes engine-strict checks and packageManager set to npm@latest.
- Run `npm install` to fetch qrcodejs and copy the browser build into vendor/qrcode.min.js.
- Then open index.html in a browser (for camera features, use HTTPS or localhost).

## Future Enhancements (Backlog)
- Add a "Stop Camera" / toggle button and camera device selector if multiple cameras exist.
- Copy-to-clipboard for decoded text.
- Persist last generated text in localStorage.
- Add PWA manifest and HTTPS guidance for local testing (e.g., via localhost or dev server with TLS).
- Theming and better visual feedback during scanning.

## Acceptance Criteria
- Two-column layout present and responsive.
- Right-side textarea produces a QR code via qrcodejs.
- Left-side button opens camera and attempts to scan QR codes using BarcodeDetector; detection shows decoded text.
- When scanning is unsupported, an informative message is shown instead of failing silently.


## Reference Review and Parity Notes (2025-09-13)
- Reviewed https://github.com/georapbox/barcode-scanner as a reference implementation for in-browser QR scanning.
- We follow the same core approach: use the native Shape Detection API (BarcodeDetector with format "qr_code") and MediaDevices.getUserMedia for camera access. We do not add the referenced package as a dependency to keep within the "only authorized libraries" constraint.
- The requested "another option to also create a QR code based on input" is provided by the right column of the UI: a textarea that live-generates a QR code using qrcodejs (installed via npm and copied into vendor/ at install time). This complements the left column scanner.
- Decision: retain our native implementation rather than wrapping a third-party web component, to minimize dependencies while achieving comparable functionality.
- UX: clear headings ("Scan QR" and "Generate QR"), live status messages during scanning, and debounced QR generation for responsiveness.
