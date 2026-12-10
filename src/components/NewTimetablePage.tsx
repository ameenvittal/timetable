import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react";
import Header from "./Header";
import {
  createTimetable,
  deleteTimetable,
  fetchMe,
  fetchMyTimetables,
  loginUser,
  logoutUser,
  registerUser,
  updateTimetable,
  type AuthUser,
  type TimetableSummary,
} from "../utils/api";
import { SAMPLE_CSV, validatePersonCSV } from "../utils/csvParser";

interface DraftPerson {
  id: string;
  name: string;
  csv: string;
  expanded: boolean;
}

interface Props {
  onNavigate: (path: string) => void;
}

function makeId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function nameFromFilename(filename: string): string {
  const base = filename.replace(/\.csv$/i, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Person";
  return base.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export default function NewTimetablePage({ onNavigate }: Props) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Collections list
  const [collections, setCollections] = useState<TimetableSummary[]>([]);
  const [loadingCollections, setLoadingCollections] = useState(false);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(
    null,
  );

  // Builder state
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [persons, setPersons] = useState<DraftPerson[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [builderError, setBuilderError] = useState("");
  const [saving, setSaving] = useState(false);

  // Published link banner & copy state
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [publishedTitle, setPublishedTitle] = useState<string>("");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const bulkFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchMe()
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadCollections = async () => {
    setLoadingCollections(true);
    try {
      const list = await fetchMyTimetables();
      setCollections(list);
    } catch {
      // Ignore if session expired
    } finally {
      setLoadingCollections(false);
    }
  };

  useEffect(() => {
    if (user) {
      void loadCollections();
    } else {
      setCollections([]);
    }
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthSubmitting(true);
    try {
      const loggedIn =
        authMode === "register"
          ? await registerUser(username, password)
          : await loginUser(username, password);
      setUser(loggedIn);
      setPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setPublishedSlug(null);
    setEditingSlug(null);
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched && !editingSlug) {
      setSlug(slugifyTitle(val));
    }
  };

  const handleFilesAdded = async (files: FileList | File[]) => {
    setBuilderError("");
    const fileArr = Array.from(files).filter(
      (f) => f.name.toLowerCase().endsWith(".csv") || f.type.includes("csv") || f.type === "text/plain",
    );
    if (fileArr.length === 0) {
      setBuilderError("Please select valid .csv files.");
      return;
    }

    const added: DraftPerson[] = [];
    for (const file of fileArr) {
      const text = await file.text();
      added.push({
        id: makeId(),
        name: nameFromFilename(file.name),
        csv: text.trim(),
        expanded: false,
      });
    }
    setPersons((prev) => [...prev, ...added]);
  };

  const handleSingleFileUpload = async (personId: string, file: File) => {
    const text = await file.text();
    const inferred = nameFromFilename(file.name);
    setPersons((prev) =>
      prev.map((p) =>
        p.id === personId
          ? {
              ...p,
              name: p.name.trim() ? p.name : inferred,
              csv: text.trim(),
            }
          : p,
      ),
    );
  };

  const addEmptyPerson = () => {
    setPersons((prev) => [
      ...prev,
      { id: makeId(), name: "", csv: "", expanded: true },
    ]);
  };

  const updatePerson = (id: string, patch: Partial<DraftPerson>) => {
    setPersons((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    );
  };

  const removePerson = (id: string) => {
    setPersons((prev) => prev.filter((p) => p.id !== id));
  };

  const downloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-person.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of persons) {
      const key = p.name.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, count]) => count > 1)
        .map(([k]) => k),
    );
  }, [persons]);

  const personValidations = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validatePersonCSV>>();
    for (const p of persons) {
      map.set(p.id, validatePersonCSV(p.csv));
    }
    return map;
  }, [persons]);

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError("");

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setBuilderError("Please enter a collection title.");
      return;
    }
    if (persons.length === 0) {
      setBuilderError("Please add at least one person and upload their CSV.");
      return;
    }

    for (let i = 0; i < persons.length; i++) {
      const p = persons[i];
      if (!p.name.trim()) {
        setBuilderError(`Person #${i + 1} is missing a name.`);
        return;
      }
      if (duplicateNames.has(p.name.trim().toLowerCase())) {
        setBuilderError(
          `Duplicate person name "${p.name.trim()}". Please use unique names.`,
        );
        return;
      }
      const v = personValidations.get(p.id);
      if (!v?.valid) {
        setBuilderError(`${p.name.trim()}: ${v?.error || "Invalid CSV"}`);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        slug: slug.trim() || undefined,
        persons: persons.map((p) => ({
          name: p.name.trim(),
          csv: p.csv.trim(),
        })),
      };

      const saved = editingSlug
        ? await updateTimetable(editingSlug, payload)
        : await createTimetable(payload);

      setPublishedSlug(saved.slug);
      setPublishedTitle(saved.title);
      setEditingSlug(null);
      setTitle("");
      setSlug("");
      setSlugTouched(false);
      setPersons([]);
      await loadCollections();
    } catch (err) {
      setBuilderError(
        err instanceof Error ? err.message : "Failed to save timetable.",
      );
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (col: TimetableSummary) => {
    setEditingSlug(col.slug);
    setTitle(col.title);
    setSlug(col.slug);
    setSlugTouched(true);
    setPersons(
      col.persons.map((p) => ({
        id: makeId(),
        name: p.name,
        csv: p.csv,
        expanded: false,
      })),
    );
    setBuilderError("");
    setPublishedSlug(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEditing = () => {
    setEditingSlug(null);
    setTitle("");
    setSlug("");
    setSlugTouched(false);
    setPersons([]);
    setBuilderError("");
  };

  const handleDelete = async (targetSlug: string) => {
    try {
      await deleteTimetable(targetSlug);
      setConfirmDeleteSlug(null);
      if (publishedSlug === targetSlug) setPublishedSlug(null);
      if (editingSlug === targetSlug) cancelEditing();
      await loadCollections();
    } catch (err) {
      setBuilderError(
        err instanceof Error ? err.message : "Failed to delete collection.",
      );
    }
  };

  const getShareUrl = (s: string) => {
    if (typeof window === "undefined") return `/t/${s}`;
    return `${window.location.origin}/t/${s}`;
  };

  const copyLink = async (s: string) => {
    const url = getShareUrl(s);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(s);
      setTimeout(() => setCopiedSlug((cur) => (cur === s ? null : cur)), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#030712] text-gray-100">
      {/* Background Ambience */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-28 -left-24 h-72 w-72 rounded-full bg-cyan-500/20 blur-[100px]" />
        <div className="absolute top-24 right-0 h-80 w-80 rounded-full bg-indigo-500/20 blur-[100px]" />
      </div>

      <Header
        title="Timetable Builder"
        subtitle="Create & Share Collection"
        onNavigate={onNavigate}
        showCreateButton={false}
      />

      <main className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-gray-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sibaq Timetable
          </button>

          {user && (
            <div className="flex items-center gap-2.5">
              <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
                @{user.username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-gray-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>

        {authLoading ? (
          <div className="rounded-3xl border border-white/10 bg-white/5 p-10 text-center text-sm text-gray-400 backdrop-blur-md">
            Checking session...
          </div>
        ) : !user ? (
          /* Auth Gate */
          <section className="mx-auto max-w-md rounded-3xl border border-white/10 bg-[#0B1121]/80 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white shadow-[0_0_20px_rgba(6,182,212,0.3)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-bold text-white">
                Create Your Timetable Link
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-gray-400">
                Create an account to upload CSV timetables for your group and get a shareable link.
              </p>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-black/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("register");
                  setAuthError("");
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  authMode === "register"
                    ? "bg-white/10 text-white border border-white/10"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                <UserPlus className="h-4 w-4" />
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthError("");
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                  authMode === "login"
                    ? "bg-white/10 text-white border border-white/10"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                <LogIn className="h-4 w-4" />
                Sign In
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-xs font-semibold uppercase tracking-wider text-gray-400"
                >
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. sibaq_admin"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold uppercase tracking-wider text-gray-400"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
                />
              </div>

              {authError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(6,182,212,0.3)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {authSubmitting
                  ? "Please wait..."
                  : authMode === "register"
                    ? "Create Account & Continue"
                    : "Sign In"}
              </button>
            </form>
          </section>
        ) : (
          /* Signed-In Builder & Dashboard */
          <>
            {publishedSlug && (
              <div className="rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-5 shadow-2xl backdrop-blur-md">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Timetable Ready!
                    </p>
                    <p className="mt-1 text-base font-semibold text-white">
                      {publishedTitle}
                    </p>
                    <p className="mt-0.5 break-all font-mono text-xs text-emerald-200/90">
                      {getShareUrl(publishedSlug)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => copyLink(publishedSlug)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 cursor-pointer"
                    >
                      {copiedSlug === publishedSlug ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Link
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/t/${publishedSlug}`)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Timetable
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Builder Form */}
            <form
              onSubmit={handleSaveCollection}
              className="rounded-3xl border border-white/10 bg-[#0B1121]/80 p-5 sm:p-6 shadow-2xl backdrop-blur-xl space-y-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {editingSlug
                      ? `Editing Collection`
                      : "New Timetable Collection"}
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-400">
                    Add each person and upload their schedule CSV in the standard format.
                  </p>
                </div>

                {editingSlug && (
                  <button
                    type="button"
                    onClick={cancelEditing}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-gray-300 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              {/* Title + Slug */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="collection-title"
                    className="block text-xs font-semibold uppercase tracking-wider text-gray-400"
                  >
                    Collection Name
                  </label>
                  <input
                    id="collection-title"
                    type="text"
                    required
                    maxLength={80}
                    value={title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="e.g. CS Dept / Batch 2026"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-cyan-500/50 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
                  />
                </div>

                <div>
                  <label
                    htmlFor="collection-slug"
                    className="block text-xs font-semibold uppercase tracking-wider text-gray-400"
                  >
                    Custom Link Slug (Optional)
                  </label>
                  <div className="mt-1.5 flex items-center rounded-xl border border-white/10 bg-black/40 px-3 focus-within:border-cyan-500/50 focus-within:ring-2 focus-within:ring-cyan-500/30">
                    <span className="text-xs text-gray-500 select-none mr-1">
                      /t/
                    </span>
                    <input
                      id="collection-slug"
                      type="text"
                      maxLength={48}
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9-]+/g, "-"),
                        );
                      }}
                      placeholder="auto-generated"
                      className="w-full bg-transparent py-2.5 text-sm text-cyan-300 placeholder-gray-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* CSV Format Box */}
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-cyan-300">
                    <FileSpreadsheet className="h-4 w-4" />
                    Required CSV Format
                  </div>
                  <button
                    type="button"
                    onClick={downloadSampleCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Sample CSV
                  </button>
                </div>
                <p className="text-xs text-gray-300 leading-relaxed">
                  Header row:{" "}
                  <code className="rounded bg-black/50 px-1.5 py-0.5 text-cyan-300">
                    Day/Period,Period 1,Period 2,...,Period 8
                  </code>
                  <br />
                  Rows: <code className="text-gray-200">Saturday</code> through{" "}
                  <code className="text-gray-200">Friday</code>. Cell format:{" "}
                  <code className="rounded bg-black/50 px-1.5 py-0.5 text-cyan-300">
                    Subject (Teacher) @ ROOM-01
                  </code>{" "}
                  (leave blank for free periods).
                </p>
              </div>

              {/* Bulk Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files.length > 0) {
                    void handleFilesAdded(e.dataTransfer.files);
                  }
                }}
                onClick={() => bulkFileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-6 text-center transition cursor-pointer ${
                  isDragging
                    ? "border-cyan-400 bg-cyan-500/10"
                    : "border-white/15 bg-black/25 hover:border-cyan-500/40 hover:bg-white/5"
                }`}
              >
                <input
                  ref={bulkFileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleFilesAdded(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
                <Upload className="mx-auto h-7 w-7 text-cyan-400" />
                <p className="mt-2 text-sm font-semibold text-white">
                  Drop person CSV files here, or click to upload
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  Select multiple files at once (e.g. <span className="text-gray-300">ameen.csv</span>,{" "}
                  <span className="text-gray-300">hashim.csv</span>) — filenames become person names.
                </p>
              </div>

              {/* Persons List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    <Users className="h-4 w-4 text-cyan-400" />
                    Persons ({persons.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addEmptyPerson}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-gray-200 transition hover:bg-white/10 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-cyan-400" />
                    Add Person Manually
                  </button>
                </div>

                {persons.length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-black/20 p-5 text-center text-xs text-gray-500">
                    No persons added yet. Upload CSV files above or click "Add Person Manually".
                  </div>
                ) : (
                  <div className="space-y-3">
                    {persons.map((person, idx) => {
                      const validation = personValidations.get(person.id);
                      const isDup =
                        person.name.trim() !== "" &&
                        duplicateNames.has(person.name.trim().toLowerCase());
                      const isValid = Boolean(validation?.valid) && !isDup;

                      return (
                        <div
                          key={person.id}
                          className="rounded-2xl border border-white/10 bg-white/5 p-3.5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-gray-300">
                              {idx + 1}
                            </span>

                            <input
                              type="text"
                              value={person.name}
                              onChange={(e) =>
                                updatePerson(person.id, { name: e.target.value })
                              }
                              placeholder="Person name (e.g. Ameen)"
                              className="min-w-[160px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:border-cyan-500/50 focus:outline-none"
                            />

                            {/* Upload/Replace CSV button */}
                            <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:border-cyan-500/40 hover:text-white cursor-pointer">
                              <Upload className="h-3.5 w-3.5 text-cyan-400" />
                              {person.csv ? "Replace CSV" : "Upload CSV"}
                              <input
                                type="file"
                                accept=".csv,text/csv"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    void handleSingleFileUpload(person.id, f);
                                    e.target.value = "";
                                  }
                                }}
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() =>
                                updatePerson(person.id, {
                                  expanded: !person.expanded,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs font-semibold text-gray-300 hover:bg-white/10 cursor-pointer"
                            >
                              {person.expanded ? (
                                <>
                                  Hide CSV <ChevronUp className="h-3.5 w-3.5" />
                                </>
                              ) : (
                                <>
                                  Edit CSV{" "}
                                  <ChevronDown className="h-3.5 w-3.5" />
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => removePerson(person.id)}
                              aria-label={`Remove ${person.name || "person"}`}
                              className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {/* Status line */}
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {isDup ? (
                              <span className="inline-flex items-center gap-1 text-rose-300">
                                <AlertCircle className="h-3.5 w-3.5" />
                                Duplicate person name
                              </span>
                            ) : isValid && validation ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Valid CSV • {validation.dayCount} days •{" "}
                                {validation.classCount} classes
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-300">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                {validation?.error || "CSV required"}
                              </span>
                            )}
                          </div>

                          {person.expanded && (
                            <textarea
                              rows={6}
                              value={person.csv}
                              onChange={(e) =>
                                updatePerson(person.id, { csv: e.target.value })
                              }
                              placeholder={SAMPLE_CSV}
                              className="w-full rounded-xl border border-white/10 bg-black/60 p-3 font-mono text-xs text-gray-200 placeholder-gray-600 focus:border-cyan-500/50 focus:outline-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {builderError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{builderError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-600 py-3 text-sm font-bold text-white shadow-[0_0_24px_rgba(6,182,212,0.3)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? "Saving to MongoDB..."
                  : editingSlug
                    ? "Save Changes & Update Link"
                    : "Publish Timetable & Get Link"}
              </button>
            </form>

            {/* Saved Collections List */}
            <section className="rounded-3xl border border-white/10 bg-[#0B1121]/80 p-5 sm:p-6 shadow-2xl backdrop-blur-xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-white">
                  <Link2 className="h-4 w-4 text-cyan-400" />
                  Your Timetable Collections
                </h2>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-gray-300">
                  {collections.length}
                </span>
              </div>

              {loadingCollections ? (
                <p className="text-xs text-gray-400">Loading your timetables...</p>
              ) : collections.length === 0 ? (
                <p className="text-xs text-gray-500">
                  You haven&apos;t created any timetable collections yet. Use the form above to create your first one!
                </p>
              ) : (
                <div className="space-y-3">
                  {collections.map((col) => (
                    <div
                      key={col.id}
                      className="rounded-2xl border border-white/10 bg-white/5 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-white truncate">
                            {col.title}
                          </h3>
                          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">
                            {col.personCount}{" "}
                            {col.personCount === 1 ? "person" : "persons"}
                          </span>
                        </div>

                        <p className="truncate font-mono text-xs text-gray-400">
                          /t/{col.slug}
                        </p>

                        <div className="flex flex-wrap gap-1 pt-1">
                          {col.persons.slice(0, 6).map((p) => (
                            <span
                              key={p.name}
                              className="rounded-md bg-black/40 border border-white/5 px-2 py-0.5 text-[11px] text-gray-300"
                            >
                              {p.name}
                            </span>
                          ))}
                          {col.persons.length > 6 && (
                            <span className="text-[11px] text-gray-500 px-1">
                              +{col.persons.length - 6} more
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyLink(col.slug)}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-gray-200 hover:bg-white/10 cursor-pointer"
                        >
                          {copiedSlug === col.slug ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onNavigate(`/t/${col.slug}`)}
                          className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/30 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </button>

                        <button
                          type="button"
                          onClick={() => startEditing(col)}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-gray-200 hover:bg-white/10 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>

                        {confirmDeleteSlug === col.slug ? (
                          <button
                            type="button"
                            onClick={() => void handleDelete(col.slug)}
                            className="rounded-xl bg-rose-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSlug(col.slug)}
                            aria-label={`Delete ${col.title}`}
                            className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
