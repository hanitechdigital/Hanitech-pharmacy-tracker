# HaniTech Pharmacy Tracker — Login Redesign

## Included
- `index.html` — updated login screen markup
- `style.css` — login-only responsive styling overrides
- `app.js` — original application JavaScript, unchanged
- `assets/pharmacy-login-bg.png` — generated pharmacy background image

## Install
1. Back up your current project.
2. Replace `index.html`, `style.css`, and `app.js` with the files in this package.
3. Copy `assets/pharmacy-login-bg.png` into your existing `assets/` folder.
4. Keep your existing `assets/logo.png` and all other assets; they are still referenced by the app.
5. Commit and push the updated files to GitHub.

Firebase authentication and the rest of the app logic were not modified.


## Barcode scanner fix
- Scanner now renders a real `<video>` element for ZXing instead of passing the surrounding DIV.
- Requests the rear-facing camera on phones.
- Shows camera permission, secure-context, and camera error messages.
- Stops camera tracks when the scanner closes or a barcode is detected.
- Adds a visible scan frame and responsive camera preview.

Important: GitHub Pages must be opened over HTTPS. On Android, allow Camera permission for the browser. This ZIP contains the login-redesign package files; retain the rest of your existing project assets and configuration.


## Mobile login face visibility adjustment
- On mobile, the pharmacist image is displayed in a dedicated upper image area.
- The login card is moved below the portrait so it no longer covers the face.
- Desktop layout is unchanged.
- Login/authentication logic and the barcode scanner code are unchanged by this visual adjustment.


## Desktop/laptop face visibility adjustment
- The background image now scales to the full available height without cropping its top/bottom.
- The login card is aligned to the far right on desktop/laptop to avoid covering the pharmacist's face.
- Mobile layout and application logic are unchanged.
