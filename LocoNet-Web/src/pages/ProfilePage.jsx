import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Lock, LogOut, Save, ShieldOff, User } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext.jsx';
import { formatDate } from '../utils/time';
import { btnGhost, btnPrimary, inputCls } from '../utils/ui';
import GetAppButton from '../components/GetAppButton.jsx';
import { PolishButton } from '../components/AiAssistantWidget.jsx';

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
          <Row label="Member since" value={formatDate(me?.createdAt)} />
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