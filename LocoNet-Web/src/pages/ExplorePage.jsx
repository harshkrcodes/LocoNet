import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, ImagePlus, Loader2, MessageCircle, Plus, RefreshCw, Rocket, Store, Trash2, X } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { formatDistance, loadLocation } from '../utils/location';
import { btnGhost } from '../utils/ui';

const RADII = [
  { label: '1 km', value: 1000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];

const CATEGORIES = [
  { key: 'ALL', label: 'All' },
  { key: 'SHOP', label: 'Local Shops', icon: Store, badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  { key: 'FREELANCER', label: 'Freelancers', icon: Briefcase, badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
  { key: 'STARTUP', label: 'Startups', icon: Rocket, badge: 'bg-purple-500/20 text-purple-300 border-purple-500/30' },
];

const DESC_LIMIT = 120;
const getCatMeta = (key) => CATEGORIES.find((c) => c.key === key) || CATEGORIES[1];

const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

async function uploadToCloudinary(file) {
  if (!CLOUD_NAME || !UPLOAD_PRESET) {
    throw new Error('Cloudinary env vars are not configured.');
  }
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', UPLOAD_PRESET);
  formData.append('folder', 'loconet/listings');

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    throw new Error('Cloudinary image upload failed.');
  }
  const data = await res.json();
  return data.secure_url;
}

export default function ExplorePage() {
  const navigate = useNavigate();
  const [position] = useState(() => loadLocation());
  const [radius, setRadius] = useState(5000);
  const [category, setCategory] = useState('ALL');
  const [listings, setListings] = useState([]);
  const [expandedIds, setExpandedIds] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [formCategory, setFormCategory] = useState('SHOP');
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleExpand = (id) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const fetchListings = useCallback(async () => {
    if (!position) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/listings/nearby', {
        params: { lat: position.lat, lon: position.lon, radiusMeters: radius, category },
      });
      setListings(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [position, radius, category]);

  useEffect(() => {
    fetchListings();
  }, [fetchListings]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!position) {
      setError('Please open the Map page first so LocoNet can detect your GPS location.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      let mediaUrl = null;
      if (photoFile) {
        mediaUrl = await uploadToCloudinary(photoFile);
      }

      await api.post('/api/listings', {
        title,
        category: formCategory,
        description,
        mediaUrl,
        mediaKey: mediaUrl,
        lat: position.lat,
        lon: position.lon,
      });
      setTitle('');
      setDescription('');
      setPhotoFile(null);
      setShowForm(false);
      await fetchListings();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/api/listings/${id}`);
      setListings((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Store className="h-5 w-5 text-emerald-400" />
            Explore Nearby
          </h1>
          <p className="text-xs text-slate-400">Discover local shops, freelancers, and startups around you</p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={fetchListings} disabled={loading} className={`${btnGhost} px-3`}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => setShowForm((s) => !s)}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showForm ? 'Cancel' : 'Add Listing'}
          </button>
        </div>
      </div>

      {!position && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
          Location not set yet. Visit the <strong>Map</strong> tab once to enable GPS, then come back here.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Title (Shop / Service / Startup)</label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Chai & Snacks Corner or React Freelancer"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Category</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
              >
                <option value="SHOP">Local Shop</option>
                <option value="FREELANCER">Freelancer</option>
                <option value="STARTUP">Startup</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Description & Offer</label>
            <textarea
              required
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What do you offer, timings, pricing, or how people nearby can reach you..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-400">
              <ImagePlus className="h-3.5 w-3.5" />
              Photo (optional — uploaded to Cloudinary)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-100 hover:file:bg-slate-700"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Publish Listing
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              onClick={() => setCategory(c.key)}
              className={
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition ' +
                (category === c.key ? 'bg-indigo-600 text-white' : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-100')
              }
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1 rounded-lg bg-slate-900 p-1">
          {RADII.map((r) => (
            <button
              key={r.value}
              onClick={() => setRadius(r.value)}
              className={
                'rounded-md px-2.5 py-1 text-xs font-semibold transition ' +
                (radius === r.value ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-100')
              }
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
          No local shops, freelancers, or startups listed within {radius / 1000} km yet. Be the first to add one!
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {listings.map((item) => {
            const meta = getCatMeta(item.category);
            const Icon = meta.icon;
            const desc = item.description || '';
            const isLong = desc.length > DESC_LIMIT;
            const isExpanded = !!expandedIds[item.id];
            const visibleDesc = isLong && !isExpanded ? `${desc.slice(0, DESC_LIMIT).trimEnd()}…` : desc;
            const imageUrl = item.mediaUrl || (item.mediaKey?.startsWith('http') ? item.mediaKey : null);

            return (
              <div
                key={item.id}
                className="flex min-w-0 flex-col justify-between space-y-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 p-4"
              >
                <div className="min-w-0 space-y-2">
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt={item.title}
                      className="h-36 w-full rounded-lg object-cover"
                    />
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.badge}`}>
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDistance(item.distanceInMeters)} away
                    </span>
                  </div>

                  <div className="min-w-0">
                    <h2 className="break-words [overflow-wrap:anywhere] text-base font-semibold text-slate-100">
                      {item.title}
                    </h2>
                    <p className="truncate text-xs text-slate-400">by {item.ownerName}</p>
                  </div>

                  <div className="min-w-0">
                    <p className="whitespace-pre-line break-words [overflow-wrap:anywhere] text-sm text-slate-300">
                      {visibleDesc}
                    </p>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        className="mt-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
                      >
                        {isExpanded ? 'Show less' : 'Read more'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-2">
                  {item.mine ? (
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ) : (
                    <button
                      onClick={() => navigate(`/chat/${item.ownerId}`, { state: { name: item.ownerName, businessName: item.title } })}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Message {item.ownerName}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}