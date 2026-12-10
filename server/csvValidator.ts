import Papa from "papaparse";

const VALID_DAYS = new Set([
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
]);

export interface CsvValidationResult {
  valid: boolean;
  error?: string;
  dayCount: number;
  periodCount: number;
  classCount: number;
}

export function validatePersonCsvFormat(csvText: string): CsvValidationResult {
  if (typeof csvText !== "string" || !csvText.trim()) {
    return {
      valid: false,
      error: "CSV content is empty.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  if (csvText.length > 150_000) {
    return {
      valid: false,
      error: "CSV file is too large (max 150KB per person).",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const parsed = Papa.parse<string[]>(csvText.trim(), { skipEmptyLines: true });
  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return {
      valid: false,
      error: `CSV parse error: ${parsed.errors[0].message}`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const rows = parsed.data;
  if (rows.length < 2) {
    return {
      valid: false,
      error:
        "CSV must include a header row (Day/Period,Period 1,...) and at least one day row.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const headers = rows[0].map((h) => (h ?? "").trim());
  if (headers.length < 2) {
    return {
      valid: false,
      error: "Header row must contain Day/Period and at least Period 1.",
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  if (headers[0].toLowerCase() !== "day/period") {
    return {
      valid: false,
      error: `First column header must be "Day/Period" (found "${headers[0] || "empty"}").`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  const periodHeaders = headers.slice(1);
  const invalidPeriodHeader = periodHeaders.find(
    (h, idx) => !/^period\s*\d+$/i.test(h) && h !== String(idx + 1),
  );
  if (invalidPeriodHeader !== undefined) {
    return {
      valid: false,
      error: `Period column headers must follow "Period 1", "Period 2", ... (found "${invalidPeriodHeader}").`,
      dayCount: 0,
      periodCount: 0,
      classCount: 0,
    };
  }

  let dayCount = 0;
  let classCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const day = (row[0] ?? "").trim();
    if (!day) continue;

    if (!VALID_DAYS.has(day.toLowerCase())) {
      return {
        valid: false,
        error: `Invalid day name "${day}" on row ${r + 1}. Expected Saturday–Friday.`,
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
      error: "CSV contains no valid day rows.",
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
