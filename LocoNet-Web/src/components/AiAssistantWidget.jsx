import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Lightbulb, Loader2, Send, Sparkles, X } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';

const QUICK_PROMPTS = ['How do Shouts work?', 'How do I join a Room?', 'When can I call someone?'];

const LINK_RE = /(https?:\/\/[^\s]+|(?:www\.)?(?:linkedin\.com|github\.com)\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;

function renderWithLinks(text = '') {
  const parts = String(text).split(LINK_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    const isUrl = /^(https?:\/\/|(?:www\.)?(?:linkedin\.com|github\.com)\/)/i.test(part);
    const isEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(part);
    if (!isUrl && !isEmail) return <span key={idx}>{part}</span>;

    const match = part.match(/^(.*?)([.,!?;:)]*)$/);
    const clean = match ? match[1] : part;
    const trail = match ? match[2] : '';
    const href = isEmail
      ? `mailto:${clean}`
      : /^https?:\/\//i.test(clean)
        ? clean
        : `https://${clean}`;

    return (
      <span key={idx}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all font-medium text-indigo-400 underline decoration-indigo-400/70 underline-offset-2 transition hover:text-indigo-300"
        >
          {clean}
        </a>
        {trail}
      </span>
    );
  });
}

/* ───────────────────────── Floating assistant + drawer ───────────────────────── */

export default function AiAssistantWidget() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [firstName, setFirstName] = useState('');

  useEffect(() => {
    if (!user?.userId) {
      setFirstName('');
      return;
    }
    let active = true;
    api
      .get(`/api/users/${user.userId}`)
      .catch(() => api.get('/api/users/me'))
      .then(({ data }) => {
        if (!active) return;
        const raw = data?.fullName || data?.name || data?.username || '';
        setFirstName(raw.trim().split(/\s+/)[0] || '');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.userId]);

  const greetingText = firstName
    ? `Hi ${firstName}, I'm LocoNet AI. Ask me how anything in LocoNet works.`
    : "Hi, I'm LocoNet AI. Ask me how anything in LocoNet works.";

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: 'ai', text: greetingText }]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);

  // Update initial greeting once user's first name loads
  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].role === 'ai' ? [{ role: 'ai', text: greetingText }] : prev
    );
  }, [greetingText]);

  // Keep clear of the send button on chat, rooms, and random screens
  const bottom =
    pathname.startsWith('/chat') || pathname.startsWith('/rooms') || pathname.startsWith('/random')
      ? 'bottom-24'
      : 'bottom-4';

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const ask = async (raw) => {
    const message = raw.trim();
    if (!message || loading) return;
    setMessages((m) => [...m, { role: 'user', text: message }]);
    setInput('');
    setLoading(true);
    try {
      const { data } = await api.post('/api/ai/assistant', {
        message,
        userName: firstName || undefined,
      });
      setMessages((m) => [
        ...m,
        { role: 'ai', text: data?.reply || "Sorry, I couldn't come up with an answer. Please try again." },
      ]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'ai', text: getErrorMessage(err) || 'Could not reach LocoNet AI. Please try again.' }]);
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    ask(input);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Ask LocoNet AI"
        className={`fixed right-4 ${bottom} z-[2100] flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-black/40 transition hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300`}
      >
        <Sparkles className="h-4 w-4" />
        <span className="hidden sm:inline">Ask LocoNet AI</span>
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="LocoNet AI assistant"
      className={`fixed right-4 ${bottom} z-[2100] flex h-[28rem] max-h-[75vh] w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/50 sm:w-96`}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          LocoNet AI
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close assistant"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <p
              className={
                'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ' +
                (m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-200')
              }
            >
              {m.role === 'ai' ? renderWithLinks(m.text) : m.text}
            </p>
          </div>
        ))}

        {messages.length === 1 && !loading && (
          <div className="flex flex-wrap gap-2 pt-1">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => ask(q)}
                className="rounded-full border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-indigo-500 hover:text-indigo-300"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div className="flex justify-start">
            <span className="rounded-2xl bg-slate-800 px-3 py-2 text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-slate-800 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
          placeholder="Ask about LocoNet…"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send"
          className="rounded-lg bg-indigo-600 p-2 text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

/* ───────────────────────── "Polish with AI" button ─────────────────────────
   <PolishButton text={value} type="bio" | "shout" onPolished={(newText) => ...} />
*/

export function PolishButton({ text, type, onPolished, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const run = async () => {
    const t = (text || '').trim();
    if (!t || busy) return;
    setBusy(true);
    setNote('');
    try {
      const { data } = await api.post('/api/ai/polish', { text: t, type });
      if (data?.polished) onPolished(data.polished);
      if (data?.fallback) setNote('AI is busy, only tidied the text.');
    } catch {
      setNote('Could not polish right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={`inline-flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={run}
        disabled={busy || !(text || '').trim()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500 hover:text-indigo-300 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">Polish with AI</span>
        <span className="sm:hidden">Polish</span>
      </button>
      {note && (
        <span role="status" className="text-[11px] text-slate-500">
          {note}
        </span>
      )}
    </span>
  );
}

/* ───────────────────────── "Icebreaker" button + chips ─────────────────────────
   <IcebreakerChips context={partnerName} onPick={(text) => ...} />
*/

export function IcebreakerChips({ context = '', onPick, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/api/ai/icebreaker', { context: (context || '').trim() });
      setItems(Array.isArray(data?.suggestions) ? data.suggestions : []);
    } catch {
      setError('Could not load ideas right now.');
    } finally {
      setBusy(false);
    }
  };

  const pick = (s) => {
    onPick(s);
    setItems([]);
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500 hover:text-indigo-300 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5" />}
        Icebreaker
      </button>
      {items.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => pick(s)}
          className="max-w-full rounded-full bg-indigo-600/20 px-3 py-1.5 text-left text-xs text-indigo-200 transition hover:bg-indigo-600/35"
        >
          {s}
        </button>
      ))}
      {error && <span className="text-[11px] text-red-300">{error}</span>}
    </div>
  );
}