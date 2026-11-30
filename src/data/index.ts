// To add a new person: import their CSV and add to this array.

import ameenCSV from "./persons/ameen.csv?raw";
import hashimCSV from "./persons/hashim.csv?raw";
import shaheerCSV from "./persons/shaheer.csv?raw";
import shahimCSV from "./persons/shahim.csv?raw";
import swadiqCSV from "./persons/swadiq.csv?raw";
import zaidCSV from "./persons/zaid.csv?raw";

import { parsePersonCSV } from "../utils/csvParser";
import type { PersonSchedule } from "../types";

const rawFiles: { name: string; csv: string }[] = [
  { name: "Ameen", csv: ameenCSV },
  { name: "Hashim", csv: hashimCSV },
  { name: "Shaheer", csv: shaheerCSV },
  { name: "Shahim", csv: shahimCSV },
  { name: "Swadiq", csv: swadiqCSV },
  { name: "Zaid", csv: zaidCSV },
];

export async function loadAllPersons(): Promise<PersonSchedule[]> {
  return Promise.all(
    rawFiles.map(({ name, csv }) => parsePersonCSV(name, csv)),
  );
}
