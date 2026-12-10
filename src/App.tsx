import { useCallback, useEffect, useState } from "react";
import {
  Clock3,
  CalendarDays,
  UserRound,
  CalendarDays as CalendarDaysIcon,
  Plus,
  ArrowLeft,
} from "lucide-react";
import type { PersonSchedule } from "./types";
import { loadAllPersons } from "./data/index";
import { parsePersonCSV } from "./utils/csvParser";
import { fetchTimetableBySlug } from "./utils/api";
import { getTodayName, getTomorrowName } from "./utils/scheduleHelpers";
import Header from "./components/Header";
import CurrentPeriod from "./components/CurrentPeriod";
import NextPeriod from "./components/NextPeriod";
import DayView from "./components/DayView";
import PersonTimetable from "./components/PersonTimetable";
import NewTimetablePage from "./components/NewTimetablePage";

type Tab = "now" | "day" | "person";

function getInitialTab(): Tab {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    if (tabParam === "now" || tabParam === "day" || tabParam === "person") {
      return tabParam;
    }
    if (params.has("person") || params.has("view")) {
      return "person";
    }
    if (window.innerWidth <= 768) {
      return "person";
    }
  }
  return "now";
}

function getSharedSlug(pathname: string): string | null {
  const match = pathname.match(/^\/t\/([a-zA-Z0-9_-]+)\/?$/);
  return match ? match[1].toLowerCase() : null;
}

function isNewRoute(pathname: string): boolean {
  return pathname === "/new" || pathname === "/new/";
}

interface LoadedTimetableState {
  key: string;
  persons: PersonSchedule[];
  title: string;
  owner: string | null;
  notFound: boolean;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.pathname : "/",
  );
  const [loaded, setLoaded] = useState<LoadedTimetableState>({
    key: "",
    persons: [],
    title: "Sibaq Team",
    owner: null,
    notFound: false,
  });
  const [tab, setTab] = useState<Tab>(getInitialTab);

  const [dayTabMode, setDayTabMode] = useState<"today" | "tomorrow" | "custom">(
    "today",
  );
  const [customDate, setCustomDate] = useState("");

  const navigate = useCallback((path: string) => {
    if (typeof window === "undefined") return;
    if (window.location.pathname + window.location.search === path) return;
    window.history.pushState(null, "", path);
    setPathname(new URL(path, window.location.origin).pathname);
    setTab(getInitialTab());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
      setTab(getInitialTab());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const sharedSlug = getSharedSlug(pathname);
  const onNewPage = isNewRoute(pathname);
  const targetKey = sharedSlug ? `t:${sharedSlug}` : "default";
  const loading = !onNewPage && loaded.key !== targetKey;
  const persons = loading ? [] : loaded.persons;
  const notFound = !loading && loaded.notFound;
  const collectionTitle = loading ? "Timetable" : loaded.title;
  const collectionOwner = loading ? null : loaded.owner;

  useEffect(() => {
    if (onNewPage) {
      document.title = "Create Timetable — Timetable";
      return;
    }

    let cancelled = false;

    if (sharedSlug) {
      fetchTimetableBySlug(sharedSlug)
        .then(async (tt) => {
          if (cancelled) return;
          const parsed = await Promise.all(
            tt.persons.map((p) => parsePersonCSV(p.name, p.csv)),
          );
          if (cancelled) return;
          document.title = `${tt.title} — Timetable`;
          setLoaded({
            key: `t:${sharedSlug}`,
            persons: parsed,
            title: tt.title,
            owner: tt.ownerUsername,
            notFound: false,
          });
        })
        .catch(() => {
          if (cancelled) return;
          document.title = "Timetable Not Found";
          setLoaded({
            key: `t:${sharedSlug}`,
            persons: [],
            title: "Timetable",
            owner: null,
            notFound: true,
          });
        });
    } else {
      document.title = "Sibaq Team's Timetable";
      loadAllPersons().then((allPersons) => {
        if (cancelled) return;
        setLoaded({
          key: "default",
          persons: allPersons,
          title: "Sibaq Team",
          owner: null,
          notFound: false,
        });
      });
    }

    return () => {
      cancelled = true;
    };
  }, [onNewPage, sharedSlug]);

  if (onNewPage) {
    return <NewTimetablePage onNavigate={navigate} />;
  }

  const handleTabChange = (newTab: Tab) => {
    setTab(newTab);
    const params = new URLSearchParams(window.location.search);
    params.set("tab", newTab);
    if (newTab !== "person") {
      params.delete("person");
      params.delete("view");
      params.delete("day");
      params.delete("date");
    }
    const search = params.toString();
    const newUrl = search
      ? `${window.location.pathname}?${search}`
      : window.location.pathname;
    window.history.replaceState(null, "", newUrl);
  };

  const today = getTodayName();
  const tomorrow = getTomorrowName();

  let displayDayName = dayTabMode === "today" ? today : tomorrow;
  if (dayTabMode === "custom" && customDate) {
    const dt = new Date(customDate);
    const days = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ] as const;
    displayDayName = days[dt.getDay()];
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "now", label: "Now" },
    { id: "day", label: "Day" },
    { id: "person", label: "Person" },
  ];

  const tabIcons: Record<Tab, React.ReactNode> = {
    now: <Clock3 className="h-4 w-4" />,
    day: <CalendarDays className="h-4 w-4" />,
    person: <UserRound className="h-4 w-4" />,
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#030712] text-gray-100">
      {/* Background Ambience */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-28 -left-24 h-72 w-72 rounded-full bg-cyan-500/20 blur-[100px]" />
        <div className="absolute top-24 right-0 h-80 w-80 rounded-full bg-indigo-500/20 blur-[100px]" />
      </div>

      <Header
        title={notFound ? "Timetable" : collectionTitle}
        subtitle={
          notFound
            ? "Not Found"
            : collectionOwner
              ? `${today} • by @${collectionOwner}`
              : `${today} • Timetable`
        }
        onNavigate={navigate}
      />

      {notFound ? (
        <main className="relative z-10 mx-auto max-w-xl px-4 py-16">
          <div className="rounded-3xl border border-white/10 bg-[#0B1121]/80 p-8 text-center shadow-2xl backdrop-blur-xl space-y-4">
            <h2 className="text-xl font-bold text-white">
              Timetable Not Found
            </h2>
            <p className="text-sm text-gray-400">
              No timetable collection exists at{" "}
              <code className="text-cyan-300">/t/{sharedSlug}</code>.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate("/")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-gray-200 hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Home
              </button>
              <button
                type="button"
                onClick={() => navigate("/new")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Timetable
              </button>
            </div>
          </div>
        </main>
      ) : (
        <>
          {/* Timetable Sub-tab Bar */}
          <div className="sticky top-18 z-20 border-b border-white/5 bg-[#030712]/60 px-4 py-3 backdrop-blur-xl">
            <div className="mx-auto flex max-w-5xl gap-2 rounded-2xl bg-white/5 border border-white/10 p-1.5 backdrop-blur-md overflow-x-auto no-scrollbar">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleTabChange(t.id)}
                  className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all duration-300 min-w-max cursor-pointer ${
                    tab === t.id
                      ? "bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10"
                      : "text-gray-400 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {tabIcons[t.id]}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Timetable Content */}
          <main className="relative z-10 mx-auto max-w-5xl space-y-4 px-4 py-5 sm:py-6">
            {loading && (
              <p className="mt-16 text-center text-sm text-gray-400">
                Loading schedules...
              </p>
            )}

            {!loading && persons.length > 0 && (
              <>
                {tab === "now" && (
                  <>
                    <CurrentPeriod persons={persons} />
                    <NextPeriod persons={persons} />
                  </>
                )}
                {tab === "day" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-1 rounded-full bg-black/40 border border-white/5 p-1 backdrop-blur-md max-w-fit overflow-hidden">
                      <button
                        onClick={() => setDayTabMode("today")}
                        className={`text-sm font-semibold py-1.5 px-4 rounded-full transition-all duration-300 cursor-pointer ${
                          dayTabMode === "today"
                            ? "bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10"
                            : "text-gray-400 hover:text-white hover:bg-white/5"
                        }`}
                      >
                        Today
                      </button>
                      <button
                        onClick={() => setDayTabMode("tomorrow")}
                        className={`text-sm font-semibold py-1.5 px-4 rounded-full transition-all duration-300 cursor-pointer ${
                          dayTabMode === "tomorrow"
                            ? "bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10"
                            : "text-gray-400 hover:text-white hover:bg-white/5"
                        }`}
                      >
                        Tomorrow
                      </button>
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <CalendarDaysIcon className="h-4 w-4 text-cyan-400" />
                        </div>
                        <input
                          type="date"
                          value={customDate}
                          onChange={(e) => {
                            setDayTabMode("custom");
                            setCustomDate(e.target.value);
                          }}
                          className={`h-full pl-9 pr-4 py-1.5 bg-transparent text-sm font-semibold rounded-full transition-all duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
                            dayTabMode === "custom"
                              ? "bg-white/10 text-white shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10"
                              : "text-gray-400 hover:text-white hover:bg-white/5"
                          }`}
                          style={{ colorScheme: "dark" }}
                        />
                      </div>
                    </div>
                    <DayView
                      persons={persons}
                      day={displayDayName}
                      label={`${displayDayName}'s Schedule`}
                    />
                  </div>
                )}
                {tab === "person" && (
                  <PersonTimetable
                    key={sharedSlug || "default"}
                    persons={persons}
                  />
                )}
              </>
            )}
          </main>
        </>
      )}
    </div>
  );
}
