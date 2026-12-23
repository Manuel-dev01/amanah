import { createCn } from "cn/engine";
import tables from "./cn-tables.mjs";

/**
 * Joins class names; later ones win over earlier ones they conflict with. The
 * tables are rewritten by every `next dev` and `next build` (see next.config).
 */
export const cn = createCn(tables);
