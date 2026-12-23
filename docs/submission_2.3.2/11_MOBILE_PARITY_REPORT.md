# 11 — Mobile Parity Report (`2.3.2`)

- `mobile-app/package.json` & `mobile-app/package-lock.json`: `2.3.2`
- `mobile-app/app.json`: `version: "2.3.2"`, `android.versionCode: 232`, `ios.buildNumber: "232"`
- **Web browser validation**: Chromium (`1440×900` & `390×844`) — verified post-deploy.
- **Mobile TypeScript (`npm run typecheck`)**: `0` errors.
- **Mobile contract suite (`npm run test:contracts`)**: `5/5` passed.
- **Web/Mobile parity suite (`npm run test:parity`)**: `109/109` passed.
- **Emulator / Physical Android / Physical iPhone / Signed APK, AAB, IPA**: `NOT TESTED` (signing credentials, Xcode/Android Studio simulators, and physical devices unavailable in this environment).
