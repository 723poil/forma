# FFmpeg source and build information

Forma uses FFmpeg through Electron. The FFmpeg libraries are covered by the GNU Lesser General Public License, version 2.1 or later. See COPYING.LGPLv2.1, LICENSE.md and CREDITS in the archive for terms and file-specific exceptions. This application does not restrict modification of these components or reverse engineering for debugging such modifications.

## Electron 45.8.1

Electron loads libffmpeg.dylib from its framework. The build uses Chromium 156.0.8078.157. See https://github.com/electron/electron/blob/v45.8.1/DEPS and https://chromium.googlesource.com/chromium/src/+/156.0.8078.157/DEPS.

Extract 9db86ce5b5b454dfc96c435f9f0723012980c37f.tar.gz into an empty directory. Apply patches from patches/.patches in listed order with patch -p1 in that directory. These are upstream Electron patches. Electron's normal source sync applies them automatically. Do not apply twice.

Use https://www.electronjs.org/docs/latest/development/build-instructions-gn with the v45.8.1 checkout and its release build settings. The library is under src/third_party/ffmpeg. Replace its sources before rebuilding. Re-sign a modified macOS app locally before running.

The source archive originates at https://chromium.googlesource.com/chromium/third_party/ffmpeg/. The filename is the upstream Git revision. codecs.json records the verification hashes used by the release workflow.
