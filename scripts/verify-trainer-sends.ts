// Programs sent between trainers, and to a group from the Trainer tab's Send a
// Program, played out on simulated phones against every migration (the verify
// harness, scripts/harness/), with what each person's lists show after each
// step (user report, 2026-10-29: a program one trainer sent another, or sent
// to a group from the Trainer tab, never showed up for them).
//
//   1. Tara sends a program straight to Cole (both trainer accounts): it's in
//      his TO ACCEPT and new on his Programs card; he accepts it (ADDED, and a
//      copy in My Programs), then removes it from his list (the copy stays).
//   2. Cole sends one to Tara: in her TO ACCEPT the same way, never her SENT.
//   3. Tara picks the group in Send a Program: everyone in it gets a row tagged
//      with it, Cole (a trainer, not her client) included. It's on the group's
//      page, Cara's Programs page and Cole's TO ACCEPT, and one send on Tara's
//      SENT.
//   4. The group, and Cara picked one by one as well: everyone in the group
//      gets it through it, Cara once, so the send is on the group's page with
//      all of them. As reported (2026-10-29): Cole, who's in Tara's group,
//      picks only Tara: it comes straight to her, never through the group.
//      Cole picks Tara and the group: hers is the group's, as everyone's in
//      it. As reported (2026-11-12): Tara picks everyone in the group one by
//      one, and the group: it's on the group's page, sent to all three.
//   5. Cole passes Tara's program on to the group, from ADDED (he coaches it).
//   6. Every client: a row each in the database, nothing left on Tara's phone.
//   7. Cara finishes a program Tara sent, then Tara updates it, and sends it
//      again (user decision, 2026-12-17): each is a new copy to start, the
//      finished ones exactly as they were, one in the archive left there. With
//      nothing here but finished ones, a restore links the send to the last of
//      them. Tara hears nothing as Cara clears those away, only when she deletes
//      the one she was still to do (every way round: verify:flows' re-sends).
//   8. Tara moves the days of a program Cara's been training on, and sends
//      the update: two days swapped, a day put in front, a day taken out.
//      Every session Cara logged stays on its day (2026-12-23: matched by
//      place, each one cut them off: utils/programDays.ts matchDayIds).
//
// The rows are built as the Programs page builds them (utils/trainerLists.ts
// shareEntriesFor) and sent through each phone's own copy of the app.
//
// Run:  npx tsx scripts/verify-trainer-sends.ts

import { on, warnings } from "./harness/app";
import { CARA, CODY, COLE, GROUP, TARA, closeWorld, db, resetWorld, setupWorld, type Person } from "./harness/world";
import { batchKeyOf, programsSummary, sendBatches, shareEntriesFor, trainerReceivedLists, type RecipientChoice } from "../utils/trainerLists";
import { groupProgramLists } from "../utils/groupPrograms";
import { archiveProgram } from "../utils/programArchive";
import { completeProgram } from "../utils/programLifecycle";
import { getJSON, setJSON } from "../utils/storage";
import { PROGRAMS_KEY, WORKOUT_HISTORY_KEY, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { programDays } from "../utils/programDays";
import { workoutMatchesDay } from "../utils/progressStats";
import { SHARED_PROGRAMS_KEY, type SharedProgram } from "../utils/trainerStore";

declare const process: { exitCode?: number };

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failed += 1;
  console.log(`✗ ${what}\n    expected: ${b}\n    actual:   ${a}`);
}

const program = (id: string, name: string): SavedProgram => ({
  id, name, totalWeeks: 4, currentWeek: 0, status: "created", startDate: "",
  trainingDays: 2, cycleDays: 3, cyclePattern: ["Upper", "Lower", "Rest"], dayIds: ["d0", "d1", "d2"], workouts: {},
});
const BLOCK = program("program_block", "Block");
const COLES = program("program_cole", "Cole's Block");

/** Every row in the database, as "Sender→Recipient (group): Program". */
async function rows(): Promise<string[]> {
  const res = await db.query<{ sender: string; recipient: string; group_id: string | null; program_name: string }>(`
    select s.name as sender, r.name as recipient, sp.group_id, sp.program_name
      from public.shared_programs sp
      join public.profiles s on s.id = sp.sender_id
      join public.profiles r on r.id = sp.recipient_id
     order by s.name, r.name, sp.program_name`);
  return res.rows.map(r => `${r.sender}→${r.recipient}${r.group_id ? " (group)" : ""}: ${r.program_name}`);
}

/** Send as the Programs page does: the rows for the choice, from the sender's
 *  phone. What the send saved, which the page adds to its SENT. */
async function send(from: Person, p: SavedProgram, choice: RecipientChoice, clientIds: string[], groupMembers: Record<string, string[]> = {}): Promise<SharedProgram[]> {
  return on(from, () => from.app.appendSharedPrograms(
    shareEntriesFor(p, choice, { clientIds, groupMembers, myUid: from.uid }, Date.now()),
  ));
}

/** View Program on each send a page made from `added` alone, as it does
 *  straight after sending: whether the program page, which finds the share by
 *  its id among the sender's, finds it (user report, 2026-11-12: it said "no
 *  longer available" until the page reloaded, holding ids made on the phone). */
async function viewOpens(p: Person, added: SharedProgram[]) {
  return on(p, async () => {
    const shares = await p.app.loadSharedPrograms();
    return sendBatches(added).map(b => shares.some(s => s.id === b.entries[0].id && s.programName === b.programName));
  });
}

/** A trainer's Programs page: TO ACCEPT and ADDED, and the card's "new". */
async function inbox(p: Person) {
  return on(p, async () => {
    const shares = await p.app.loadSharedPrograms();
    const lists = trainerReceivedLists(shares);
    return {
      toAccept: lists.waiting.map(s => s.programName),
      added: lists.added.map(s => s.programName),
      newOnCard: programsSummary([], [], shares).newPrograms,
    };
  });
}

/** A trainer's SENT: one per send, where it went and how many have it. */
async function sent(p: Person) {
  return on(p, async () => sendBatches(await p.app.loadSharedPrograms())
    .map(b => ({ program: b.programName, group: !!b.groupId, total: b.total, accepted: b.acceptedCount })));
}

/** What a gym user's Programs page and the group's page list, by name. */
async function gymViews(p: Person) {
  return on(p, async () => ({
    programsPage: p.app.receivedFromTrainers(await p.app.loadSharedPrograms(), p.uid).map(s => s.programName),
    groupPage: (await p.app.loadGroupSharedPrograms(GROUP)).filter(s => s.senderId !== p.uid).map(s => s.programName),
  }));
}

/** A trainer's TO ACCEPT, each with the group it came through (null: straight to them). */
async function receivedThrough(p: Person) {
  return on(p, async () => trainerReceivedLists(await p.app.loadSharedPrograms()).waiting
    .map(s => [s.programName, s.groupId ?? null]));
}

/** What the group's page lists of what's been sent into it, as `p` sees it. */
async function groupPageOf(p: Person) {
  return on(p, async () => (await p.app.loadGroupSharedPrograms(GROUP)).map(s => s.programName));
}

/** A coach's Group Programs on the group's Programs page: each send, and how
 *  many in the group it went to. */
async function groupProgramsOf(p: Person) {
  return on(p, async () => groupProgramLists({
    groupShares: await p.app.loadGroupSharedPrograms(GROUP), groupReviews: [], iCoachGroup: true, myUid: p.uid,
  }).sent.map(b => [b.programName, b.entries.length]));
}

/** The first program in this trainer's TO ACCEPT or ADDED. */
async function firstReceived(p: Person, list: "waiting" | "added"): Promise<SharedProgram> {
  return on(p, async () => trainerReceivedLists(await p.app.loadSharedPrograms())[list][0]);
}

const myPrograms = (p: Person) => on(p, async () => (await getJSON<SavedProgram[]>(PROGRAMS_KEY, [])).map(x => x.name));

/** Everyone in the group but `p`, as the hub's memberships hold it. */
const groupBut = (p: Person) => ({ [GROUP]: [TARA, COLE, CARA, CODY].filter(x => x !== p).map(x => x.uid) });

/** A program whose days are `pattern`, with their ids, a lift on each. */
const LIFT_OF: Record<string, string> = { Upper: "Bench Press", Lower: "Back Squat", Push: "Overhead Press" };
function withDays(base: SavedProgram, pattern: string[], ids: string[]): SavedProgram {
  const workouts: Record<string, unknown> = {};
  pattern.forEach((d, i) => {
    if (d !== "Rest") workouts[`${i}:${d}`] = [{ id: `e_${d}`, name: LIFT_OF[d], sets: [{ reps: "8", weight: "" }] }];
  });
  return {
    ...base, cycleDays: pattern.length, trainingDays: pattern.filter(d => d !== "Rest").length,
    cyclePattern: pattern, dayIds: ids, workouts: workouts as SavedProgram["workouts"],
  };
}

/** A session logged on each of `program`'s days, on `p`'s phone. */
async function logEachDay(p: Person, programId: string) {
  await on(p, async () => {
    const program = (await getJSON<SavedProgram[]>(PROGRAMS_KEY, [])).find(x => x.id === programId)!;
    await setJSON(WORKOUT_HISTORY_KEY, programDays(program).map((d, i) => ({
      id: `w_${d.dayId}`, programId, programName: program.name, dayId: d.dayId, workoutName: d.label,
      date: `0${i + 1} Dec 2026`, completedAt: `2026-12-0${i + 1}T12:00:00.000Z`,
      exercises: [{ name: LIFT_OF[d.label], sets: [{ reps: 8, weight: 60, completed: true }] }],
    })));
  });
}

/** Each day of the program, with the sessions the Progress page puts on it. */
async function sessionsByDay(p: Person, programId: string): Promise<string[]> {
  return on(p, async () => {
    const program = (await getJSON<SavedProgram[]>(PROGRAMS_KEY, [])).find(x => x.id === programId)!;
    const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
    return programDays(program).map(d => `${d.label}: ${history.filter(w => workoutMatchesDay(w, d)).map(w => w.workoutName).join(", ")}`);
  });
}

async function main() {
  await setupWorld();
  TARA.programs = [BLOCK];
  COLE.programs = [COLES];
  const taraClients = [COLE.uid, CARA.uid, CODY.uid];

  // ── 1. Tara → Cole, straight ──
  await resetWorld();
  const toCole = await send(TARA, BLOCK, { all: false, groupIds: [], clientIds: [COLE.uid] }, taraClients);
  eq(await rows(), ["Tara→Cole: Block"], "1: Tara's program to Cole is in the database");
  eq(await viewOpens(TARA, toCole), [true], "1: straight after sending, View Program opens it");
  eq(await inbox(COLE), { toAccept: ["Block"], added: [], newOnCard: 1 }, "1: it's in Cole's TO ACCEPT, new on his Programs card");
  eq(await sent(TARA), [{ program: "Block", group: false, total: 1, accepted: 0 }], "1: one send on Tara's SENT");
  await on(COLE, async () => COLE.app.acceptSharedProgramBatch(batchKeyOf(await firstReceived(COLE, "waiting"))));
  eq(await inbox(COLE), { toAccept: [], added: ["Block"], newOnCard: 0 }, "1: accepted, it's under ADDED and new no longer");
  eq(await myPrograms(COLE), ["Cole's Block", "Block"], "1: and a copy of it is in Cole's programs");
  eq(await sent(TARA), [{ program: "Block", group: false, total: 1, accepted: 1 }], "1: Tara sees him take it");
  await on(COLE, async () => COLE.app.dismissSharedBatch(COLE.app.dismissKeyOf(await firstReceived(COLE, "added"))));
  eq(await inbox(COLE), { toAccept: [], added: [], newOnCard: 0 }, "1: removed from his list");
  eq(await myPrograms(COLE), ["Cole's Block", "Block"], "1: his copy stays");

  // ── 2. Cole → Tara, straight ──
  await resetWorld();
  await send(COLE, COLES, { all: false, groupIds: [], clientIds: [TARA.uid] }, [TARA.uid]);
  eq(await inbox(TARA), { toAccept: ["Cole's Block"], added: [], newOnCard: 1 }, "2: Cole's program is in Tara's TO ACCEPT");
  eq(await sent(TARA), [], "2: and not on her SENT");
  eq(await sent(COLE), [{ program: "Cole's Block", group: false, total: 1, accepted: 0 }], "2: it's on Cole's SENT");

  // ── 3. Tara picks the group in Send a Program ──
  await resetWorld();
  await send(TARA, BLOCK, { all: false, groupIds: [GROUP], clientIds: [] }, taraClients, groupBut(TARA));
  eq(await rows(), ["Tara→Cara (group): Block", "Tara→Cody (group): Block", "Tara→Cole (group): Block"],
    "3: everyone in the group gets a row tagged with it");
  eq(await inbox(COLE), { toAccept: ["Block"], added: [], newOnCard: 1 }, "3: Cole, a trainer in it, has it in TO ACCEPT");
  eq(await gymViews(CARA), { programsPage: ["Block"], groupPage: ["Block"] }, "3: Cara has it on her Programs page and the group's page");
  eq(await sent(TARA), [{ program: "Block", group: true, total: 3, accepted: 0 }], "3: one send to the group on Tara's SENT");

  // ── 4. The group, and Cara one by one too ──
  await resetWorld();
  const justSent = await send(TARA, BLOCK, { all: false, groupIds: [GROUP], clientIds: [CARA.uid] }, taraClients, groupBut(TARA));
  eq(await rows(), ["Tara→Cara (group): Block", "Tara→Cody (group): Block", "Tara→Cole (group): Block"],
    "4: Cara, picked one by one and in the group picked, gets it once, through the group, as the rest of it does");
  eq(await gymViews(CARA), { programsPage: ["Block"], groupPage: ["Block"] }, "4: on Cara's own Programs page and the group's");
  eq(await groupProgramsOf(TARA), [["Block", 3]], "4: on the group's Group Programs for Tara, sent to all three");
  eq(await viewOpens(TARA, justSent), [true], "4: straight after sending, View Program opens the group's send");

  // ── 4b. As reported: Cole, in Tara's group, picks only Tara ──
  await resetWorld();
  await send(COLE, COLES, { all: false, groupIds: [], clientIds: [TARA.uid] }, [TARA.uid], groupBut(COLE));
  eq(await rows(), ["Cole→Tara: Cole's Block"], "4b: Tara alone, straight to her, though they share a group");
  eq(await receivedThrough(TARA), [["Cole's Block", null]], "4b: in Tara's TO ACCEPT as from Cole, through no group");
  eq(await groupPageOf(TARA), [], "4b: and nothing on the group's page");

  // ── 4c. Cole picks Tara and the group they share ──
  await resetWorld();
  await send(COLE, COLES, { all: false, groupIds: [GROUP], clientIds: [TARA.uid] }, [TARA.uid], groupBut(COLE));
  eq(await rows(), ["Cole→Cara (group): Cole's Block", "Cole→Cody (group): Cole's Block", "Cole→Tara (group): Cole's Block"],
    "4c: Tara, picked one by one and in the group picked, gets the group's copy, as the rest of it does");
  eq(await receivedThrough(TARA), [["Cole's Block", GROUP]], "4c: Tara's comes through the group");

  // ── 4d. As reported (2026-11-12): everyone in the group one by one, and the group ──
  await resetWorld();
  await send(TARA, BLOCK, { all: false, groupIds: [GROUP], clientIds: [COLE.uid, CARA.uid, CODY.uid] }, taraClients, groupBut(TARA));
  eq(await rows(), ["Tara→Cara (group): Block", "Tara→Cody (group): Block", "Tara→Cole (group): Block"],
    "4d: everyone in the group gets it through it, once each");
  eq(await groupProgramsOf(TARA), [["Block", 3]], "4d: it's on the group's Group Programs for Tara, sent to all three");
  eq(await gymViews(CODY), { programsPage: ["Block"], groupPage: ["Block"] }, "4d: and on the group's page for Cody");
  eq(await sent(TARA), [{ program: "Block", group: true, total: 3, accepted: 0 }], "4d: one send to the group on Tara's SENT");

  // ── 5. Cole passes Tara's program on to the group ──
  await resetWorld();
  await send(TARA, BLOCK, { all: false, groupIds: [], clientIds: [COLE.uid] }, taraClients);
  await on(COLE, async () => COLE.app.acceptSharedProgramBatch(batchKeyOf(await firstReceived(COLE, "waiting"))));
  const copy = await on(COLE, async () => (await getJSON<SavedProgram[]>(PROGRAMS_KEY, [])).find(p => p.name === "Block"));
  if (!copy) throw new Error("5: Cole has no copy to pass on");
  await send(COLE, copy, { all: false, groupIds: [GROUP], clientIds: [] }, [TARA.uid], groupBut(COLE));
  eq(await rows(), ["Cole→Cara (group): Block", "Cole→Cody (group): Block", "Cole→Tara (group): Block", "Tara→Cole: Block"],
    "5: Cole's copy goes to everyone in the group but him");
  eq(await gymViews(CODY), { programsPage: ["Block"], groupPage: ["Block"] }, "5: Cody has it from Cole");

  // ── 6. Every client ──
  await resetWorld();
  await send(TARA, BLOCK, { all: true, groupIds: [], clientIds: [] }, [CARA.uid, CODY.uid]);
  eq(await rows(), ["Tara→Cara: Block", "Tara→Cody: Block"], "6: every client gets a row in the database");
  eq(await on(TARA, async () => getJSON<unknown[]>(SHARED_PROGRAMS_KEY, [])), [], "6: nothing is left on Tara's phone alone");

  // ── 7. Finished, then updated, then sent again ──
  const at = (weightKg: string): SavedProgram =>
    ({ ...BLOCK, workouts: { "0:Upper": [{ id: "e1", name: "Barbell Bench Press", sets: [{ type: "working", weightKg, reps: "5" }] }] } });
  const toCara: RecipientChoice = { all: false, groupIds: [], clientIds: [CARA.uid] };
  const caras = () => on(CARA, () => getJSON<SavedProgram[]>(PROGRAMS_KEY, []));
  const save = (list: SavedProgram[]) => on(CARA, () => setJSON(PROGRAMS_KEY, list));
  /** Cara's programs as she has them: where each is, and its bench. */
  const shelf = async () => (await caras()).map(p => [p.status, !!p.archivedAt, p.workouts["0:Upper"][0].sets[0].weightKg]);
  /** Her last copy, marked complete. */
  const finish = async (day: string) => {
    const list = await caras();
    await save(completeProgram(list, list[list.length - 1].id, day).programs);
    return (await caras())[list.length - 1];
  };
  const deleteCopy = async (p: SavedProgram) => {
    await save((await caras()).filter(x => x.id !== p.id));
    await on(CARA, () => CARA.app.tellSendersDeleted(p));
  };
  const taken = async () => (await sent(TARA)).map(b => b.accepted);

  CARA.programs = [];
  await resetWorld();
  const [first] = await send(TARA, at("100"), toCara, taraClients);
  const accept = () => on(CARA, () => CARA.app.acceptSharedProgramBatch(batchKeyOf(first)));
  const update = (weight: string) => on(TARA, () => TARA.app.updateSharedProgramBatch(batchKeyOf(first), {
    programSnapshot: at(weight), lastEditedAtISO: new Date().toISOString(), acceptedAtISO: undefined,
  }));
  eq([(await accept()).again, await shelf()], [false, [["created", false, "100"]]], "7: the first time, it's only added");
  const done1 = await finish("01 Dec 2026");
  await update("110");
  const second = await accept();
  const [was, now] = await caras();
  eq([second.again, was, now.id === second.programId, now.id !== done1.id, now.status, now.completedDate, now.shareOrigin, await shelf()],
    [true, done1, true, true, "created", undefined, done1.shareOrigin, [["completed", false, "100"], ["created", false, "110"]]],
    "7: updated once she's finished it, a new copy to start, and the finished one exactly as it was");
  await update("115");
  eq([await accept(), await shelf()], [{ programId: second.programId, again: false }, [["completed", false, "100"], ["created", false, "115"]]],
    "7: the next update goes into that one");
  const done2 = await finish("05 Dec 2026");
  await save(archiveProgram(await caras(), done2.id));
  // A restore clears the phone's own record of which send made which copy.
  CARA.store.delete("@avenas/pt/cloud_share_meta");
  const opens = (await on(CARA, () => CARA.app.loadSharedPrograms())).map(s => s.acceptedProgramId);
  eq(opens, [done2.id], "7: only finished ones here, the send's View opens the one finished last again after a restore");
  const [sentAgain] = await send(TARA, at("120"), toCara, taraClients);
  const third = await on(CARA, () => CARA.app.acceptSharedProgram(sentAgain.id));
  eq([third.again, await shelf()], [true, [["completed", false, "100"], ["completed", true, "115"], ["created", false, "120"]]],
    "7: sent again and taken on its page, a third, the one she'd archived still in the archive");
  await deleteCopy(done1);
  await deleteCopy(done2);
  eq([await taken(), await shelf()], [[1, 1], [["created", false, "120"]]], "7: the finished ones cleared away, Tara still reads both sends accepted");
  await deleteCopy((await caras())[0]);
  eq(await taken(), [0, 0], "7: and neither, once the one she was to do has gone too");

  // ── 8. Tara moves Cara's days in an update ──
  const DAYS = withDays({ ...BLOCK, id: "program_days", name: "Days" }, ["Upper", "Lower", "Rest"], ["dU", "dL", "dR"]);
  const moves: [string, SavedProgram, string[]][] = [
    ["two days swapped", withDays(DAYS, ["Lower", "Upper", "Rest"], ["dL", "dU", "dR"]), ["Lower: Lower", "Upper: Upper"]],
    ["a day put in front", withDays(DAYS, ["Push", "Upper", "Lower", "Rest"], ["dP", "dU", "dL", "dR"]), ["Push: ", "Upper: Upper", "Lower: Lower"]],
    ["a day taken out", withDays(DAYS, ["Lower", "Rest"], ["dL", "dR"]), ["Lower: Lower"]],
  ];
  for (const [what, moved, expected] of moves) {
    await resetWorld();
    const [sentDays] = await send(TARA, DAYS, { all: false, groupIds: [], clientIds: [CARA.uid] }, taraClients);
    const copyId = (await on(CARA, () => CARA.app.acceptSharedProgram(sentDays.id))).programId!;
    await logEachDay(CARA, copyId);
    eq(await sessionsByDay(CARA, copyId), ["Upper: Upper", "Lower: Lower"], `8 (${what}): each session on its day before`);
    await on(TARA, () => TARA.app.updateSharedProgramBatch(batchKeyOf(sentDays), {
      programSnapshot: moved, programName: moved.name, lastEditedAtISO: new Date().toISOString(), acceptedAtISO: undefined,
    }));
    const again = await on(CARA, () => CARA.app.acceptSharedProgram(sentDays.id));
    eq(again.programId, copyId, `8 (${what}): the update goes into her copy`);
    eq(await sessionsByDay(CARA, copyId), expected, `8 (${what}): every session still on its day`);
  }

  eq(warnings, [], "no phone logged a swallowed error");
  await closeWorld();
  console.log(`${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main().catch(e => { console.error(e); process.exitCode = 1; });
