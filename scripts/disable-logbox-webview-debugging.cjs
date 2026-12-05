const { readFileSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname, join } = require("node:path");

// Resolve the copy used by Expo, even when npm nests the dependency.
const expoRequire = createRequire(require.resolve("expo/package.json"));
const logBoxRoot = dirname(expoRequire.resolve("@expo/log-box/package.json"));
const wrapperPath = join(
  logBoxRoot,
  "android/src/main/expo/modules/logbox/ExpoLogBoxWebViewWrapper.kt",
);
const source = readFileSync(wrapperPath, "utf8");
const debugBlock = /    if \(context\.applicationInfo\.flags and ApplicationInfo\.FLAG_DEBUGGABLE != 0\) \{\r?\n      setWebContentsDebuggingEnabled\(true\)\r?\n    \}/;
const disabledCall = "    setWebContentsDebuggingEnabled(false)";

if (debugBlock.test(source)) {
  const patched = source
    .replace(debugBlock, disabledCall)
    .replace(/^import android\.content\.pm\.ApplicationInfo\r?\n/m, "");
  writeFileSync(wrapperPath, patched);
} else if (!source.includes(disabledCall)) {
  throw new Error("Expo LogBox WebView source changed. Review the debugging patch before upgrading Expo.");
}
