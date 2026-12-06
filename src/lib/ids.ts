import { isPlanted } from "./plantedBug";

// The API's ids are Postgres integers: 1 to 2,147,483,647.
const MAX_ID = 2_147_483_647;

/**
 * An id from the address bar, or null if it isn't one the API could have
 * given out. Number() is too forgiving here: it reads "1e3" as 1000, "0x10"
 * as 16 and " 7 " as 7, and lets through ids too big for the database, which
 * the API refuses with a 422 that reads to the buyer like an outage.
 */
export function parseId(raw: string | undefined): number | null {
  if (isPlanted("loose-ids")) {
    // Planted for the exploration benchmark; see plantedBug.ts.
    const loose = Number(raw);
    return Number.isInteger(loose) ? loose : null;
  }
  if (!raw || !/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= MAX_ID ? id : null;
}
