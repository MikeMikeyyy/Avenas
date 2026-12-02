// utils/rosterPlace.ts
//
// Which of a trainer's lists one connection belongs in (utils/roster.ts, the
// single source of "who am I connected to, and in what role"), on its own and
// pure, so what isn't a screen (a chat's Send a Program, utils/chatPrograms.ts,
// and its checks) asks it the same way without loading the server's client.

import type { ConnectionRole } from "../lib/connectionRoles";
import type { AccountType } from "../contexts/AccountTypeContext";

/** Which lists a connection belongs in, for a TRAINER viewing it. */
export function placeConnection(accountType: AccountType, role: ConnectionRole | undefined): { trainer: boolean; client: boolean } {
  if (accountType === "pt") {
    return { trainer: role !== "client", client: role === "client" || role === "both" };
  }
  // A gym account filed "trainer" is a former trainer switched to a gym account
  // whose note is still waiting on my choice (migration 0041): in neither list
  // until I keep them as a client or remove them.
  return { trainer: false, client: role !== "trainer" };
}
