import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { getDb } from "./db.js";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  hashPassword,
  parseCookies,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "./auth.js";
import { validatePersonCsvFormat } from "./csvValidator.js";

interface UserDoc {
  _id: ObjectId;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: Date;
}

interface PersonCsvEntry {
  name: string;
  csv: string;
}

interface TimetableDoc {
  _id: ObjectId;
  ownerId: ObjectId;
  ownerUsername: string;
  title: string;
  slug: string;
  persons: PersonCsvEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const RESERVED_SLUGS = new Set([
  "new",
  "api",
  "t",
  "mine",
  "check-slug",
  "auth",
  "health",
  "admin",
]);

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === "string") {
      return JSON.parse(preParsed) as Record<string, unknown>;
    }
    if (typeof preParsed === "object") {
      return preParsed as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 2 * 1024 * 1024; // 2MB limit

  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function isSecureRequest(req: IncomingMessage): boolean {
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string") {
    return proto.split(",")[0].trim() === "https";
  }
  return process.env.NODE_ENV === "production";
}

function getSessionUser(req: IncomingMessage) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token);
}

function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

async function generateUniqueSlug(
  db: Awaited<ReturnType<typeof getDb>>,
  title: string,
): Promise<string> {
  let base = normalizeSlug(title);
  if (!base || RESERVED_SLUGS.has(base)) {
    base = "timetable";
  }

  const existingBase = await db
    .collection<TimetableDoc>("timetables")
    .findOne({ slug: base }, { projection: { _id: 1 } });

  if (!existingBase) return base;

  for (let i = 0; i < 10; i++) {
    const suffix = crypto.randomBytes(2).toString("hex");
    const candidate = `${base.slice(0, 42)}-${suffix}`;
    const exists = await db
      .collection<TimetableDoc>("timetables")
      .findOne({ slug: candidate }, { projection: { _id: 1 } });
    if (!exists) return candidate;
  }

  return `${base.slice(0, 36)}-${Date.now().toString(36)}`;
}

function validatePersonsPayload(rawPersons: unknown): {
  ok: true;
  persons: PersonCsvEntry[];
} | { ok: false; error: string } {
  if (!Array.isArray(rawPersons) || rawPersons.length === 0) {
    return {
      ok: false,
      error: "Please add at least one person with their CSV.",
    };
  }
  if (rawPersons.length > 60) {
    return {
      ok: false,
      error: "A timetable collection can have at most 60 persons.",
    };
  }

  const seenNames = new Set<string>();
  const persons: PersonCsvEntry[] = [];

  for (let i = 0; i < rawPersons.length; i++) {
    const item = rawPersons[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") {
      return { ok: false, error: `Invalid person entry at index ${i + 1}.` };
    }

    const name = typeof item.name === "string" ? item.name.trim() : "";
    const csv = typeof item.csv === "string" ? item.csv.trim() : "";

    if (!name || name.length > 60) {
      return {
        ok: false,
        error: `Person #${i + 1} must have a name (1–60 characters).`,
      };
    }

    const nameLower = name.toLowerCase();
    if (seenNames.has(nameLower)) {
      return {
        ok: false,
        error: `Duplicate person name "${name}". Each person must have a unique name.`,
      };
    }
    seenNames.add(nameLower);

    const validation = validatePersonCsvFormat(csv);
    if (!validation.valid) {
      return {
        ok: false,
        error: `${name}: ${validation.error}`,
      };
    }

    persons.push({ name, csv });
  }

  return { ok: true, persons };
}

export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    const method = (req.method || "GET").toUpperCase();
    const rawUrl = req.url || "/";
    const parsedUrl = new URL(rawUrl, "http://localhost");
    const rewrittenPath = parsedUrl.searchParams.get("__path");
    let pathname =
      rewrittenPath !== null
        ? `/${rewrittenPath.replace(/^\/+/, "")}`
        : parsedUrl.pathname;

    // Normalize whether mounted at /api or full path
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      pathname = pathname.slice(4) || "/";
    }

    // GET /api/health
    if (method === "GET" && pathname === "/health") {
      const db = await getDb();
      await db.command({ ping: 1 });
      return sendJson(res, 200, { ok: true });
    }

    // GET /api/auth/me
    if (method === "GET" && pathname === "/auth/me") {
      const session = getSessionUser(req);
      if (!session) {
        return sendJson(res, 200, { user: null });
      }
      return sendJson(res, 200, {
        user: { id: session.userId, username: session.username },
      });
    }

    // POST /api/auth/logout
    if (method === "POST" && pathname === "/auth/logout") {
      return sendJson(
        res,
        200,
        { ok: true },
        { "Set-Cookie": buildClearSessionCookie(isSecureRequest(req)) },
      );
    }

    // POST /api/auth/register
    if (method === "POST" && pathname === "/auth/register") {
      const body = await readJsonBody(req);
      const username =
        typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (username.length < 3 || username.length > 40) {
        return sendJson(res, 400, {
          error: "Username must be between 3 and 40 characters.",
        });
      }
      if (!/^[a-zA-Z0-9._@-]+$/.test(username)) {
        return sendJson(res, 400, {
          error:
            "Username may only contain letters, numbers, dots, underscores, hyphens, or @.",
        });
      }
      if (password.length < 6 || password.length > 128) {
        return sendJson(res, 400, {
          error: "Password must be at least 6 characters.",
        });
      }

      const db = await getDb();
      const users = db.collection<UserDoc>("users");
      const usernameLower = username.toLowerCase();

      const existing = await users.findOne({ usernameLower });
      if (existing) {
        return sendJson(res, 409, {
          error: "That username is already taken. Try signing in instead.",
        });
      }

      const doc: UserDoc = {
        _id: new ObjectId(),
        username,
        usernameLower,
        passwordHash: hashPassword(password),
        createdAt: new Date(),
      };

      await users.insertOne(doc);

      const token = signSessionToken({
        userId: doc._id.toHexString(),
        username: doc.username,
      });

      return sendJson(
        res,
        201,
        { user: { id: doc._id.toHexString(), username: doc.username } },
        { "Set-Cookie": buildSessionCookie(token, isSecureRequest(req)) },
      );
    }

    // POST /api/auth/login
    if (method === "POST" && pathname === "/auth/login") {
      const body = await readJsonBody(req);
      const username =
        typeof body.username === "string" ? body.username.trim() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!username || !password) {
        return sendJson(res, 400, {
          error: "Username and password are required.",
        });
      }

      const db = await getDb();
      const user = await db
        .collection<UserDoc>("users")
        .findOne({ usernameLower: username.toLowerCase() });

      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, {
          error: "Invalid username or password.",
        });
      }

      const token = signSessionToken({
        userId: user._id.toHexString(),
        username: user.username,
      });

      return sendJson(
        res,
        200,
        { user: { id: user._id.toHexString(), username: user.username } },
        { "Set-Cookie": buildSessionCookie(token, isSecureRequest(req)) },
      );
    }

    // GET /api/timetables/mine
    if (method === "GET" && pathname === "/timetables/mine") {
      const session = getSessionUser(req);
      if (!session) {
        return sendJson(res, 401, { error: "Please sign in first." });
      }

      const db = await getDb();
      const docs = await db
        .collection<TimetableDoc>("timetables")
        .find({ ownerId: new ObjectId(session.userId) })
        .sort({ updatedAt: -1 })
        .toArray();

      return sendJson(res, 200, {
        timetables: docs.map((d) => ({
          id: d._id.toHexString(),
          title: d.title,
          slug: d.slug,
          persons: d.persons,
          personCount: d.persons.length,
          createdAt: d.createdAt,
          updatedAt: d.updatedAt,
        })),
      });
    }

    // POST /api/timetables
    if (method === "POST" && pathname === "/timetables") {
      const session = getSessionUser(req);
      if (!session) {
        return sendJson(res, 401, { error: "Please sign in first." });
      }

      const body = await readJsonBody(req);
      const title = typeof body.title === "string" ? body.title.trim() : "";
      const requestedSlug =
        typeof body.slug === "string" ? body.slug.trim() : "";

      if (!title || title.length > 80) {
        return sendJson(res, 400, {
          error: "Timetable collection title is required (max 80 characters).",
        });
      }

      const personsCheck = validatePersonsPayload(body.persons);
      if (!personsCheck.ok) {
        return sendJson(res, 400, { error: personsCheck.error });
      }

      const db = await getDb();
      const col = db.collection<TimetableDoc>("timetables");

      let slug: string;
      if (requestedSlug) {
        slug = normalizeSlug(requestedSlug);
        if (!slug || slug.length < 2) {
          return sendJson(res, 400, {
            error:
              "Link slug must be at least 2 characters (letters, numbers, hyphens).",
          });
        }
        if (RESERVED_SLUGS.has(slug)) {
          return sendJson(res, 400, {
            error: `The slug "${slug}" is reserved. Please choose another.`,
          });
        }
        const existingSlug = await col.findOne(
          { slug },
          { projection: { _id: 1 } },
        );
        if (existingSlug) {
          return sendJson(res, 409, {
            error: `The link "/t/${slug}" is already taken. Choose another slug.`,
          });
        }
      } else {
        slug = await generateUniqueSlug(db, title);
      }

      const now = new Date();
      const doc: TimetableDoc = {
        _id: new ObjectId(),
        ownerId: new ObjectId(session.userId),
        ownerUsername: session.username,
        title,
        slug,
        persons: personsCheck.persons,
        createdAt: now,
        updatedAt: now,
      };

      await col.insertOne(doc);

      return sendJson(res, 201, {
        timetable: {
          id: doc._id.toHexString(),
          title: doc.title,
          slug: doc.slug,
          ownerUsername: doc.ownerUsername,
          persons: doc.persons,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        },
      });
    }

    // Routes with /timetables/:slug
    const slugMatch = pathname.match(/^\/timetables\/([a-zA-Z0-9_-]+)$/);
    if (slugMatch) {
      const slug = slugMatch[1].toLowerCase();
      const db = await getDb();
      const col = db.collection<TimetableDoc>("timetables");

      // GET /api/timetables/:slug (public)
      if (method === "GET") {
        const doc = await col.findOne({ slug });
        if (!doc) {
          return sendJson(res, 404, { error: "Timetable not found." });
        }
        return sendJson(res, 200, {
          timetable: {
            title: doc.title,
            slug: doc.slug,
            ownerUsername: doc.ownerUsername,
            persons: doc.persons,
            updatedAt: doc.updatedAt,
          },
        });
      }

      // PUT /api/timetables/:slug (owner only)
      if (method === "PUT") {
        const session = getSessionUser(req);
        if (!session) {
          return sendJson(res, 401, { error: "Please sign in first." });
        }

        const existing = await col.findOne({ slug });
        if (!existing) {
          return sendJson(res, 404, { error: "Timetable not found." });
        }
        if (existing.ownerId.toHexString() !== session.userId) {
          return sendJson(res, 403, {
            error: "You do not have permission to edit this timetable.",
          });
        }

        const body = await readJsonBody(req);
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title || title.length > 80) {
          return sendJson(res, 400, {
            error: "Timetable collection title is required (max 80 characters).",
          });
        }

        const personsCheck = validatePersonsPayload(body.persons);
        if (!personsCheck.ok) {
          return sendJson(res, 400, { error: personsCheck.error });
        }

        const requestedSlug =
          typeof body.slug === "string" ? normalizeSlug(body.slug) : slug;

        if (!requestedSlug || requestedSlug.length < 2) {
          return sendJson(res, 400, {
            error:
              "Link slug must be at least 2 characters (letters, numbers, hyphens).",
          });
        }
        if (RESERVED_SLUGS.has(requestedSlug)) {
          return sendJson(res, 400, {
            error: `The slug "${requestedSlug}" is reserved.`,
          });
        }
        if (requestedSlug !== slug) {
          const conflict = await col.findOne(
            { slug: requestedSlug },
            { projection: { _id: 1 } },
          );
          if (conflict) {
            return sendJson(res, 409, {
              error: `The link "/t/${requestedSlug}" is already taken.`,
            });
          }
        }

        const updatedAt = new Date();
        await col.updateOne(
          { _id: existing._id },
          {
            $set: {
              title,
              slug: requestedSlug,
              persons: personsCheck.persons,
              updatedAt,
            },
          },
        );

        return sendJson(res, 200, {
          timetable: {
            id: existing._id.toHexString(),
            title,
            slug: requestedSlug,
            ownerUsername: existing.ownerUsername,
            persons: personsCheck.persons,
            createdAt: existing.createdAt,
            updatedAt,
          },
        });
      }

      // DELETE /api/timetables/:slug (owner only)
      if (method === "DELETE") {
        const session = getSessionUser(req);
        if (!session) {
          return sendJson(res, 401, { error: "Please sign in first." });
        }

        const existing = await col.findOne({ slug });
        if (!existing) {
          return sendJson(res, 404, { error: "Timetable not found." });
        }
        if (existing.ownerId.toHexString() !== session.userId) {
          return sendJson(res, 403, {
            error: "You do not have permission to delete this timetable.",
          });
        }

        await col.deleteOne({ _id: existing._id });
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: "API route not found." });
  } catch (err) {
    if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
      return sendJson(res, 413, { error: "Request payload too large." });
    }
    if (err instanceof SyntaxError) {
      return sendJson(res, 400, { error: "Invalid JSON body." });
    }
    console.error("API error:", err);
    return sendJson(res, 500, { error: "Internal server error." });
  }
}
