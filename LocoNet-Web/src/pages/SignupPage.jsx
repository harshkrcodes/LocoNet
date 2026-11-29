import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../services/api';
import { btnPrimary, inputCls } from '../utils/ui';

const Field = ({ label, children, hint }) => (
  <div>
    <label className="mb-1 block text-xs font-medium text-slate-400">{label}</label>
    {children}
    {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
  </div>
);

export default function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phoneNumber: '',
    hometown: '',
    state: '',
    organization: '',
    interests: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.password.length < 8 || form.password.length > 72) {
      setError('Password must be between 8 and 72 characters.');
      return;
    }
    if (form.phoneNumber && !/^\+?[0-9]{7,15}$/.test(form.phoneNumber.trim())) {
      setError('Phone number must be 7-15 digits, optionally prefixed with +.');
      return;
    }

    // Build UserRegistrationRequest — omit empty optionals (empty phone would fail @Pattern)
    const payload = {
      fullName: form.fullName.trim(),
      email: form.email.trim().toLowerCase(),
      password: form.password,
    };
    if (form.phoneNumber.trim()) payload.phoneNumber = form.phoneNumber.trim();
    if (form.hometown.trim()) payload.hometown = form.hometown.trim();
    if (form.state.trim()) payload.state = form.state.trim();
    if (form.organization.trim()) payload.organization = form.organization.trim();
    const interests = form.interests.split(',').map((s) => s.trim()).filter(Boolean);
    if (interests.length) payload.interests = interests;

    setLoading(true);
    try {
      await signup(payload);
      navigate('/map', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Sign up failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl shadow-black/40">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="rounded-full bg-indigo-600/20 p-3">
            <Radio className="h-6 w-6 text-indigo-400" />
          </div>
          <h1 className="text-xl font-bold">Create your account</h1>
          <p className="text-sm text-slate-400">Join LocoNet and meet people nearby.</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Full name *">
            <input required maxLength={100} value={form.fullName} onChange={set('fullName')} className={inputCls} placeholder="Aarav Sharma" />
          </Field>
          <Field label="Email *">
            <input type="email" required maxLength={150} autoComplete="email" value={form.email} onChange={set('email')} className={inputCls} placeholder="you@example.com" />
          </Field>
          <Field label="Password *" hint="8–72 characters">
            <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={set('password')} className={inputCls} />
          </Field>
          <Field label="Phone number" hint="7–15 digits, optional + prefix">
            <input type="tel" value={form.phoneNumber} onChange={set('phoneNumber')} className={inputCls} placeholder="+919876543210" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Hometown">
              <input maxLength={100} value={form.hometown} onChange={set('hometown')} className={inputCls} />
            </Field>
            <Field label="State">
              <input maxLength={100} value={form.state} onChange={set('state')} className={inputCls} />
            </Field>
          </div>

          <Field label="Organization">
            <input maxLength={150} value={form.organization} onChange={set('organization')} className={inputCls} placeholder="College / Company" />
          </Field>
          <Field label="Interests" hint="Comma separated, e.g. cricket, music, startups">
            <input value={form.interests} onChange={set('interests')} className={inputCls} />
          </Field>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
          )}

          <button type="submit" disabled={loading} className={`${btnPrimary} w-full`}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? 'Creating account…' : 'Sign up'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-400">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-400 hover:text-indigo-300">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
