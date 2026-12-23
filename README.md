# Ratchat Desktop

Electron wrapper around https://ratchat.ratnet.ca for Windows.

Run: `npm install`, then `npm start`. Build the installer: `npm run dist` (output in `dist/`).


Release: raise `version` in package.json, run `npm run dist`, then publish a GitHub Release tagged `v<version>` with the `.exe`, `.exe.blockmap` and `latest.yml` from `dist/`. Installed apps update themselves from it.
