// The company the console opens with. A file of your own (company.local.ts,
// which git ignores) wins over it; company.example.ts is a neutral stand-in
// that the tests use.
import { COMPANY as msil } from "./company.msil.ts";
import type { Company } from "./world.ts";

const local = import.meta.glob<{ COMPANY: Company }>("./company.local.ts", { eager: true });
export const COMPANY: Company = Object.values(local)[0]?.COMPANY ?? msil;
