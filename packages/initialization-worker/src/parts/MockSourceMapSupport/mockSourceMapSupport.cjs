// Runs inside the tested application. Replaces source-map-support with a mock
// that does nothing, both when it is a file in node_modules and when esbuild
// has bundled it into another file (without minifying, which drops the name).
const Module = require('node:module')

const modulePath = 'node_modules/source-map-support/source-map-support.js'

const mock = `{
  install() {},
  resetRetrieveHandlers() {},
  wrapCallSite: (frame) => frame,
  mapSourcePosition: (position) => position,
  getErrorSource: () => null,
  retrieveSourceMap: () => null,
}`.replaceAll(/\n */g, ' ')

// For example: "node_modules/source-map-support/source-map-support.js"(exports2, module3) {
const bundledModule = /node_modules\/source-map-support\/source-map-support\.js["'](?:: ?function)? ?\(([\w$]+)[^)]*\) ?\{/g

/**
 * @param {string} content
 * @param {string} filename
 */
const mockSourceMapSupport = (content, filename) => {
  if (filename.replaceAll('\\', '/').endsWith(`/${modulePath}`)) {
    return `module.exports = ${mock}`
  }
  if (!content.includes(modulePath)) {
    return content
  }
  // Without a line break, so that line numbers stay the same.
  return content.replaceAll(bundledModule, (match, exportsName) => `${match} Object.assign(${exportsName}, ${mock}); return;`)
}

const prototype = /** @type {any} */ (Module).prototype
const originalCompile = prototype._compile

/**
 * @param {unknown} content
 * @param {string} filename
 * @param {any[]} rest
 */
prototype._compile = function (content, filename, ...rest) {
  const newContent = typeof content === 'string' ? mockSourceMapSupport(content, filename) : content
  return originalCompile.call(this, newContent, filename, ...rest)
}
