import Papa from "papaparse";
import type { PersonSchedule, Period } from "../types";

const DAY_CANONICAL: Record<string, string> = {
  sunday: "Sunday",
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
};

export const SAMPLE_CSV = `Day/Period,Period 1,Period 2,Period 3,Period 4,Period 5,Period 6,Period 7,Period 8
Saturday,"Data Structures (Dr. Ali) @ LT-01","","Algorithms (Prof. Sara) @ LT-04","","","Database Systems (Dr. Omar) @ LT-02","",""
Sunday,"","Algorithms (Prof. Sara) @ LT-04","","Operating Systems (Prof. Zayd) @ LT-03","","","",""
Monday,"Database Systems (Dr. Omar) @ LT-02","","","","Data Structures (Dr. Ali) @ LT-01","","",""
Tuesday,"","","Operating Systems (Prof. Zayd) @ LT-03","","","","",""
Wednesday,"","Data Structures (Dr. Ali) @ LT-01","Database Systems (Dr. Omar) @ LT-02","","","","",""
Thursday,"Operating Systems (Prof. Zayd) @ LT-03","","","Algorithms (Prof. Sara) @ LT-04","","","",""
`;

export interface CsvValidation {
  valid: boolean;
  error?: string;
  dayCount: number;
  periodCount: number;
  classCount: number;
}

export function validatePersonCSV(csvText: string): CsvValidation {
  if (!csvText.trim()) {
    return {
      valid: false,
      error: "CSV is empty. Upload or paste a CSV file.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const result = Papa.parse<string[]>(csvText.trim(), { skipEmptyLines: true });
  if (result.errors.length > 0 && result.data.length === 0) {
    return {
      valid: false,
      error: `Parse error: ${result.errors[0].message}`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const rows = result.data;
  if (rows.length < 2) {
    return {
      valid: false,
      error: "CSV needs a header row (Day/Period,Period 1,...) and at least one day row.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const headers = rows[0].map((h) => (h ?? "").trim());
  if (headers.length < 2 || headers[0].toLowerCase() !== "day/period") {
    return {
      valid: false,
      error: `First column header must be "Day/Period" (found "${headers[0] || "empty"}").`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const periodHeaders = headers.slice(1);
  const badHeader = periodHeaders.find(
    (h, idx) => !/^period\s*\d+$/i.test(h) && h !== String(idx + 1),
  );
  if (badHeader !== undefined) {
    return {
      valid: false,
      error: `Columns must be "Period 1", "Period 2", ... (found "${badHeader}").`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  let dayCount = 0;
  let classCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const dayRaw = (row[0] ?? "").trim();
    if (!dayRaw) continue;

    if (!DAY_CANONICAL[dayRaw.toLowerCase()]) {
      return {
        valid: false,
        error: `Invalid day "${dayRaw}" on row ${r + 1}. Expected Saturday–Friday.`,
        dayCount: 0,
        periodCount: 0,
        classCount: 0,
      };
    }

    dayCount++;
    for (let c = 1; c < headers.length; c++) {
      if ((row[c] ?? "").trim()) {
        classCount++;
      }
    }
  }

  if (dayCount === 0) {
    return {
      valid: false,
      error: "No valid day rows found in CSV.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  return {
    valid: true,
    dayCount,
    periodCount: periodHeaders.length,
    classCount,
  };
}

// Parses a cell like "Subject Name (Teacher Name) @ ROOM-01"
function parseCell(cell: string): Period {
  const trimmed = cell.trim();
  if (!trimmed) return { subject: null, teacher: null, room: null };

  const roomMatch = trimmed.match(/@\s*(.+)$/);
  const room = roomMatch ? roomMatch[1].trim() : null;

  const withoutRoom = roomMatch
    ? trimmed.slice(0, trimmed.lastIndexOf("@")).trim()
    : trimmed;

  const teacherMatch = withoutRoom.match(/\(([^)]+)\)\s*$/);
  const teacher = teacherMatch ? teacherMatch[1].trim() : null;

  const subject = teacherMatch
    ? withoutRoom.slice(0, withoutRoom.lastIndexOf("(")).trim()
    : withoutRoom;

  return { subject: subject || null, teacher, room };
}

export async function parsePersonCSV(
  name: string,
  csvText: string,
): Promise<PersonSchedule> {
  const result = Papa.parse<string[]>(csvText, { skipEmptyLines: true });
  const rows = result.data;
  if (rows.length === 0) {
    return { name, schedule: {} };
  }

  const headers = rows[0]; // ["Day/Period", "Period 1", ..., "Period 8"]
  const periodCount = headers.length - 1;

  const schedule: PersonSchedule["schedule"] = {};

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const dayRaw = (row[0] ?? "").trim();
    if (!dayRaw) continue;
    const day = DAY_CANONICAL[dayRaw.toLowerCase()] || dayRaw;

    const daySchedule: { [period: number]: Period } = {};

    for (let p = 1; p <= periodCount; p++) {
      daySchedule[p] = parseCell(row[p] || "");
    }

    schedule[day] = daySchedule;
  }

  return { name, schedule };
}
