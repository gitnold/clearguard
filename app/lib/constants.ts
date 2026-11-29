/**
 * Devnet policy vault deployed 2026-11-29. This address is public; no secrets
 * live in this module.
 */
export const CLEAR_GUARD_PROGRAM_ID =
  process.env.NEXT_PUBLIC_CLEAR_GUARD_PROGRAM_ID ??
  process.env.PROGRAM_ID ??
  "9p76d8FbQMSfsRid1NUokJEbTAwWfon55SbsA8QZhGGK";

/** Edit distance is intentionally tiny: only well-known hosts belong here. */
export const SITE_EDIT_DISTANCE_LIMIT = 2;
