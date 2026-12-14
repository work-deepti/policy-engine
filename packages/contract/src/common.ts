// The one shared type the policy contract needs from One App's
// packages/contract/src/common.ts. One App's file has much more; this one
// stays small on purpose. Keep IsoDate the same as One App's.
import { z } from "zod";

export const IsoDate = z.iso.date();
