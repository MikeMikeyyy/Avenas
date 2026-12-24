// The app's green button is the green going to light blue, behind glass
// (GlassButton's `brand`, SheetPill's `primary`; user request, 2026-12-17),
// every one of them. What breaks that can't be seen from the types:
//
//   - a button drawn by hand in the plain green, as they all were
//   - glass inside something that fades, which iOS draws wrongly
//   - the two colours drawn somewhere of their own, so a change misses them
//   - words that fade with the button once it's off, so nobody can read them
//     (every filled button, the slate and red ones too; 2026-12-18)
//
// How it looks on a phone can't be read here. What's checked is that the code
// is written the way that gives every green button the one look.
//
// Run:  npx tsx scripts/verify-green-buttons.ts
// Exits non-zero if any assertion fails.

import * as ts from "typescript";
import {
  APP_DARK, APP_LIGHT, BTN_SLATE, BTN_SLATE_DARK, DANGER_BRIGHT, GREEN_BUTTON, ICON_GRADIENT, OFF_FILL, fillInk, offFill,
} from "../constants/theme";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
function ok(cond: boolean, label: string) {
  if (cond) passed += 1;
  else failures.push(`✗ ${label}`);
}

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync, readdirSync } = require("node:fs") as {
  readFileSync(file: string, enc: "utf8"): string;
  readdirSync(dir: string, options: { recursive: true; encoding: "utf8" }): string[];
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;
const ROOT = nodePath.join(__dirname, "..");
const read = (file: string) => readFileSync(nodePath.join(ROOT, file), "utf8");

const sources = ["app", "components"].flatMap(dir =>
  readdirSync(nodePath.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter(file => file.endsWith(".tsx"))
    .map(file => `${dir}/${file.replace(/\\/g, "/")}`),
).map(file => ({ file, src: read(file) }));
/** The files whose code (its comments aside) has something in it. */
const filesWith = (has: RegExp) =>
  sources.filter(({ src }) => has.test(src.replace(/^\s*(\/\/|\*|\/\*).*$/gm, ""))).map(({ file }) => file).sort();

// ─── The one button ──────────────────────────────────────────────────────────
{
  ok(sources.length > 100, "the app's screens and components were read");
  eq(filesWith(/pillGlow\(ACCT\b/), [], "no pill is drawn by hand in the plain green: GlassButton `brand`, or SheetPill `primary`");
  // The week filter is a filter, green while a week's picked, as a picked chip is;
  // the AI chat's mic is green glass while it listens, on as a switch is.
  eq(filesWith(/tint=\{[^}]*\bACCT\b/), ["components/MicButton.tsx", "components/journal/WeekFilter.tsx"], "nor a glass one: the green tint is a filter's, and the listening mic's, alone");
  eq(filesWith(/greenButton\(isDark\)\.colors|GREEN_BUTTON/), ["components/GlassButton.tsx"], "the two colours are drawn in one place");
  ok(/variant === "primary"[\s\S]{0,900}<GlassButton\s+brand\b/.test(read("components/SheetPill.tsx")), "a sheet's main button is the same one");
}

// ─── Its height ──────────────────────────────────────────────────────────────
{
  // What grows is measured at all the height left in a page that centres it:
  // the green ran from the button to the page's foot (2026-12-17).
  const face = /pillGrowContent: \{([^}]*)\}/.exec(read("components/GlassButton.tsx"))?.[1] ?? "flex";
  ok(!/\bflex(Grow|Basis)?:/.test(face), "a pill whose words wrap is as tall as they are, never as what's left of its page");
}

// ─── The colours ─────────────────────────────────────────────────────────────
{
  eq(GREEN_BUTTON.dark.colors, ICON_GRADIENT.dark.colors, "on dark they're the app icon's own");
  // On light, between the badges' and the words' (user pick: the badges' alone
  // left white words hard to read, green glass was too dark). Picked a fifth of
  // the way from the badges' at 38% to white; the badges went paler since
  // (50%, 2026-12-18) and the buttons stayed as picked, so now about a third.
  const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  for (const end of [0, 1] as const) {
    const pale = channels(ICON_GRADIENT.light.colors[end]);
    const ink = channels(ICON_GRADIENT.light.ink[end]);
    const own = channels(GREEN_BUTTON.light.colors[end]);
    const share = (pale.reduce((a, c) => a + c, 0) - own.reduce((a, c) => a + c, 0)) / (pale.reduce((a, c) => a + c, 0) - ink.reduce((a, c) => a + c, 0));
    ok(share > 0.1 && share < 0.45, `on light its ${end === 0 ? "green" : "blue"} end is a step down from the badges', towards the words' (${share.toFixed(2)})`);
  }
}

// ─── The lock screen's ───────────────────────────────────────────────────────
{
  // The lock screen card and the Dynamic Island are Swift, with the colours
  // written out again: the tick and Skip are the app's green button there too.
  const swift = read("targets/workout-widget/index.swift");
  const hex = (colour: string) => `Color(hex: 0x${colour.slice(1).toUpperCase()})`;
  for (const [theme, name] of [["dark", "Dark"], ["light", "Light"]] as const) {
    ok(swift.includes(`let greenButton${name} = [${GREEN_BUTTON[theme].colors.map(hex).join(", ")}]`), `the lock screen's green button has the app's colours on ${theme}`);
    ok(swift.includes(`let greenGlow${name} = ${hex(GREEN_BUTTON[theme].glow)}`), `and its glow on ${theme}`);
  }
  eq(swift.match(/fill: greenButtonFill\(/g)?.length, 2, "both its tick and its Skip are drawn in them");
  const share = (colour: string) => /([\d.]+)\)$/.exec(colour)?.[1];
  ok(swift.includes(`chip: .white.opacity(${share(APP_DARK.glassCtrl)}), ring: Color(hex: 0x9A9EA8`), "its −15s and +15s are the workout bar's grey on dark");
  ok(swift.includes(`chip: Color(hex: 0x1E2738, opacity: ${share(APP_LIGHT.glassCtrl)})`), "and on light");
}

// ─── Glass and what fades ────────────────────────────────────────────────────
{
  // Each of these sits in something that fades by its opacity.
  const FADING: [string, RegExp, string][] = [
    ["components/AchievementCard.tsx", /<GlassButton[^<]*?accessibilityLabel="View the workout/, "Home's achievement card, which opens with a fade"],
    ["components/tour/TourPractice.tsx", /<GlassButton[^<]*/, "the app tour's steps"],
  ];
  for (const [file, where, what] of FADING) {
    const button = where.exec(read(file))?.[0] ?? "";
    ok(/\bbrand\b/.test(button) && /\bflat\b/.test(button), `no glass on the green button in ${what} (\`flat\`)`);
  }
  // A program sent in a chat: its Accept and Review the green glass (user
  // request, 2026-12-23), so its bubble never dims it under a finger.
  const card = read("components/trainer/ProgramMessageCard.tsx");
  const green = /const GREEN = \{[^}]*/.exec(card)?.[0] ?? "";
  ok(/\bbrand\b/.test(green) && !/\bflat\b/.test(green), "a chat's program card's green is glass, not `flat`");
  ok(/pressed && msg\.attachment\?\.kind !== "program"/.test(read("components/trainer/ChatBubble.tsx")),
    "a chat's program card isn't dimmed under a finger, its buttons being glass (ChatBubble)");
  // A program row's buttons are glass, its Accept the green glass (user
  // request, 2026-12-23), so the row opens by its height alone, never a fade.
  const row = read("components/trainer/ProgramRow.tsx");
  const reveal = /<ExpandReveal\b[^>]*>/.exec(row)?.[0] ?? "";
  ok(reveal !== "" && !/\bfade=/.test(reveal), "a program row opens with no fade, its buttons being glass (ProgramRow's ExpandReveal)");
  ok(/\{accept \? \(\s*<GlassButton\s+brand\s+pill/.test(row) && !/\{accept \? \(\s*<GlassButton[^<]*\bflat\b/.test(row), "a program row's Accept is green glass, not `flat`");

  // Skip on a rest is glass, as −15s and +15s beside it are, so the workout bar fades what's round it, never
  // the section it's in, and it comes and goes by itself.
  const skip = /<GlassButton[^<]*/.exec(read("components/RestControls.tsx"))?.[0] ?? "";
  ok(/\bbrand\b/.test(skip) && !/\bflat\b/.test(skip) && /\bshown=/.test(skip) && /\bfade=/.test(skip), "a rest's buttons are glass, each coming and going by itself");
  ok(read("components/WorkoutActiveBar.tsx").includes("<View style={styles.restSection} "), "the workout bar's rest section never fades round it");

  // A pop-up's step fades in, so its glass comes on once that's done.
  const STEPS: [string, string][] = [
    ["components/SheetSteps.tsx", "a pop-up's steps"],
    ["app/programs.tsx", "My Programs' own pop-ups' steps"],
  ];
  for (const [file, what] of STEPS) {
    const src = read(file);
    ok(src.includes("<GlassWaits.Provider value={GLASS_AFTER_FADE_MS}>"), `${what} hold their glass back while they fade in`);
    ok(/GLASS_AFTER_FADE_MS = STEP_FADE_MS \+ \d+/.test(src) && src.includes("FadeIn.duration(STEP_FADE_MS)"), `${what}: for as long as the fade takes, and a little over`);
  }
}

// ─── One that's off ──────────────────────────────────────────────────────────
{
  // Its colour fades and its words don't (user report, 2026-12-18: Filter
  // sessions' "No sessions to show" was white at 40% on the pale green left).
  const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map(c => c / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const THEMES = [
    { name: "light", isDark: false, page: APP_LIGHT.bg, slate: BTN_SLATE },
    { name: "dark", isDark: true, page: APP_DARK.bg, slate: BTN_SLATE_DARK },
  ];
  for (const { name, isDark, page, slate } of THEMES) {
    const fills: [string, string][] = [
      ["the green", GREEN_BUTTON[isDark ? "dark" : "light"].colors[0]],
      ["its blue", GREEN_BUTTON[isDark ? "dark" : "light"].colors[1]],
      ["the slate", slate],
      ["the red", DANGER_BRIGHT],
    ];
    for (const [what, fill] of fills) {
      const under = channels(page);
      const faded = channels(fill).map((c, i) => c * OFF_FILL + under[i] * (1 - OFF_FILL));
      const read = contrast(channels(fillInk(fill, isDark, true)), faded);
      ok(read >= 4.5, `off, words on ${what} can be read on ${name} (${read.toFixed(1)} to 1)`);
    }
  }
  eq([offFill("#102030"), offFill("rgba(1,2,3,0.5)")], ["#10203066", "rgba(1,2,3,0.2)"], "a colour fades to the same share written either way");

  // A button with a colour that can be off hands its words that colour's ink
  // (a function for its children); given plain words, they fade with it.
  const dim: string[] = [];
  const white: string[] = [];
  let seen = 0;
  for (const { file, src } of sources) {
    if (file === "components/GlassButton.tsx" || file === "components/BounceButton.tsx") continue;
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isJsxElement(node)) {
        const tag = node.openingElement.tagName.getText(tree);
        const has = (name: string) => node.openingElement.attributes.properties.some(p => ts.isJsxAttribute(p) && p.name.getText(tree) === name);
        const at = `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;
        const inner = node.children.filter(c => !(ts.isJsxText(c) && c.text.trim() === "") && !(ts.isJsxExpression(c) && !c.expression));
        const only = inner.length === 1 && ts.isJsxExpression(inner[0]) ? inner[0].expression : undefined;
        const drawn = !!only && (ts.isArrowFunction(only) ? only.parameters.length === 1 : ts.isIdentifier(only));
        const words = inner.map(c => c.getText(tree)).join(" ");
        if (tag === "GlassButton" && (has("brand") || has("tint")) && (has("disabled") || has("needsConnection"))) {
          seen += 1;
          if (!drawn) dim.push(at);
          if (/\bON_FILL\b|#fff/i.test(words)) white.push(at);
        }
        // A red or slate one drawn by hand fades whole unless it draws itself off.
        if (tag === "BounceButton" && has("needsConnection") && !drawn && /\bON_FILL\b/.test(node.getText(tree))) dim.push(at);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  ok(seen > 30, `the app's coloured buttons that can be off were found (${seen})`);
  eq(dim, [], "every filled button that can be off draws its words in the colour it's handed, so they don't fade with it");
  eq(white, [], "and in that colour alone, never white whatever it's on");

  const bounce = read("components/BounceButton.tsx");
  ok(/accessibilityState=\{accessibilityState\}/.test(bounce), "a button that can't work offline still takes the tap that says so: disabled to VoiceOver, TouchableOpacity drops it");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\nverify-green-buttons: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`verify-green-buttons: all ${passed} checks passed`);
