import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Lock, LogOut, Save, ShieldOff, User } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { parseServerDate } from '../utils/time';
import { btnGhost, btnPrimary, inputCls } from '../utils/ui';
import GetAppButton from '../components/GetAppButton.jsx';

const Row = ({ label, value }) =>
  value ? (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="min-w-0 truncate text-right text-slate-200">{value}</span>
    </div>
  ) : null;

const Badge = ({ ok, label }) => (
  <span
    className={
      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ' +
      (ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-500')
    }
  >
    {ok ? <Check className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
    {label}
  </span>
);

export default function ProfilePage() {
  const { logout } = useAuth();
  const [me, setMe] = useState(null);
  const [blocked, setBlocked] = useState([]);
  const [contacts, setContacts] = useState([]); // [{ userId, fullName, canAudioCall, canVideoCall }]
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [edit, setEdit] = useState({ organization: '', interests: '', bio: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    const [meRes, blockedRes, inboxRes] = await Promise.allSettled([
      api.get('/api/users/me'), // UserDTO
      api.get('/api/users/blocked-list'), // UserSummaryDTO[]
      api.get('/api/inbox'), // InboxProjection[] -> people we can have call permissions with
    ]);

    if (meRes.status === 'fulfilled') {
      const u = meRes.value.data;
      setMe(u);
      setEdit({ organization: u.organization || '', interests: (u.interests || []).join(', '), bio: u.bio || '' });
    } else {
      setError(getErrorMessage(meRes.reason));
    }
    if (blockedRes.status === 'fulfilled') setBlocked(blockedRes.value.data || []);

    if (inboxRes.status === 'fulfilled') {
      const rows = (inboxRes.value.data || []).slice(0, 15);
      // GET /api/users/permissions/{targetId} -> { canAudioCall, canVideoCall }
      const perms = await Promise.allSettled(rows.map((r) => api.get(`/api/users/permissions/${r.userId}`)));
      setContacts(
        rows.map((r, i) => ({
          userId: r.userId,
          fullName: r.fullName,
          canAudioCall: perms[i].status === 'fulfilled' && !!perms[i].value.data.canAudioCall,
          canVideoCall: perms[i].status === 'fulfilled' && !!perms[i].value.data.canVideoCall,
        }))
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // PUT /api/users/profile  ProfileUpdateRequest { organization, intent, interests, bio }
  // intent is sent back unchanged so saving never wipes it.
  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const body = {
        organization: edit.organization.trim(),
        bio: edit.bio.trim(), // "" clears the bio, max 300 chars
        interests: edit.interests.split(',').map((s) => s.trim()).filter(Boolean),
      };
      if (me?.intent) body.intent = me.intent;
      const { data } = await api.put('/api/users/profile', body);
      setMe(data);
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // DELETE /api/users/unblock/{targetId}
  const unblock = async (id) => {
    setBusyId(id);
    try {
      await api.delete(`/api/users/unblock/${id}`);
      setBlocked((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-3 py-5 sm:px-4">
      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
      )}

      {/* Account */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600/25 text-xl font-bold text-indigo-300">
            {me?.fullName ? me.fullName.charAt(0).toUpperCase() : <User className="h-6 w-6" />}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold">{me?.fullName}</h1>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {me?.intent && <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-indigo-300">{me.intent}</span>}
              {me?.userTier && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-300">{me.userTier}</span>}
            </div>
          </div>
        </div>
        {me?.bio && <p className="mb-3 whitespace-pre-wrap break-words text-sm text-slate-300">{me.bio}</p>}
        <div className="divide-y divide-slate-800">
          <Row label="Email" value={me?.email} />
          <Row label="Phone" value={me?.phoneNumber} />
          <Row label="Hometown" value={[me?.hometown, me?.state].filter(Boolean).join(', ')} />
          <Row label="Home society" value={me?.defaultSocietyName} />
          <Row label="Member since" value={parseServerDate(me?.createdAt)?.toLocaleDateString()} />
        </div>
      </section>

      {/* Edit */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">Edit profile</h2>
        <form onSubmit={saveProfile} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Organization</label>
            <input value={edit.organization} onChange={(e) => setEdit((s) => ({ ...s, organization: e.target.value }))} maxLength={150} className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Bio</label>
            <textarea
              value={edit.bio}
              onChange={(e) => setEdit((s) => ({ ...s, bio: e.target.value }))}
              maxLength={300}
              rows={3}
              placeholder="A line or two about you — what you're into, what you're building…"
              className={`${inputCls} resize-none`}
            />
            <p className="mt-1 text-right text-[11px] text-slate-500">{edit.bio.length}/300 · used by AI Smart Matches</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">Interests</label>
            <input value={edit.interests} onChange={(e) => setEdit((s) => ({ ...s, interests: e.target.value }))} placeholder="cricket, music, startups" className={inputCls} />
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </button>
            {saved && <span className="text-xs text-emerald-300">Saved</span>}
          </div>
        </form>
      </section>

      <GetAppButton variant="card" />

      {/* Call permissions */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-300">Call permissions</h2>
        <p className="mb-3 text-xs text-slate-500">
          Audio unlocks after you chat with someone. Video unlocks after you complete an audio call together.
        </p>
        {contacts.length === 0 ? (
          <p className="text-sm text-slate-500">Start a conversation to see call permissions here.</p>
        ) : (
          <ul className="divide-y divide-slate-800">
            {contacts.map((c) => (
              <li key={c.userId} className="flex items-center justify-between gap-3 py-2.5">
                <span className="truncate text-sm">{c.fullName}</span>
                <div className="flex shrink-0 gap-1.5">
                  <Badge ok={c.canAudioCall} label="Audio" />
                  <Badge ok={c.canVideoCall} label="Video" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Blocked */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-300">
          <ShieldOff className="h-4 w-4" />
          Blocked users
        </h2>
        {blocked.length === 0 ? (
          <p className="text-sm text-slate-500">You haven't blocked anyone.</p>
        ) : (
          <ul className="divide-y divide-slate-800">
            {blocked.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{b.fullName}</p>
                  <p className="truncate text-xs text-slate-500">{[b.intent, b.userTier].filter(Boolean).join(' · ')}</p>
                </div>
                <button onClick={() => unblock(b.id)} disabled={busyId === b.id} className={btnGhost}>
                  {busyId === b.id && <Loader2 className="h-4 w-4 animate-spin" />}
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button
        onClick={logout}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 py-2.5 text-sm text-slate-400 transition hover:border-red-500/50 hover:text-red-300"
      >
        <LogOut className="h-4 w-4" />
        Log out
      </button>
    </div>
  );
}
