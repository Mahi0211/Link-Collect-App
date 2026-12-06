# LinkCollect Quick Save Browser Extension (Manifest V3)

Save pages directly from Chrome or Microsoft Edge into your LinkCollect collections with canonical duplicate detection, collection selection, tagging, and notes.

## Install Unpacked Extension (Chrome / Edge)
1. Start the LinkCollect server (default `http://localhost:5070`).
2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this `browser-extension` directory.
5. Click the **LinkCollect** toolbar icon, confirm the server URL (`http://localhost:5070/api`), and sign in with your LinkCollect account.

## Custom Production Domain Note
If hosting behind a custom domain or requiring CORS preflight allowances for a packaged extension ID, add `chrome-extension://<your-extension-id>` to `Cors:AllowedOrigins` on `LinkCollect.Api`.
