import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { buildPushPayload, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";

type Role = "wangwang" | "xiaoxiao";
type EffectType = "hug" | "care" | "cheer" | "night";
type InteractionRow = { id: string; sender: Role; kind: string; created_at: string };

type Env = {
  DB: D1Database;
  PHOTOS: R2Bucket;
  ASSETS: Fetcher;
  COUPLE_INVITE_CODE: string;
  APP_SECRET: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
};

type Variables = { role: Role };

const app = new Hono<{ Bindings: Env; Variables: Variables }>();
const SESSION_COOKIE = "couple_session";
const textEncoder = new TextEncoder();

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signature(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", textEncoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, textEncoder.encode(value))));
}

async function createSession(role: Role, secret: string) {
  const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
  const value = `${role}.${expires}`;
  return `${value}.${await signature(value, secret)}`;
}

async function readSession(token: string | undefined, secret: string): Promise<Role | null> {
  if (!token) return null;
  const [role, expires, supplied] = token.split(".");
  if ((role !== "wangwang" && role !== "xiaoxiao") || !expires || !supplied) return null;
  if (Number(expires) < Math.floor(Date.now() / 1000)) return null;
  const expected = await signature(`${role}.${expires}`, secret);
  return supplied === expected ? role : null;
}

function todayInChina() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function friendlyName(role: Role) {
  return role === "wangwang" ? "望望" : "晓晓";
}

function normalizeInteractionKind(value: string) {
  if (value === "rest") return "care";
  if (value === "goodnight") return "night";
  return value;
}

function effectForKind(kind: string): EffectType | null {
  const normalized = normalizeInteractionKind(kind);
  return normalized === "hug" || normalized === "care" || normalized === "cheer" || normalized === "night" ? normalized : null;
}

function serializeInteraction(interaction: InteractionRow) {
  return { ...interaction, effect: effectForKind(interaction.kind) };
}

function interactionCopy(kind: string, sender: Role) {
  const from = friendlyName(sender);
  const copies: Record<string, string> = {
    miss: `${from}说：我想你了`,
    hug: `${from}送来了一个抱抱`,
    cheer: `${from}在为你加油`,
    care: `${from}说：今天辛苦啦`,
    rest: `${from}说：今天辛苦啦`,
    night: `${from}轻轻说了晚安`,
    goodnight: `${from}轻轻说了晚安`
  };
  return copies[kind] || `${from}轻轻敲了敲你的心`;
}

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: "刚刚走神了一下，请稍后再试" }, 500);
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.post("/api/login", async (c) => {
  const body = await c.req.json<{ code?: string; role?: Role }>();
  if (!body.code || body.code !== c.env.COUPLE_INVITE_CODE) return c.json({ error: "邀请码不对，再想想我们熟悉的数字" }, 401);
  if (body.role !== "wangwang" && body.role !== "xiaoxiao") return c.json({ error: "请选择是谁在使用" }, 400);
  setCookie(c, SESSION_COOKIE, await createSession(body.role, c.env.APP_SECRET), {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365
  });
  return c.json({ role: body.role });
});

app.post("/api/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

app.use("/api/*", async (c, next) => {
  const role = await readSession(getCookie(c, SESSION_COOKIE), c.env.APP_SECRET);
  if (!role) return c.json({ error: "请先输入情侣邀请码", unauthenticated: true }, 401);
  c.set("role", role);
  await next();
});

app.get("/api/bootstrap", async (c) => {
  const serverTime = new Date().toISOString();
  const [entries, moods, interactions] = await Promise.all([
    c.env.DB.prepare("SELECT * FROM entries ORDER BY COALESCE(event_date, created_at) DESC, created_at DESC LIMIT 200").all(),
    c.env.DB.prepare("SELECT role, mood, message, need, mood_date FROM moods WHERE mood_date = ? ORDER BY role").bind(todayInChina()).all(),
    c.env.DB.prepare("SELECT * FROM interactions ORDER BY created_at DESC LIMIT 30").all<InteractionRow>()
  ]);
  return c.json({
    role: c.get("role"),
    entries: entries.results,
    moods: moods.results,
    interactions: interactions.results.map(serializeInteraction),
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY || "",
    serverTime
  });
});

app.post("/api/entries", async (c) => {
  const role = c.get("role");
  const form = await c.req.raw.formData();
  const type = String(form.get("type") || "");
  if (!new Set(["diary", "post", "event", "memory", "wish"]).has(type)) return c.json({ error: "内容类型无效" }, 400);
  const id = crypto.randomUUID();
  const title = String(form.get("title") || "").trim().slice(0, 80);
  const content = String(form.get("content") || "").trim().slice(0, 2000);
  const eventDate = String(form.get("eventDate") || "").trim() || null;
  const completed = String(form.get("completed") || "false") === "true" ? 1 : 0;
  const createdAt = new Date().toISOString();
  let photoKey: string | null = null;
  const photo = form.get("photo");
  if (photo instanceof File && photo.size > 0) {
    if (!photo.type.startsWith("image/")) return c.json({ error: "请选择照片文件" }, 400);
    if (photo.size > 8 * 1024 * 1024) return c.json({ error: "单张照片请控制在 8MB 以内" }, 400);
    const extension = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
    photoKey = `${role}/${id}.${extension}`;
    await c.env.PHOTOS.put(photoKey, photo.stream(), { httpMetadata: { contentType: photo.type, cacheControl: "private, max-age=86400" } });
  }
  await c.env.DB.prepare(
    "INSERT INTO entries (id,type,author,title,content,event_date,photo_key,completed,created_at) VALUES (?,?,?,?,?,?,?,?,?)"
  ).bind(id, type, role, title, content, eventDate, photoKey, completed, createdAt).run();
  return c.json({ id, type, author: role, title, content, event_date: eventDate, photo_key: photoKey, completed, created_at: createdAt }, 201);
});

app.patch("/api/entries/:id", async (c) => {
  const body = await c.req.json<{ completed?: boolean }>();
  const result = await c.env.DB.prepare("UPDATE entries SET completed = ? WHERE id = ?").bind(body.completed ? 1 : 0, c.req.param("id")).run();
  return c.json({ ok: result.success });
});

app.delete("/api/entries/:id", async (c) => {
  const entry = await c.env.DB.prepare("SELECT photo_key FROM entries WHERE id = ?").bind(c.req.param("id")).first<{ photo_key: string | null }>();
  if (entry?.photo_key) await c.env.PHOTOS.delete(entry.photo_key);
  await c.env.DB.prepare("DELETE FROM entries WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.get("/api/photos/*", async (c) => {
  const key = decodeURIComponent(c.req.path.replace("/api/photos/", ""));
  const object = await c.env.PHOTOS.get(key);
  if (!object) return c.notFound();
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "private, max-age=3600");
  return new Response(object.body, { headers });
});

app.post("/api/moods", async (c) => {
  const role = c.get("role");
  const body = await c.req.json<{ mood?: string; message?: string; need?: string }>();
  if (!body.mood) return c.json({ error: "先选择一个最接近的心情吧" }, 400);
  const date = todayInChina();
  const updatedAt = new Date().toISOString();
  await c.env.DB.prepare(
    "INSERT INTO moods (role,mood,message,need,mood_date,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(role,mood_date) DO UPDATE SET mood=excluded.mood,message=excluded.message,need=excluded.need,updated_at=excluded.updated_at"
  ).bind(role, body.mood, (body.message || "").slice(0, 100), (body.need || "").slice(0, 40), date, updatedAt).run();
  return c.json({ role, mood: body.mood, message: body.message || "", need: body.need || "", mood_date: date });
});

app.get("/api/interactions/pending", async (c) => {
  const since = String(c.req.query("since") || "");
  if (!since || Number.isNaN(Date.parse(since))) return c.json({ error: "互动游标无效" }, 400);
  const cursor = new Date().toISOString();
  const interactions = await c.env.DB.prepare(
    "SELECT * FROM interactions WHERE sender != ? AND created_at > ? AND created_at <= ? ORDER BY created_at ASC LIMIT 20"
  ).bind(c.get("role"), since, cursor).all<InteractionRow>();
  return c.json({ interactions: interactions.results.map(serializeInteraction), cursor });
});

app.post("/api/interactions", async (c) => {
  const sender = c.get("role");
  const body = await c.req.json<{ kind?: string; effect?: string | null }>();
  const kind = normalizeInteractionKind(String(body.effect || body.kind || "miss").slice(0, 30));
  if (!new Set(["miss", "hug", "care", "cheer", "night"]).has(kind)) return c.json({ error: "互动类型无效" }, 400);
  const interaction = { id: crypto.randomUUID(), sender, kind, effect: effectForKind(kind), created_at: new Date().toISOString() };
  await c.env.DB.prepare("INSERT INTO interactions (id,sender,kind,created_at) VALUES (?,?,?,?)")
    .bind(interaction.id, sender, kind, interaction.created_at).run();

  let delivered = 0;
  if (c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY && c.env.VAPID_SUBJECT) {
    const subscriptions = await c.env.DB.prepare("SELECT * FROM push_subscriptions WHERE role != ?").bind(sender).all<{
      id: string; endpoint: string; p256dh: string; auth: string;
    }>();
    const vapid: VapidKeys = {
      subject: c.env.VAPID_SUBJECT,
      publicKey: c.env.VAPID_PUBLIC_KEY,
      privateKey: c.env.VAPID_PRIVATE_KEY
    };
    await Promise.all(subscriptions.results.map(async (row) => {
      const subscription: PushSubscription = { endpoint: row.endpoint, expirationTime: null, keys: { p256dh: row.p256dh, auth: row.auth } };
      try {
        const effectUrl = interaction.effect
          ? `/?view=interaction&effect=${encodeURIComponent(interaction.effect)}&eventId=${encodeURIComponent(interaction.id)}`
          : "/?view=interaction";
        const payload = await buildPushPayload({
          data: JSON.stringify({
            title: "望望晓晓酥",
            body: interactionCopy(kind, sender),
            url: effectUrl,
            eventId: interaction.id,
            effect: interaction.effect,
            sender
          }),
          options: { ttl: 300 }
        }, subscription, vapid);
        const response = await fetch(subscription.endpoint, {
          ...payload,
          body: new Uint8Array(payload.body).buffer
        });
        if (response.ok) delivered += 1;
        if (response.status === 404 || response.status === 410) await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(row.id).run();
      } catch (error) {
        console.error("push failed", error);
      }
    }));
  }
  return c.json({ ...interaction, delivered }, 201);
});

app.post("/api/push-subscriptions", async (c) => {
  const role = c.get("role");
  const body = await c.req.json<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>();
  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) return c.json({ error: "通知订阅信息不完整" }, 400);
  await c.env.DB.prepare(
    "INSERT INTO push_subscriptions (id,role,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET role=excluded.role,p256dh=excluded.p256dh,auth=excluded.auth"
  ).bind(crypto.randomUUID(), role, body.endpoint, body.keys.p256dh, body.keys.auth, new Date().toISOString()).run();
  return c.json({ ok: true });
});

export default app;
