# Kora — Offline Voice Agent (iOS / Expo Prebuild)

Native React Native (Expo SDK 52, TypeScript, New Architecture) iOS app targeting **iPhone 11 (4 GB RAM, arm64)** with a pitch-black (`#000000`) and emerald (`#10B981`) interface.

## Screens
1. **Agent** — Live animated SVG voice orb, real-time transcript & partial STT captions, quick-reply keyboard drawer, actionable tracking pill, and mic / keyboard / end controls.
2. **Memory** — `#1 Priority · Proactive Focus` card, today's spoken timeline (`activity_logs`), captured deadlines & exams (`tasks`) with inline edit/delete/focus actions, and floating mic button.
3. **Engine** — Local `.gguf` importer (`documentDirectory`), reactive 4.0 GB iPhone 11 RAM meter, offline iOS voice picker with 1-tap preview, continuous loop toggles, speech speed slider, and daily check-in schedule (`checkins`).

## Offline Engine
- **Local LLM**: `llama.rn` (`n_ctx: 1024`, `use_mlock: false`, automatic unload when backgrounded via `AppState`).
- **On-device STT**: `@react-native-voice/voice` (Apple on-device Speech Recognition).
- **Offline TTS**: `expo-speech` (iOS local voices).
- **Storage & Nudges**: `expo-sqlite` (`activity_logs`, `tasks`, `checkins`, `app_state`) + `expo-notifications`.

## Adding `.gguf` Models on iPhone 11
1. Download a small quantized model (recommended: `Qwen2.5-0.5B-Instruct-Q4_K_M.gguf`, ~412 MB).
2. Drop it into **Files → On My iPhone → Kora** (enabled via `UIFileSharingEnabled` & `LSSupportsOpeningDocumentsInPlace`), or tap **Import .GGUF from Files** in the **Engine** tab.

## Local Scripts
```bash
npm install
npm run typecheck
npm test
```

## Build Unsigned `.ipa` via GitHub Actions
Push to `main` or manually run `.github/workflows/build-ios-ipa.yml` on `macos-latest`. Download the `OfflineAgent-ipa` artifact containing `OfflineAgent.ipa`.
