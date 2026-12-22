// The company the console opens with. A private one (company.local.ts, which
// git ignores) wins over the neutral stand-in, so real names stay out of the repo.
import { COMPANY as example } from "./company.example.ts";
import type { Company } from "./world.ts";

const local = import.meta.glob<{ COMPANY: Company }>("./company.local.ts", { eager: true });
export const COMPANY: Company = Object.values(local)[0]?.COMPANY ?? example;
