// The lists everything shares (the workout history, the days trained, the
// programs, the Journal, saved workouts and custom exercises) are changed one
// change at a time, each read and written strictly (utils/storage.ts inTurn,
// readList, writeList; user request, 2026-12-18): two changes side by side each
// read the list before the other wrote it, and the second took the first one's
// change away, a workout finished as the other phone's backup merged in among
// them. And a list read with getJSON's fallback in place of one that failed to
// read had the change written over everything in it.
//
//   1. inTurn on an in-memory phone whose reads and writes leave gaps for
//      others: changes side by side all land (where, without it, they write
//      each other away), in the order they were asked for; one that fails
//      rejects its own caller only, and the next runs.
//   2. readList and writeList: none stored is an empty list, and so is a
//      stored null; anything else that isn't a list, JSON that doesn't parse
//      and a read that fails all throw; a write that fails throws.
//   3. The app's code, read: every write of one of the lists is inside a turn
//      (or in a function that runs inside its caller's, named ...InTurn); a
//      turn that writes a list never reads it with getJSON; and no turn waits
//      on anything that takes a turn of its own, which would wait on itself
//      for ever, and every save after it.
//
// Run:  npx tsx scripts/verify-storage-turns.ts
// Exits non-zero (throws) if any assertion fails.

import * as ts from "typescript";

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
type NodeModule = {
  _load(request: string, parent: { filename?: string } | null, isMain: boolean): unknown;
};
const Module = require("node:module") as NodeModule;
const { readFileSync, readdirSync } = require("node:fs") as {
  readFileSync(file: string, enc: "utf8"): string;
  readdirSync(dir: string, options: { recursive: true; encoding: "utf8" }): string[];
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;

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

// ─── An in-memory phone ──────────────────────────────────────────────────────

const disk = new Map<string, string>();
/** A turn of the event loop: every read and write leaves one, as the phone's
 *  storage does, for anything else running to come in. */
const gap = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const storage = {
  getItem: async (k: string): Promise<string | null> => { await gap(); return disk.get(k) ?? null; },
  setItem: async (k: string, v: string): Promise<void> => { await gap(); disk.set(k, v); },
  removeItem: async (k: string): Promise<void> => { await gap(); disk.delete(k); },
};
const originalLoad = Module._load;
Module._load = function (this: unknown, request, parent, isMain) {
  if (request === "@react-native-async-storage/async-storage") return { __esModule: true, default: storage };
  return originalLoad.call(this, request, parent, isMain);
};
(globalThis as { __DEV__?: boolean }).__DEV__ = false;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded after the stand-in
const { inTurn, readList, writeList } = require("../utils/storage") as typeof import("../utils/storage");

const listOn = (k: string): unknown => (disk.has(k) ? JSON.parse(disk.get(k) as string) : null);

async function turnChecks() {
  // A change to a list: read, a moment's work, written back.
  const add = async (key: string, item: number) => {
    const list = await readList<number>(key);
    await gap();
    await writeList(key, [...list, item]);
  };

  // Without turns, this phone does write one change over another: so what
  // follows is a test of something.
  disk.clear();
  await Promise.all([add("loose", 1), add("loose", 2), add("loose", 3)]);
  ok((listOn("loose") as number[]).length < 3, "side by side without turns, changes write each other away (so the phone here can tell)");

  disk.clear();
  await Promise.all([1, 2, 3, 4, 5].map(n => inTurn(() => add("list", n))));
  eq(listOn("list"), [1, 2, 3, 4, 5], "in turns, every change lands, in the order asked for");

  // Two lists in one turn (a session: its day, then the history) are never
  // split by a change to either.
  disk.clear();
  await Promise.all([
    inTurn(async () => { await add("dates", 1); await add("history", 1); }),
    inTurn(async () => { await add("history", 2); await add("dates", 2); }),
  ]);
  eq([listOn("dates"), listOn("history")], [[1, 2], [1, 2]], "a turn's reads and writes of two lists are its own");

  // One that fails rejects its own caller, and the next runs.
  disk.clear();
  const failed = inTurn(async () => { await add("after", 1); throw new Error("disk full"); });
  const next = inTurn(async () => { await add("after", 2); return "ran"; });
  const outcome = await failed.then(() => "resolved", (e: Error) => e.message);
  eq([outcome, await next, listOn("after")], ["disk full", "ran", [1, 2]], "a change that fails says so to its caller, and the next still runs");

  // Each caller gets its own answer.
  eq(await Promise.all([inTurn(async () => "a"), inTurn(async () => "b")]), ["a", "b"], "each turn answers its own caller");
}

async function readWriteChecks() {
  disk.clear();
  eq(await readList("none"), [], "nothing stored reads as an empty list");
  disk.set("null", "null");
  eq(await readList("null"), [], "a stored null reads as an empty list");
  disk.set("list", "[1,2]");
  eq(await readList("list"), [1, 2], "a list reads as it is");
  const throws = async (label: string, run: () => Promise<unknown>) => {
    const threw = await run().then(() => false, () => true);
    ok(threw, label);
  };
  disk.set("object", "{\"a\":1}");
  await throws("a stored value that isn't a list throws, never reads as empty", () => readList("object"));
  disk.set("broken", "[{\"a\":1}");
  await throws("JSON that doesn't parse throws", () => readList("broken"));
  const realGet = storage.getItem;
  storage.getItem = async () => { throw new Error("read failed"); };
  await throws("a read that fails throws (getJSON's empty list in its place had a change written over everything)", () => readList("list"));
  storage.getItem = realGet;
  const realSet = storage.setItem;
  storage.setItem = async () => { throw new Error("disk full"); };
  await throws("a write that fails throws, so a change not saved is never taken for one that was", () => writeList("list", [3]));
  storage.setItem = realSet;
  eq(listOn("list"), [1, 2], "...and the list is as it was");
}

// ─── 3. The app's code ───────────────────────────────────────────────────────

const ROOT = nodePath.join(__dirname, "..");
const SHARED_KEYS = new Set(["WORKOUT_HISTORY_KEY", "WORKOUT_DATES_KEY", "PROGRAMS_KEY", "JOURNAL_KEY", "SAVED_WORKOUTS_KEY", "CUSTOM_KEY"]);
const DIRS = ["app", "components", "utils", "lib", "hooks", "contexts"];
const files = DIRS.flatMap(dir =>
  readdirSync(nodePath.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter(f => /\.tsx?$/.test(f) && !f.endsWith(".d.ts"))
    .map(f => `${dir}/${f.replace(/\\/g, "/")}`),
).filter(f => f !== "utils/storage.ts");

type Fn = { file: string; name: string; node: ts.Node };
type Parsed = { file: string; sf: ts.SourceFile };
const parse = (file: string, text: string): Parsed => ({
  file,
  sf: ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
});
const where = (sf: ts.SourceFile, node: ts.Node) => `${sf.fileName}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

/** A function's name: declared, or the name it's given (const f = () => ...). */
function nameOf(node: ts.Node): string | null {
  if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && ts.isIdentifier(node.name)) return node.name.text;
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  return null;
}
const isFunction = (node: ts.Node): node is ts.FunctionLikeDeclaration =>
  ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node);
/** What a call calls, by name: f(), or x.f(). */
function calleeOf(call: ts.CallExpression): string | null {
  const e = call.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  return null;
}
const isTurnCall = (node: ts.Node): node is ts.CallExpression => ts.isCallExpression(node) && calleeOf(node) === "inTurn";
/** The change handed to inTurn, when `node` is inside one. */
function turnAround(node: ts.Node): ts.Node | null {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (isFunction(at) && at.parent && isTurnCall(at.parent) && at.parent.arguments[0] === at) return at;
  }
  return null;
}
/** The named function `node` is in. */
function namedFunctionAround(node: ts.Node): string | null {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (isFunction(at)) {
      const name = nameOf(at);
      if (name) return name;
    }
  }
  return null;
}
function walk(node: ts.Node, visit: (n: ts.Node) => void) {
  visit(node);
  node.forEachChild(child => walk(child, visit));
}
/** A shared list's key the call names first. */
function sharedKeyOf(call: ts.CallExpression): string | null {
  const first = call.arguments[0];
  return first && ts.isIdentifier(first) && SHARED_KEYS.has(first.text) ? first.text : null;
}

/** What's wrong in `parsed`, read as the app is. */
function scan(parsed: Parsed[]): { unturned: string[]; loose: string[]; nested: string[]; turnTakers: number } {
  // Which functions take a turn: those that call inTurn, and those that wait on
  // one that does (by name, within their file first).
  const fns: Fn[] = [];
  for (const { file, sf } of parsed) {
    walk(sf, n => {
      if (!isFunction(n)) return;
      const name = nameOf(n);
      if (name) fns.push({ file, name, node: n });
    });
  }
  const byFile = new Map<string, Map<string, Fn[]>>();
  for (const f of fns) {
    const inFile = byFile.get(f.file) ?? new Map<string, Fn[]>();
    inFile.set(f.name, [...(inFile.get(f.name) ?? []), f]);
    byFile.set(f.file, inFile);
  }
  /** Names exported by some file, for a call to a function from elsewhere. */
  const exported = new Map<string, Fn[]>();
  for (const f of fns) {
    const decl = ts.isFunctionDeclaration(f.node) ? f.node : ts.isVariableDeclaration(f.node.parent) ? f.node.parent.parent.parent : null;
    const mods = decl && ts.canHaveModifiers(decl) ? ts.getModifiers(decl) : undefined;
    if (mods?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) exported.set(f.name, [...(exported.get(f.name) ?? []), f]);
  }
  const resolve = (file: string, name: string): Fn[] => byFile.get(file)?.get(name) ?? exported.get(name) ?? [];
  /** The calls a function waits on (awaited, or answered with). */
  function awaitedCalls(body: ts.Node): ts.CallExpression[] {
    const calls: ts.CallExpression[] = [];
    walk(body, n => {
      if (!ts.isCallExpression(n)) return;
      const p = n.parent;
      if (ts.isAwaitExpression(p) || ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === n)) calls.push(n);
    });
    return calls;
  }
  const takesTurn = new Set<Fn>();
  for (const f of fns) {
    let found = false;
    walk(f.node, n => { if (isTurnCall(n)) found = true; });
    if (found) takesTurn.add(f);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const f of fns) {
      if (takesTurn.has(f)) continue;
      if (awaitedCalls(f.node).some(c => { const name = calleeOf(c); return !!name && resolve(f.file, name).some(g => takesTurn.has(g)); })) {
        takesTurn.add(f);
        grew = true;
      }
    }
  }

  const unturned: string[] = [];
  const loose: string[] = [];
  const nested: string[] = [];
  for (const { file, sf } of parsed) {
    walk(sf, n => {
      if (!ts.isCallExpression(n)) return;
      const callee = calleeOf(n);
      // A write of a shared list: writeList, or storage's own calls naming one.
      const writes = callee === "writeList" || callee === "multiSet"
        || ((callee === "setItem" || callee === "setJSON" || callee === "removeItem" || callee === "removeKey" || callee === "mergeItem") && sharedKeyOf(n) !== null);
      if (writes && !turnAround(n) && !(namedFunctionAround(n) ?? "").endsWith("InTurn")) unturned.push(`${where(sf, n)} ${n.getText(sf).slice(0, 60)}`);

      if (!isTurnCall(n)) return;
      const change = n.arguments[0];
      if (!change) return;
      // In a turn that writes a list, that list is read strictly.
      const written = new Set<string>();
      walk(change, m => {
        if (ts.isCallExpression(m) && calleeOf(m) === "writeList") {
          const key = m.arguments[0];
          if (key && ts.isIdentifier(key)) written.add(key.text);
        }
      });
      walk(change, m => {
        if (!ts.isCallExpression(m) || calleeOf(m) !== "getJSON") return;
        const key = sharedKeyOf(m);
        if (key && written.has(key)) loose.push(`${where(sf, m)} getJSON(${key}) in a turn that writes it`);
      });
      // Nothing in it waits on another turn.
      walk(change, m => {
        if (m !== n && isTurnCall(m)) nested.push(`${where(sf, m)} inTurn inside inTurn`);
      });
      for (const c of awaitedCalls(change)) {
        const name = calleeOf(c);
        if (!name || name === "inTurn") continue;
        const hit = resolve(file, name).find(g => takesTurn.has(g));
        if (hit) nested.push(`${where(sf, c)} ${name}() takes a turn of its own (${hit.file}) inside a turn`);
      }
    });
  }

  return { unturned, loose, nested, turnTakers: takesTurn.size };
}

// The scan finds each thing it looks for: a sample with one of each.
{
  const sample = parse("utils/sample.ts", [
    "export async function saveIt(list: number[]) { await inTurn(async () => { await writeList(PROGRAMS_KEY, list); }); }",
    "export async function bare(list: number[]) { await writeList(PROGRAMS_KEY, list); }",
    "async function writeItInTurn(list: number[]) { await writeList(PROGRAMS_KEY, list); }",
    "export async function looseRead() { await inTurn(async () => { const l = await getJSON(PROGRAMS_KEY, []); await writeList(PROGRAMS_KEY, l); }); }",
    "export async function waitsOnItself() { await inTurn(async () => { await saveIt([]); }); }",
    "export async function waitsLater() { await inTurn(async () => { void saveIt([]); }); }",
    "export async function inside() { await inTurn(async () => { await inTurn(async () => 1); }); }",
    "export async function settingIt() { await AsyncStorage.setItem(WORKOUT_HISTORY_KEY, \"[]\"); await AsyncStorage.setItem(OTHER_KEY, \"1\"); }",
  ].join("\n"));
  const found = scan([sample]);
  eq(found.unturned.map(w => w.split(" ")[0]), ["utils/sample.ts:2", "utils/sample.ts:8"],
    "the scan finds a write outside a turn, and only that (an ...InTurn helper and another key pass)");
  eq(found.loose.map(w => w.split(" ")[0]), ["utils/sample.ts:4"], "the scan finds a list a turn reads with getJSON and writes");
  eq(found.nested.map(w => w.split(" ")[0]), ["utils/sample.ts:5", "utils/sample.ts:7"],
    "the scan finds a turn waiting on a turn (a void call queues after, and passes)");
}

{
  const parsed = files.map(file => parse(file, readFileSync(nodePath.join(ROOT, file), "utf8")));
  const found = scan(parsed);
  ok(parsed.length > 200, `the app's code was read (${parsed.length} files)`);
  ok(found.turnTakers > 20, `the functions that take a turn were found (${found.turnTakers})`);
  eq(found.unturned, [], "every write of a shared list is in a turn, or runs inside its caller's (...InTurn)");
  eq(found.loose, [], "a turn that writes a list reads it with readList, never getJSON's fallback");
  eq(found.nested, [], "no turn waits on anything that takes a turn of its own");
}

void (async () => {
  await turnChecks();
  await readWriteChecks();
  if (failures.length) {
    console.error(failures.join("\n"));
    throw new Error(`verify-storage-turns: ${failures.length} failed, ${passed} passed`);
  }
  console.log(`verify-storage-turns: all ${passed} checks passed`);
})();
