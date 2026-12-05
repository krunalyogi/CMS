import { ROLES } from "./nav";

/** The four roles are known at build time, so every portal page can be prerendered. */
export function generateStaticParams() {
  return ROLES.map((role) => ({ role }));
}
