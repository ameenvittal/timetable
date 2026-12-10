export interface AuthUser {
  id: string;
  username: string;
}

export interface PersonCsvPayload {
  name: string;
  csv: string;
}

export interface TimetableSummary {
  id: string;
  title: string;
  slug: string;
  persons: PersonCsvPayload[];
  personCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedTimetable {
  title: string;
  slug: string;
  ownerUsername: string;
  persons: PersonCsvPayload[];
  updatedAt: string;
}

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchMe(): Promise<AuthUser | null> {
  const data = await apiRequest<{ user: AuthUser | null }>("/api/auth/me");
  return data.user;
}

export async function registerUser(
  username: string,
  password: string,
): Promise<AuthUser> {
  const data = await apiRequest<{ user: AuthUser }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function loginUser(
  username: string,
  password: string,
): Promise<AuthUser> {
  const data = await apiRequest<{ user: AuthUser }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await apiRequest<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
}

export async function fetchMyTimetables(): Promise<TimetableSummary[]> {
  const data = await apiRequest<{ timetables: TimetableSummary[] }>(
    "/api/timetables/mine",
  );
  return data.timetables;
}

export async function createTimetable(payload: {
  title: string;
  slug?: string;
  persons: PersonCsvPayload[];
}): Promise<TimetableSummary> {
  const data = await apiRequest<{ timetable: TimetableSummary }>(
    "/api/timetables",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return data.timetable;
}

export async function updateTimetable(
  currentSlug: string,
  payload: {
    title: string;
    slug?: string;
    persons: PersonCsvPayload[];
  },
): Promise<TimetableSummary> {
  const data = await apiRequest<{ timetable: TimetableSummary }>(
    `/api/timetables/${encodeURIComponent(currentSlug)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
  return data.timetable;
}

export async function deleteTimetable(slug: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(
    `/api/timetables/${encodeURIComponent(slug)}`,
    {
      method: "DELETE",
    },
  );
}

export async function fetchTimetableBySlug(
  slug: string,
): Promise<SharedTimetable> {
  const data = await apiRequest<{ timetable: SharedTimetable }>(
    `/api/timetables/${encodeURIComponent(slug)}`,
  );
  return data.timetable;
}
