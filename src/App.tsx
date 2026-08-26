import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { InteractionEffect, isEffectType, type EffectPlaybackEvent, type EffectType } from "./InteractionEffect";
import type { Bootstrap, Entry, EntryType, Mood, Role } from "./types";

type View = "home" | "diary" | "mood" | "interaction" | "feed" | "calendar" | "memories" | "wishes";

const roleName = (role: Role) => role === "wangwang" ? "望望" : "晓晓";
const roleAsset = (role: Role) => role === "wangwang" ? "/assets/wangwang.png" : "/assets/xiaoxiao.png";
const otherRole = (role: Role): Role => role === "wangwang" ? "xiaoxiao" : "wangwang";
const moodLabels: Record<string, string> = { happy: "开心 😊", good: "还不错 😌", tired: "有点累 🥱", hug: "想抱抱 🥺", low: "有点低落 🌧️" };
const interactionLabels: Record<string, { icon: string; label: string }> = {
  miss: { icon: "♡", label: "我想你了" }, hug: { icon: "🫂", label: "抱抱你" }, care: { icon: "☕", label: "辛苦啦" }, rest: { icon: "☕", label: "辛苦啦" }, cheer: { icon: "🌻", label: "加油呀" }, night: { icon: "🌙", label: "晚安哦" }, goodnight: { icon: "🌙", label: "晚安哦" }
};
const effectButtons: EffectType[] = ["hug", "care", "cheer", "night"];
const PLAYED_EFFECTS_KEY = "wangwang-xiaoxiao-played-effects-v1";
const playedThisSession = new Set<string>();

function markEffectPlayed(eventId: string) {
  if (playedThisSession.has(eventId)) return false;
  try {
    const stored = JSON.parse(localStorage.getItem(PLAYED_EFFECTS_KEY) || "[]");
    const played = Array.isArray(stored) ? stored.filter((item): item is string => typeof item === "string") : [];
    if (played.includes(eventId)) {
      playedThisSession.add(eventId);
      return false;
    }
    localStorage.setItem(PLAYED_EFFECTS_KEY, JSON.stringify([...played.slice(-199), eventId]));
  } catch {
    // Session memory still prevents duplicate playback when storage is unavailable.
  }
  playedThisSession.add(eventId);
  return true;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "请求没有成功");
  return data as T;
}

function daysBetween(from: string, to = new Date()) {
  const start = new Date(`${from}T00:00:00+08:00`).getTime();
  const end = new Date(to.toLocaleString("en-US", { timeZone: "Asia/Shanghai" })).getTime();
  return Math.max(0, Math.floor((end - start) / 86400000));
}

function dateText(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function Login({ onLogin }: { onLogin: (role: Role) => void }) {
  const [role, setRole] = useState<Role>("wangwang");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role, code }) });
      onLogin(role);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <main className="login-shell">
    <section className="login-card">
      <div className="login-glow" />
      <img className="login-couple" src="/assets/couple.png" alt="望望和晓晓" />
      <p className="eyebrow">我们的共同小空间</p>
      <h1>望望晓晓酥 <span>♥</span></h1>
      <p className="login-note">隔着徐州和深圳，也把每天放在一起。</p>
      <form onSubmit={submit}>
        <label>今天是谁来啦？</label>
        <div className="role-choice">
          {(["wangwang", "xiaoxiao"] as Role[]).map((item) => <button type="button" key={item} className={role === item ? "selected" : ""} onClick={() => setRole(item)}>
            <img src={roleAsset(item)} /> <span>{roleName(item)}</span>
          </button>)}
        </div>
        <label htmlFor="invite">情侣邀请码</label>
        <input id="invite" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="输入只有你们知道的数字" required />
        {error && <p className="form-error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "正在打开…" : "进入我们的小空间"}</button>
      </form>
      <small>邀请码只需要在每台手机第一次打开时输入</small>
    </section>
  </main>;
}

function Header({ eyebrow, title, action }: { eyebrow: string; title: string; action?: React.ReactNode }) {
  return <header className="page-header"><div><small>{eyebrow}</small><h1>{title}</h1></div>{action}</header>;
}

function BottomNav({ view, setView, onAdd }: { view: View; setView: (v: View) => void; onAdd: () => void }) {
  return <nav className="bottom-nav">
    <button className={view === "home" ? "active" : ""} onClick={() => setView("home")}><b>⌂</b><span>首页</span></button>
    <button className={view === "diary" ? "active" : ""} onClick={() => setView("diary")}><b>♡</b><span>日记</span></button>
    <button className="add" onClick={onAdd}>＋</button>
    <button className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")}><b>◫</b><span>日历</span></button>
    <button className={["mood", "interaction", "memories", "wishes"].includes(view) ? "active" : ""} onClick={() => setView("memories")}><b>♙</b><span>我们</span></button>
  </nav>;
}

function Home({ data, setView, enableNotifications }: { data: Bootstrap; setView: (v: View) => void; enableNotifications: () => void }) {
  const together = daysBetween("2024-06-23") + 1;
  const meeting = Math.max(0, Math.ceil((new Date("2026-09-25T00:00:00+08:00").getTime() - Date.now()) / 86400000));
  const moodFor = (role: Role) => data.moods.find((m) => m.role === role);
  return <>
    <Header eyebrow="我们的共同小空间" title="望望晓晓酥 ♥" action={<button className="round" onClick={enableNotifications} aria-label="开启通知">🔔</button>} />
    <section className="hero-card">
      <div><span>在一起第 {together} 天</span><h2>今天也好好生活</h2><p>有空的时候，来这里抱抱彼此</p></div>
      <img src="/assets/couple.png" />
    </section>
    <section className="meet-card"><div className="plane">✈</div><div><small>距离下次见面</small><strong>还有 <b>{meeting}</b> 天</strong><span>2026.09.25</span></div><div className="route"><span>徐州</span><i>♥</i><span>深圳</span></div></section>
    <div className="section-head"><h3>今天的我们</h3><button onClick={() => setView("mood")}>记录心情 ›</button></div>
    <div className="mood-row">
      {(["wangwang", "xiaoxiao"] as Role[]).map((role) => { const mood = moodFor(role); return <article key={role} className={`mood-card ${role}`}><img src={roleAsset(role)} /><div><small>{roleName(role)}</small><b>{mood ? moodLabels[mood.mood] || mood.mood : "还没记录"}</b><p>{mood?.message || "给今天留一句话"}</p></div></article>; })}
    </div>
    <div className="quick-grid">
      <button onClick={() => setView("diary")}><span>💌</span><div><b>写日记</b><small>记录今天</small></div></button>
      <button onClick={() => setView("interaction")}><span>🫶</span><div><b>想你了</b><small>轻轻告诉对方</small></div></button>
      <button onClick={() => setView("feed")}><span>📷</span><div><b>生活动态</b><small>分享小事</small></div></button>
      <button onClick={() => setView("memories")}><span>✨</span><div><b>回忆馆</b><small>收藏我们</small></div></button>
      <button onClick={() => setView("wishes")}><span>🌱</span><div><b>愿望清单</b><small>期待以后</small></div></button>
      <button onClick={() => setView("calendar")}><span>🗓</span><div><b>纪念日</b><small>一起倒数</small></div></button>
    </div>
  </>;
}

function Diary({ entries, onAdd }: { entries: Entry[]; onAdd: () => void }) {
  return <><Header eyebrow="一起写下" title="双人恋爱日记" action={<button className="round" onClick={onAdd}>＋</button>} />
    <section className="prompt-card"><small>今日小问题</small><h3>今天有什么小事，让你忽然想起对方？</h3><button onClick={onAdd}>一起回答 →</button></section>
    <div className="section-head"><h3>最近的日记</h3><span>{entries.length} 篇</span></div>
    <div className="card-list">{entries.length ? entries.map((entry) => <article className="entry-card" key={entry.id}><img src={roleAsset(entry.author)} /><div><small>{roleName(entry.author)} · {dateText(entry.created_at)}</small><h3>{entry.title || "普通的一天，也值得收藏"}</h3><p>{entry.content}</p>{entry.photo_key && <img className="entry-photo" src={`/api/photos/${encodeURIComponent(entry.photo_key)}`} />}</div></article>) : <Empty text="第一篇日记，等你们慢慢写下。" />}</div>
  </>;
}

function MoodPage({ role, moods, onSave }: { role: Role; moods: Mood[]; onSave: (m: Mood) => void }) {
  const existing = moods.find((m) => m.role === role);
  const [mood, setMood] = useState(existing?.mood || "good");
  const [message, setMessage] = useState(existing?.message || "");
  const [need, setNeed] = useState(existing?.need || "陪我聊聊");
  const [saved, setSaved] = useState(false);
  async function save() {
    const result = await api<Mood>("/api/moods", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mood, message, need }) });
    onSave(result); setSaved(true); setTimeout(() => setSaved(false), 1800);
  }
  return <><Header eyebrow={new Date().toLocaleDateString("zh-CN")} title="今天感觉怎么样？" />
    <section className="mood-hero"><div><img src={roleAsset(role)} /></div><h2>{roleName(role)}，选一个最接近的心情</h2><p>没有标准答案，只是让对方更懂今天的你</p></section>
    <div className="emoji-grid">{Object.entries({ happy: "😊", good: "😌", tired: "🥱", hug: "🥺", low: "🌧️" }).map(([key, emoji]) => <button className={mood === key ? "chosen" : ""} onClick={() => setMood(key)} key={key}><b>{emoji}</b><span>{moodLabels[key].split(" ")[0]}</span></button>)}</div>
    <label className="say-box"><span>今天想对{roleName(otherRole(role))}说</span><textarea maxLength={100} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="忙完以后，想听听你的声音。" /><small>{message.length}/100</small></label>
    <div className="need"><h3>此刻我更需要…</h3><div>{["陪我聊聊", "听我说说", "给点空间"].map((item) => <button className={need === item ? "active" : ""} onClick={() => setNeed(item)} key={item}>{item}</button>)}</div></div>
    <button className="primary" onClick={save}>{saved ? "已经替你保存好啦 ✓" : "保存今天的心情"}</button>
  </>;
}

function InteractionPage({ role, interactions, onSent }: { role: Role; interactions: Bootstrap["interactions"]; onSent: (item: Bootstrap["interactions"][number]) => void }) {
  const [flying, setFlying] = useState<string | null>(null);
  async function send(kind: string) {
    setFlying(kind);
    const item = await api<Bootstrap["interactions"][number]>("/api/interactions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, effect: isEffectType(kind) ? kind : null }) });
    onSent(item); setTimeout(() => setFlying(null), 1800);
  }
  return <><Header eyebrow="轻轻敲一下对方的心" title="传递想念" />
    <section className="distance-scene"><div className="cities"><span>徐州<small>望望</small></span><i>✈</i><span>深圳<small>晓晓</small></span></div><img src="/assets/hug.png" /></section>
    <h2 className="center-title">想给{roleName(otherRole(role))}什么？</h2>
    <div className="actions"><button className="main-action" onClick={() => send("miss")}><b>♡</b><span><strong>我想你了</strong><small>点击后立即告诉对方</small></span></button>
      <div>{effectButtons.map((key) => <button onClick={() => send(key)} key={key}><span>{interactionLabels[key].icon}</span>{interactionLabels[key].label}</button>)}</div></div>
    <div className="section-head"><h3>最近的轻轻回应</h3></div>
    <div className="touch-list">{interactions.slice(0, 5).map((item) => <div key={item.id}><span>{interactionLabels[item.kind]?.icon || "♥"}</span><p><b>{roleName(item.sender)}</b>{interactionLabels[item.kind]?.label || "想你了"}<small>{dateText(item.created_at)}</small></p></div>)}</div>
    {flying && <div className="heart-flight"><span>♥</span><b>{interactionLabels[flying]?.label}已经出发</b><small>正在飞向{roleName(otherRole(role))}</small></div>}
  </>;
}

function Feed({ entries, onAdd }: { entries: Entry[]; onAdd: () => void }) {
  return <><Header eyebrow="只有我们看得见" title="生活碎片" action={<button className="round coral" onClick={onAdd}>＋</button>} />
    <div className="stories"><img src="/assets/wangwang.png" /><img src="/assets/xiaoxiao.png" /><button onClick={onAdd}>＋</button></div>
    <div className="card-list posts">{entries.length ? entries.map((entry) => <article className="post-card" key={entry.id}><header><img src={roleAsset(entry.author)} /><div><b>{roleName(entry.author)}</b><small>{dateText(entry.created_at)}</small></div></header><p>{entry.content || entry.title}</p>{entry.photo_key && <img className="post-photo" src={`/api/photos/${encodeURIComponent(entry.photo_key)}`} />}<footer>♡ 留在这里　　💬 说句话</footer></article>) : <Empty text="把今天看到的晚霞、咖啡或小事发在这里。" />}</div>
  </>;
}

function CalendarPage({ entries, onAdd }: { entries: Entry[]; onAdd: () => void }) {
  const meeting = Math.max(0, Math.ceil((new Date("2026-09-25T00:00:00+08:00").getTime() - Date.now()) / 86400000));
  return <><Header eyebrow="一起期待，也一起安排" title="我们的日历" action={<button className="round coral" onClick={onAdd}>＋</button>} />
    <section className="countdown"><div><span>下一次见面</span><h2>还有 <b>{meeting}</b> 天</h2><p>2026年9月25日 · 深圳</p></div><img src="/assets/couple.png" /></section>
    <div className="section-head"><h3>纪念日与安排</h3><span>徐州 ↔ 深圳</span></div>
    <div className="event-list"><article><time><b>23</b><small>六月</small></time><div><b>恋爱纪念日</b><small>从 2024.06.23 开始</small></div><span>♥</span></article><article><time><b>25</b><small>九月</small></time><div><b>终于见面啦</b><small>深圳 · 已加入倒计时</small></div><span>✈</span></article>{entries.map((entry) => <article key={entry.id}><time><b>{entry.event_date?.slice(8, 10) || "·"}</b><small>{entry.event_date?.slice(5, 7) || "安排"}月</small></time><div><b>{entry.title}</b><small>{entry.content}</small></div><span>♡</span></article>)}</div>
  </>;
}

function Memories({ entries, onAdd, setView }: { entries: Entry[]; onAdd: () => void; setView: (v: View) => void }) {
  return <><Header eyebrow="把我们慢慢收藏起来" title="回忆时间线" action={<button className="round coral" onClick={onAdd}>＋</button>} />
    <section className="memory-summary"><div><b>{daysBetween("2024-06-23") + 1}</b><small>在一起的日子</small></div><i /><div><b>{entries.length}</b><small>共同回忆</small></div><i /><button onClick={() => setView("wishes")}><b>🌱</b><small>愿望清单</small></button></section>
    <div className="timeline"><article className="memory-card anniversary"><div className="date-dot">2024<br/><b>06.23</b></div><div><small>故事开始的那天</small><h3>我们在一起啦</h3><p>距离很远，但一直都在靠近。</p></div></article>{entries.map((entry) => <article className="memory-card" key={entry.id}><div className="date-dot">{entry.event_date?.slice(0, 4) || new Date(entry.created_at).getFullYear()}<br/><b>{entry.event_date?.slice(5) || "收藏"}</b></div><div>{entry.photo_key && <img className="memory-photo" src={`/api/photos/${encodeURIComponent(entry.photo_key)}`} />}<small>{roleName(entry.author)}收藏</small><h3>{entry.title || "一段共同回忆"}</h3><p>{entry.content}</p></div></article>)}</div>
  </>;
}

function Wishes({ entries, onAdd, onToggle }: { entries: Entry[]; onAdd: () => void; onToggle: (entry: Entry) => void }) {
  const done = entries.filter((e) => e.completed).length;
  return <><Header eyebrow="把以后变成可以期待的事" title="我们的愿望清单" action={<button className="round coral" onClick={onAdd}>＋</button>} />
    <section className="wish-hero"><div><span>共同完成</span><h2><b>{done}</b> / {entries.length}</h2><p>每完成一件，就多一段回忆</p></div><img src="/assets/hug.png" /></section>
    <div className="wish-list">{entries.length ? entries.map((entry) => <article key={entry.id}><button className={entry.completed ? "checked" : ""} onClick={() => onToggle(entry)}>{entry.completed ? "✓" : ""}</button><span>🌱</span><div><small>{entry.completed ? "已经完成" : "一起期待"} · {roleName(entry.author)}添加</small><h3>{entry.title}</h3><p>{entry.content}</p></div></article>) : <Empty text="把想去、想做、想吃的事放进来。" />}</div>
    <button className="primary" onClick={onAdd}>＋ 添加一个新愿望</button>
  </>;
}

function Empty({ text }: { text: string }) { return <div className="empty"><span>♡</span><p>{text}</p></div>; }

function EntryModal({ type, onClose, onCreated }: { type: EntryType; onClose: () => void; onCreated: (entry: Entry) => void }) {
  const labels: Record<EntryType, { title: string; titlePlaceholder: string; content: string }> = {
    diary: { title: "写一篇恋爱日记", titlePlaceholder: "给今天起个小标题", content: "今天想一起记住什么？" },
    post: { title: "分享生活碎片", titlePlaceholder: "可选的小标题", content: "此刻想说什么？" },
    event: { title: "添加日历安排", titlePlaceholder: "这一天要做什么？", content: "留一句提醒" },
    memory: { title: "收藏一段回忆", titlePlaceholder: "这段回忆的名字", content: "写下当时的心情" },
    wish: { title: "添加一个愿望", titlePlaceholder: "想一起做什么？", content: "为什么期待这件事？" }
  };
  const label = labels[type];
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const form = new FormData(event.currentTarget); form.set("type", type);
      const entry = await api<Entry>("/api/entries", { method: "POST", body: form }); onCreated(entry); onClose();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><section className="modal"><header><div><small>望望晓晓酥</small><h2>{label.title}</h2></div><button onClick={onClose}>×</button></header><form onSubmit={submit}>
    <label>标题<input name="title" maxLength={80} placeholder={label.titlePlaceholder} required={type !== "post"} /></label>
    <label>{label.content}<textarea name="content" maxLength={2000} rows={5} placeholder="自然一点，想到什么就写什么。" /></label>
    {(type === "event" || type === "memory") && <label>日期<input type="date" name="eventDate" required={type === "event"} /></label>}
    {(type === "post" || type === "memory" || type === "diary") && <label className="file-label">照片（可选，最大 8MB）<input type="file" name="photo" accept="image/*" /></label>}
    {error && <p className="form-error">{error}</p>}<button className="primary" disabled={busy}>{busy ? "正在保存…" : "保存到我们的小空间"}</button>
  </form></section></div>;
}

function App() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const initialView = new URLSearchParams(location.search).get("view") as View | null;
  const [view, setViewState] = useState<View>(initialView || "home");
  const [modalType, setModalType] = useState<EntryType | null>(null);
  const [notice, setNotice] = useState("");
  const [effectQueue, setEffectQueue] = useState<EffectPlaybackEvent[]>([]);
  const pollCursor = useRef("");

  const enqueueEffect = useCallback((candidate: { eventId?: unknown; effect?: unknown; sender?: unknown }) => {
    const eventId = candidate.eventId;
    const effect = candidate.effect;
    if (typeof eventId !== "string" || !eventId || !isEffectType(effect)) return;
    if (!markEffectPlayed(eventId)) return;
    const sender = candidate.sender === "wangwang" || candidate.sender === "xiaoxiao" ? candidate.sender : undefined;
    setEffectQueue((queue) => [...queue, { eventId, effect, sender }]);
  }, []);

  const dismissEffect = useCallback(() => setEffectQueue((queue) => queue.slice(1)), []);

  const load = useCallback(async () => { try { setData(await api<Bootstrap>("/api/bootstrap")); } catch { setData(null); } finally { setAuthChecked(true); } }, []);
  useEffect(() => { load(); if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, [load]);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const receiveEffect = (message: MessageEvent) => {
      const payload = message.data;
      if (payload?.type === "interaction-effect") enqueueEffect(payload);
    };
    navigator.serviceWorker.addEventListener("message", receiveEffect);
    return () => navigator.serviceWorker.removeEventListener("message", receiveEffect);
  }, [enqueueEffect]);

  useEffect(() => {
    if (!data) return;
    const url = new URL(location.href);
    const eventId = url.searchParams.get("eventId");
    const effect = url.searchParams.get("effect");
    if (eventId && isEffectType(effect)) {
      enqueueEffect({ eventId, effect, sender: otherRole(data.role) });
      url.searchParams.delete("eventId");
      url.searchParams.delete("effect");
      history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [data?.role, enqueueEffect]);

  useEffect(() => {
    if (!data) return;
    pollCursor.current = data.serverTime;
    let disposed = false;
    let running = false;
    const poll = async () => {
      if (disposed || running || document.visibilityState !== "visible") return;
      running = true;
      try {
        const result = await api<{ interactions: Bootstrap["interactions"]; cursor: string }>(`/api/interactions/pending?since=${encodeURIComponent(pollCursor.current)}`);
        if (disposed) return;
        pollCursor.current = result.cursor;
        result.interactions.forEach((interaction) => {
          if (interaction.sender !== data.role && interaction.effect) enqueueEffect({ eventId: interaction.id, effect: interaction.effect, sender: interaction.sender });
        });
      } catch {
        // Web Push remains primary; polling retries on the next interval.
      } finally {
        running = false;
      }
    };
    const timer = window.setInterval(poll, 3000);
    const pollWhenVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", pollWhenVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", pollWhenVisible);
    };
  }, [data?.role, data?.serverTime, enqueueEffect]);
  function setView(next: View) { setViewState(next); history.replaceState(null, "", next === "home" ? "/" : `/?view=${next}`); window.scrollTo({ top: 0, behavior: "smooth" }); }
  const entries = useMemo(() => data?.entries || [], [data]);
  const byType = (type: EntryType) => entries.filter((entry) => entry.type === type);
  function created(entry: Entry) { setData((old) => old ? { ...old, entries: [entry, ...old.entries] } : old); }
  async function toggleWish(entry: Entry) { await api(`/api/entries/${entry.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ completed: !entry.completed }) }); setData((old) => old ? { ...old, entries: old.entries.map((e) => e.id === entry.id ? { ...e, completed: e.completed ? 0 : 1 } : e) } : old); }
  async function enableNotifications() {
    if (!data?.vapidPublicKey) { setNotice("通知服务会在 Cloudflare 部署时一起开启"); return; }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setNotice("请先在 iPhone Safari 中添加到主屏幕，再开启通知"); return; }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setNotice("没有获得通知权限，可以稍后再试"); return; }
      const registration = await navigator.serviceWorker.ready;
      const base64 = data.vapidPublicKey.replace(/-/g, "+").replace(/_/g, "/");
      const key = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await api("/api/push-subscriptions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(subscription) });
      setNotice("通知已经开启，对方想你时会立即收到");
    } catch (e) { setNotice((e as Error).message || "通知开启失败"); }
  }
  if (!authChecked) return <main className="loading">正在打开我们的小空间…</main>;
  if (!data) return <Login onLogin={() => load()} />;

  const addForView = () => setModalType(view === "diary" ? "diary" : view === "calendar" ? "event" : view === "memories" ? "memory" : view === "wishes" ? "wish" : "post");
  return <main className="app-shell"><section className="app-screen">
    {view === "home" && <Home data={data} setView={setView} enableNotifications={enableNotifications} />}
    {view === "diary" && <Diary entries={byType("diary")} onAdd={() => setModalType("diary")} />}
    {view === "mood" && <MoodPage role={data.role} moods={data.moods} onSave={(mood) => setData({ ...data, moods: [mood, ...data.moods.filter((m) => m.role !== mood.role)] })} />}
    {view === "interaction" && <InteractionPage role={data.role} interactions={data.interactions} onSent={(item) => setData({ ...data, interactions: [item, ...data.interactions] })} />}
    {view === "feed" && <Feed entries={byType("post")} onAdd={() => setModalType("post")} />}
    {view === "calendar" && <CalendarPage entries={byType("event")} onAdd={() => setModalType("event")} />}
    {view === "memories" && <Memories entries={byType("memory")} onAdd={() => setModalType("memory")} setView={setView} />}
    {view === "wishes" && <Wishes entries={byType("wish")} onAdd={() => setModalType("wish")} onToggle={toggleWish} />}
    <BottomNav view={view} setView={setView} onAdd={addForView} />
    {notice && <button className="notice" onClick={() => setNotice("")}>{notice}</button>}
  </section>{modalType && <EntryModal type={modalType} onClose={() => setModalType(null)} onCreated={created} />}
    {effectQueue[0] && <InteractionEffect key={effectQueue[0].eventId} event={effectQueue[0]} recipient={data.role} onClose={dismissEffect} />}
  </main>;
}

export default App;
