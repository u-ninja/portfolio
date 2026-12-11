'use client';
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { decrypt, deriveKey, encrypt } from './crypto';
import { EmojiRain, type RainHandle } from './EmojiRain';

const API = '/api/kitty'; // same-origin proxy to the chat API (see app/api/kitty)
const STORE = 'kitty-chat';
const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
// A nickname is an ordinary encrypted message with this marker, so the server stays blind to it and it syncs across devices.
// Who sent it decides who sees it: the name you give your partner is shown to you (the sender field is set by the server, so it cannot be faked).
const NICK = '\u0001nick:';
// First message under a new secret word: other phones still on the old word fail to open it and ask to log in again.
const MARK = '\u0001key';
const hidden = (t: string | null) => !!t && (t === MARK || t.startsWith(NICK));
const DEFAULT_NICK = 'Kitty';
const NICK_KEY = 'kitty-chat-nick';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dayLabel = (at: string) => {
  const d = new Date(at), now = new Date();
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
};

type Wire = { id: number; sender: number; iv: string; ct: string; at: string };
type Msg = { id: number; sender: number; text: string | null; at: string };
type Live = { type: 'message'; message: Wire } | { type: 'reset'; sender: number } | { type: 'typing'; sender: number; typing: boolean };
type Session = { token: string; me: number; word: string };

const EMOJI = [
  '😀', '😂', '🥹', '😍', '🥰', '😘', '😊', '😉', '🤭', '😏', '😴', '🥺',
  '😭', '😡', '🤗', '🙄', '😎', '🤩', '🫶', '❤️', '🧡', '💛', '💚', '💙',
  '💜', '🖤', '💖', '💘', '💕', '💞', '💋', '🔥', '✨', '🌹', '🌙', '⭐',
  '🐱', '😺', '😸', '😻', '🐾', '🧸', '🍕', '🍫', '🍦', '☕', '🍷', '🎂',
  '🎉', '🎁', '👍', '🙏', '🤝', '💪', '👀', '🫂', '🤌', '✌️', '💯', '🏠',
];

const readSession = (): Session | null => {
  try { return JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { return null; }
};

export default function KittyChat() {
  const [session, setSession] = useState<Session | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [ready, setReady] = useState(false); // false until we have looked for a saved session
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [picker, setPicker] = useState(false);
  const [live, setLive] = useState(false);
  const [theyType, setTheyType] = useState(false);
  const [nick, setNick] = useState(DEFAULT_NICK);
  const [editing, setEditing] = useState(false);
  const [changing, setChanging] = useState(false);
  const resetAt = useRef(0); // when this phone changed the word itself, so it ignores its own reset event
  const last = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const seen = useRef(new Set<number>());
  const rain = useRef<RainHandle>(null);
  const theirTimer = useRef(0);
  const typedAt = useRef(0); // when we last told the other phone we are typing
  const idleTimer = useRef(0);

  const logout = useCallback((why = '') => {
    try { localStorage.removeItem(STORE); } catch { /* storage blocked: nothing to clear */ }
    setSession(null); setKey(null); setMsgs([]); last.current = 0; setError(why);
  }, []);

  const open = useCallback(async (s: Session) => {
    const k = await deriveKey(s.word);
    const res = await fetch(`${API}/messages`, { headers: { authorization: `Bearer ${s.token}` } });
    if (res.status === 401) throw new Error('Session expired. Log in again.');
    if (!res.ok) throw new Error('Could not load the chat.');
    const { messages } = (await res.json()) as { messages: Wire[] };
    const decoded = await Promise.all(messages.map(async (m) => ({ id: m.id, sender: m.sender, at: m.at, text: await decrypt(k, m.iv, m.ct) })));
    // the newest message is the check: if it will not open, the secret word is wrong
    if (decoded.length && decoded[decoded.length - 1].text === null) throw new Error('Wrong secret word.');
    last.current = decoded.length ? decoded[decoded.length - 1].id : 0;
    seen.current = new Set(decoded.map((m) => m.id));
    const mine = decoded.filter((m) => m.sender === s.me && m.text?.startsWith(NICK)).pop();
    if (mine?.text) setNick(mine.text.slice(NICK.length));
    else try { setNick(localStorage.getItem(NICK_KEY) || DEFAULT_NICK); } catch { /* storage blocked */ }
    setKey(k); setMsgs(decoded.filter((m) => !hidden(m.text))); setSession(s);
  }, []);

  // resume a saved session
  useEffect(() => {
    void (async () => {
      const saved = readSession();
      try { if (saved) await open(saved); } catch (e) { logout((e as Error).message); } finally { setReady(true); }
    })();
  }, [open, logout]);

  // Live stream: messages and "typing" arrive the moment they happen. If the connection drops (a phone sleeping,
  // a tunnel) it reconnects and fetches whatever it missed.
  useEffect(() => {
    if (!session || !key) return;
    const auth = { authorization: `Bearer ${session.token}` };
    let alive = true;
    let conn: AbortController | null = null;
    let heard = Date.now();

    const add = async (m: Wire) => {
      if (seen.current.has(m.id)) return;
      seen.current.add(m.id);
      last.current = Math.max(last.current, m.id);
      const text = await decrypt(key, m.iv, m.ct);
      if (text === MARK) return;
      if (text?.startsWith(NICK)) {
        if (m.sender === session.me) setNick(text.slice(NICK.length)); // set from my other device
        return;
      }
      if (m.sender !== session.me) {
        setTheyType(false);
        if (text) rain.current?.drop(text.match(EMOJI_RE) ?? []);
      }
      setMsgs((old) => [...old, { id: m.id, sender: m.sender, at: m.at, text }].sort((a, b) => a.id - b.id));
    };

    const catchUp = async () => {
      const res = await fetch(`${API}/messages?after=${last.current}`, { headers: auth });
      if (res.status === 401) return logout('Session expired. Log in again.');
      if (res.ok) for (const m of ((await res.json()) as { messages: Wire[] }).messages) await add(m);
    };

    const handle = async (e: Live) => {
      if (e.type === 'reset') return Date.now() - resetAt.current > 10_000 ? logout('The secret word was changed. Log in with the new one.') : undefined;
      if (e.type === 'message') return add(e.message);
      if (e.sender === session.me) return;
      setTheyType(e.typing);
      clearTimeout(theirTimer.current);
      if (e.typing) theirTimer.current = window.setTimeout(() => setTheyType(false), 5000); // they may have just closed the app
    };

    const run = async () => {
      while (alive) {
        conn = new AbortController();
        try {
          const res = await fetch(`${API}/stream`, { headers: auth, signal: conn.signal });
          if (res.status === 401) return logout('Session expired. Log in again.');
          if (!res.ok || !res.body) throw new Error('stream');
          heard = Date.now();
          setLive(true);
          await catchUp();
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            heard = Date.now();
            buf += value;
            let i: number;
            while ((i = buf.indexOf('\n\n')) >= 0) {
              const line = buf.slice(0, i).split('\n').find((l) => l.startsWith('data: '));
              buf = buf.slice(i + 2);
              if (line) await handle(JSON.parse(line.slice(6)) as Live);
            }
          }
        } catch { /* dropped or aborted: reconnect below */ }
        setLive(false);
        if (alive) await sleep(1500);
      }
    };

    // the server pings every 20s; silence for 45s means the connection died without telling us
    const watchdog = setInterval(() => { if (Date.now() - heard > 45_000) conn?.abort(); }, 5000);
    const wake = () => { if (!document.hidden) conn?.abort(); }; // coming back to the tab: reconnect now and catch up
    document.addEventListener('visibilitychange', wake);
    void run();
    return () => { alive = false; conn?.abort(); clearInterval(watchdog); document.removeEventListener('visibilitychange', wake); };
  }, [session, key, logout]);

  // iOS keeps the layout full height under the keyboard, which would hide the input; follow the visible area instead
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !session) return;
    const fit = () => {
      document.documentElement.style.setProperty('--app-h', `${vv.height}px`);
      window.scrollTo(0, 0); // iOS also scrolls the page up to reveal the focused field
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); document.documentElement.style.removeProperty('--app-h'); };
  }, [session]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs, theyType]);

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phone = String(form.get('phone')), word = String(form.get('word')).trim();
    setBusy(true); setError('');
    try {
      const res = await fetch(`${API}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? 'Could not log in.');
      const s: Session = { token: data.token, me: data.me, word };
      await open(s);
      try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode: you will log in again next time */ }
    } catch (err) {
      setError(err instanceof TypeError ? 'Could not reach the server.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const tell = useCallback((typing: boolean) => {
    if (!session) return;
    typedAt.current = typing ? Date.now() : 0;
    fetch(`${API}/typing`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` }, body: JSON.stringify({ typing }),
    }).catch(() => {}); // typing is best effort
  }, [session]);

  function onType(value: string) {
    setText(value);
    clearTimeout(idleTimer.current);
    if (!value) return tell(false);
    if (Date.now() - typedAt.current > 2500) tell(true); // re-announce every few seconds while they keep typing
    idleTimer.current = window.setTimeout(() => tell(false), 3000);
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !session || !key) return;
    setText(''); setPicker(false);
    clearTimeout(idleTimer.current); tell(false);
    rain.current?.drop(body.match(EMOJI_RE) ?? []);
    try {
      const { iv, ct } = await encrypt(key, body);
      const res = await fetch(`${API}/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` }, body: JSON.stringify({ iv, ct }),
      });
      if (res.status === 401) return logout('Session expired. Log in again.');
      if (!res.ok) throw new Error();
      const m = (await res.json()) as Wire;
      last.current = Math.max(last.current, m.id);
      if (!seen.current.has(m.id)) {
        seen.current.add(m.id);
        setMsgs((old) => [...old, { id: m.id, sender: m.sender, at: m.at, text: body }].sort((a, b) => a.id - b.id));
      }
      setError('');
    } catch {
      setText(body); setError('Message not sent. Try again.'); // put it back so nothing is lost
    }
    input.current?.focus();
  }

  async function rename(raw: string) {
    setEditing(false);
    const name = raw.trim().slice(0, 24) || DEFAULT_NICK;
    if (name === nick || !session || !key) return;
    setNick(name);
    try { localStorage.setItem(NICK_KEY, name); } catch { /* storage blocked */ }
    try {
      const { iv, ct } = await encrypt(key, NICK + name);
      const res = await fetch(`${API}/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` }, body: JSON.stringify({ iv, ct }),
      });
      if (res.ok) { const m = (await res.json()) as Wire; seen.current.add(m.id); last.current = Math.max(last.current, m.id); }
    } catch { setError('Could not save the nickname for your other devices.'); }
  }

  async function changeWord(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const word = String(new FormData(e.currentTarget).get('word')).trim();
    if (!session || !key) return;
    if (word.length < 4) return setError('Use at least 4 characters.');
    setBusy(true); setError('');
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${session.token}` };
    try {
      const k = await deriveKey(word);
      resetAt.current = Date.now();
      const del = await fetch(`${API}/messages`, { method: 'DELETE', headers });
      if (del.status === 401) return logout('Session expired. Log in again.');
      if (!del.ok) throw new Error();
      // history is gone: switch to the new word here, then post its first messages
      const s = { ...session, word };
      try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* private mode */ }
      seen.current = new Set(); last.current = 0;
      setMsgs([]); setKey(k); setSession(s); setChanging(false);
      for (const t of [MARK, NICK + nick]) {
        const { iv, ct } = await encrypt(k, t);
        const res = await fetch(`${API}/messages`, { method: 'POST', headers, body: JSON.stringify({ iv, ct }) });
        if (res.ok) { const m = (await res.json()) as Wire; seen.current.add(m.id); last.current = Math.max(last.current, m.id); }
      }
    } catch {
      setError('Could not change the word. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // after sending, shrink the box back to one line
  useEffect(() => { if (!text && input.current) input.current.style.height = ''; }, [text]);

  const field = 'mt-2 block w-full border border-line bg-panel px-3 py-3 text-base text-paper focus:border-signal-soft';

  if (!ready) return <main className="grid min-h-dvh place-items-center font-mono text-xs text-mute">…</main>;

  if (!session) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center px-6 py-12 pb-[max(3rem,env(safe-area-inset-bottom))]">
        <h1 className="display mb-3 text-5xl">Kitty <em>chat</em></h1>
        <p className="mb-8 text-sm text-mute">Just for the two of us. Messages are locked on your phone before they are sent.</p>
        <form onSubmit={login} className="space-y-4">
          <label className="block font-mono text-xs text-mute">
            Your phone number
            <input name="phone" type="tel" required autoComplete="tel" inputMode="tel" className={field} />
          </label>
          <label className="block font-mono text-xs text-mute">
            Our secret word
            <input name="word" type="password" required autoComplete="current-password" className={field} />
          </label>
          <button type="submit" disabled={busy} className="btn btn-solid w-full cursor-pointer justify-center disabled:opacity-50">
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
          <p role="alert" className="font-mono text-sm text-signal-soft">{error}</p>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-[var(--app-h,100dvh)] max-w-2xl flex-col overflow-hidden">
      <EmojiRain handle={rain} />
      <header className="flex items-center justify-between border-b border-line px-5 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); void rename(String(new FormData(e.currentTarget).get('nick'))); }} className="flex min-w-0 items-center gap-2">
            <input
              name="nick" defaultValue={nick} maxLength={24} autoFocus aria-label="Nickname" enterKeyHint="done"
              onBlur={(e) => void rename(e.target.value)}
              className="min-w-0 flex-1 border border-line bg-panel px-3 py-2 text-base text-paper focus:border-signal-soft"
            />
          </form>
        ) : (
          <h1 className="min-w-0 font-serif text-2xl">
            <button type="button" onClick={() => setEditing(true)} aria-label={`Nickname: ${nick}. Tap to change`}
              className="glitch min-h-11 max-w-full cursor-pointer truncate text-left">{nick} 🐱</button>
          </h1>
        )}
        <div className="flex items-center gap-4 font-mono text-xs text-mute">
          <span aria-live="polite"><span className={live ? 'text-signal-soft' : ''}>●</span> {live ? 'live' : 'reconnecting…'}</span>
          <button type="button" onClick={() => setChanging(!changing)} aria-expanded={changing} className="min-h-11 cursor-pointer px-2 hover:text-paper">Word</button>
          <button type="button" onClick={() => logout()} className="-mr-3 min-h-11 cursor-pointer px-3 hover:text-paper">Lock</button>
        </div>
      </header>

      {changing && (
        <form onSubmit={changeWord} className="space-y-3 border-b border-line bg-panel px-5 py-4">
          <p className="text-sm text-mute">
            Old messages can only be opened with the old word, so changing it <span className="text-paper">clears this chat</span>.
            Your partner is logged out and signs in again with the new word.
          </p>
          <div className="flex gap-2">
            <input name="word" type="password" required minLength={4} autoComplete="new-password" aria-label="New secret word" placeholder="New secret word"
              className="min-w-0 flex-1 border border-line bg-ink px-3 py-2 text-base text-paper focus:border-signal-soft" />
            <button type="submit" disabled={busy} className="btn btn-solid min-h-11 shrink-0 cursor-pointer disabled:opacity-50">{busy ? 'Changing…' : 'Change'}</button>
          </div>
        </form>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-4">
        {msgs.length === 0 && <p className="mt-10 text-center font-mono text-xs text-mute">Nothing here yet. Say hi 💌 Tap the name up top to give them a nickname.</p>}
        {msgs.map((m, i) => {
          const mine = m.sender === session.me;
          const newDay = i === 0 || new Date(msgs[i - 1].at).toDateString() !== new Date(m.at).toDateString();
          return (
            <Fragment key={m.id}>
            {newDay && (
              <div className="py-2 text-center font-mono text-[10px] uppercase tracking-wider text-mute">{dayLabel(m.at)}</div>
            )}
            <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div data-from={mine ? 'me' : 'them'} className={`msg-in max-w-[80%] px-3 py-2 ${mine ? 'bg-signal text-white' : 'border border-line bg-panel'}`}>
                <p className="whitespace-pre-wrap break-words text-base leading-snug">{m.text ?? '🔒 cannot be opened'}</p>
                <p className={`mt-1 text-right font-mono text-[10px] ${mine ? 'text-white/70' : 'text-mute'}`}>
                  {new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </p>
              </div>
            </div>
            </Fragment>
          );
        })}
        {theyType && (
          <div className="flex items-end justify-start" aria-label={`${nick} is typing`}>
            <div className="msg-in flex items-center gap-1.5 border border-line bg-panel px-3 py-3" data-from="me">
              {[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ '--i': i } as React.CSSProperties} />)}
            </div>
            <span className="self-end pl-2 font-mono text-[10px] text-mute">{nick} is typing</span>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <p role="alert" className="px-5 font-mono text-xs text-signal-soft empty:hidden">{error}</p>

      {picker && (
        <div className="grid max-h-[35%] grid-cols-7 gap-1 overflow-y-auto overscroll-contain border-t border-line bg-panel p-2 sm:grid-cols-12">
          {EMOJI.map((em) => (
            <button key={em} type="button" aria-label={`Add ${em}`} className="aspect-square min-h-11 cursor-pointer text-2xl hover:bg-white/10"
              onPointerDown={(e) => e.preventDefault()} onClick={() => { onType(text + em); rain.current?.drop([em]); input.current?.focus(); }}>{em}</button>
          ))}
        </div>
      )}

      <form onSubmit={send} className="flex items-end gap-2 border-t border-line px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" aria-label="Emoji" aria-pressed={picker} onClick={() => setPicker(!picker)} className="grid size-11 shrink-0 cursor-pointer place-items-center text-2xl" onPointerDown={(e) => e.preventDefault()}>😊</button>
        <textarea
          ref={input} value={text} rows={1} placeholder="Message" onChange={(e) => { onType(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px`; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); void send(); } }}
          className="max-h-32 min-h-11 flex-1 resize-none border border-line bg-panel px-3 py-2 text-base text-paper focus:border-signal-soft"
        />
        <button type="submit" disabled={!text.trim()} onPointerDown={(e) => e.preventDefault()} className="btn btn-solid min-h-11 shrink-0 cursor-pointer disabled:opacity-40">Send</button>
      </form>
    </main>
  );
}
