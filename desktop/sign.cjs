// Ad-hoc signatures do not have a timestamp authority.
const { signAsync } = require('@electron/osx-sign')
exports.sign = (options) =>
  signAsync({
    ...options,
    identity: '-',
    // Chromium language packs are data sealed by the framework signature.
    ignore: [...[].concat(options.ignore || []), /\.pak$/],
    optionsForFile: (file) => ({ ...options.optionsForFile?.(file), timestamp: 'none' }),
  })
