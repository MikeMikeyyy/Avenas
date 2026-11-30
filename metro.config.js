// metro.config.js
//
// Expo's own config, with the website (web/) left out. The app never imports
// from web/, so none of it could reach the app's bundle anyway; this keeps
// Metro from crawling and watching its files and packages (its node_modules
// and Next's .next build folder), which only slowed `expo start`.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

/** web/ at this project's root only, never a `web` folder inside a package.
 *  No regex flags: Expo joins every blockList pattern into one and refuses
 *  patterns with differing flags (its own have none), so a Windows drive
 *  letter, which can come either case, is matched as [Dd] instead of with `i`. */
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyCaseDrive = (s) => s.replace(/^([A-Za-z]):/, (_, d) => `[${d.toUpperCase()}${d.toLowerCase()}]:`);
const webDir = path.join(__dirname, "web").split(path.sep).map(escape).join("[\\\\/]");
const blockWeb = new RegExp(`^${anyCaseDrive(webDir)}[\\\\/].*`);

const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  blockWeb,
];

module.exports = config;
