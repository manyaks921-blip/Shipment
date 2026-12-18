import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Lock, ShieldCheck, UserPlus, Zap } from 'lucide-react';
import { api } from '../lib/api';
import type { Branch, UserProfile, UserRole } from '../../../shared/types/shipment';

interface AuthViewProps {
  branches: Branch[];
  onAuthenticated: (user: UserProfile, token: string) => void;
  onCancel?: () => void;
}

export function AuthView({ branches, onAuthenticated, onCancel }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [branch, setBranch] = useState(branches[0]?.branchName || 'Bengaluru');
  const [role, setRole] = useState<UserRole>('Employee');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .authStatus()
      .then((res) => {
        if (!active) return;
        setHasAdmin(res.hasAdmin);
        if (!res.hasAdmin) {
          setRole('Admin');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await api.register({
          name,
          email,
          password,
          branch,
          role: !hasAdmin ? role : 'Employee',
        });
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickBranchStart(targetBranch: string) {
    setError('');
    setLoading(true);
    try {
      const bytes = new Uint8Array(12);
      window.crypto.getRandomValues(bytes);
      const randomSuffix = Array.from(bytes.slice(0, 3))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const generatedPassword = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const slug = targetBranch.toLowerCase().replace(/[^a-z0-9]/g, '');
      const res = await api.register({
        name: `${targetBranch} Operator`,
        email: `${slug}.ops.${randomSuffix}@dundermifflin.in`,
        password: generatedPassword,
        branch: targetBranch,
        role: 'Employee',
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to start interactive branch session.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start py-2">
      <div className="lg:col-span-7 bg-white border border-border-beige rounded-xl shadow-xs p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-border-beige/80">
          <div>
            <h2 className="text-xl font-semibold text-forest">
              {mode === 'login' ? 'Branch Employee Sign In' : 'Create Branch Account'}
            </h2>
            <p className="text-sm text-[#5A655D] mt-1">
              {mode === 'login'
                ? 'Authenticate to dispatch shipments, update transit checkpoints, and run AI audits.'
                : 'Register your Dunder Mifflin branch credentials to access live dispatch controls.'}
            </p>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-xs font-medium text-[#5A655D] hover:text-forest whitespace-nowrap shrink-0 px-2 py-1"
            >
              Back to Workspace
            </button>
          )}
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-cream border border-border-beige/70 rounded-lg mt-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`relative px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'text-forest font-semibold'
                : 'text-[#5A655D] hover:text-forest'
            }`}
          >
            {mode === 'login' && (
              <motion.span
                layoutId="auth-mode-tab"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`relative px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'text-forest font-semibold'
                : 'text-[#5A655D] hover:text-forest'
            }`}
          >
            {mode === 'register' && (
              <motion.span
                layoutId="auth-mode-tab"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute inset-0 bg-muted-green rounded-md shadow-xs"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">
              {!hasAdmin ? 'Setup Admin / Register' : 'Register Employee'}
            </span>
          </button>
        </div>

        {!hasAdmin && mode === 'login' && (
          <div className="mt-4 p-3.5 bg-muted-green/60 border border-sage rounded-lg flex items-start justify-between gap-3">
            <div className="text-xs text-forest leading-relaxed">
              No administrator account has been claimed yet. Switch to registration to claim the
              initial Admin account for this workspace.
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setRole('Admin');
              }}
              className="px-2.5 py-1.5 text-xs font-medium bg-deep-green text-white rounded-lg hover:bg-forest whitespace-nowrap shrink-0"
            >
              Claim Admin
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-charcoal mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full px-3 py-2.5 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Assigned Branch
                  </label>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchName}>
                        {b.branchName} ({b.location})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-charcoal mb-1.5">
                    Account Role
                  </label>
                  {!hasAdmin ? (
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full px-3 py-2.5 text-sm text-charcoal border border-border-beige rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
                    >
                      <option value="Admin">Admin (First-Run Claim)</option>
                      <option value="Employee">Employee</option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value="Employee"
                      className="w-full px-3 py-2.5 text-sm border border-border-beige rounded-lg bg-cream/60 text-[#5A655D]"
                    />
                  )}
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-charcoal mb-1.5">
              Work Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="employee@dundermifflin.com"
              className="w-full px-3 py-2.5 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-charcoal mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2.5 text-sm text-charcoal border border-border-beige rounded-lg focus:outline-none focus:ring-2 focus:ring-deep-green/20 focus:border-deep-green"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-deep-green rounded-lg hover:bg-forest disabled:opacity-60 shadow-xs transition-colors"
          >
            {mode === 'login' ? (
              <>
                <Lock className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>{loading ? 'Signing In...' : 'Sign In'}</span>
              </>
            ) : !hasAdmin && role === 'Admin' ? (
              <>
                <ShieldCheck className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>{loading ? 'Creating Admin...' : 'Claim Admin & Continue'}</span>
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4 text-gold" aria-hidden="true" />
                <span>{loading ? 'Registering...' : 'Register Employee'}</span>
              </>
            )}
          </button>
        </form>
      </div>

      <aside className="lg:col-span-5 space-y-5">
        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
          <div className="pb-4 border-b border-border-beige/80 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-forest">
                Instant Interactive Branch Session
              </h3>
              <p className="text-xs text-[#5A655D] mt-0.5">
                Start a live Employee operator session in one click to test dispatches, bulk
                updates, inventory, and AI workflows
              </p>
            </div>
            <span className="w-8 h-8 rounded-lg bg-gold/20 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-[#9A7222]" aria-hidden="true" />
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {branches.map((b) => (
              <button
                key={b.branchId}
                type="button"
                disabled={loading}
                onClick={() => handleQuickBranchStart(b.branchName)}
                className="px-3 py-2 text-left text-xs border border-border-beige rounded-lg bg-cream/65 hover:bg-muted-green/55 hover:border-sage transition-colors disabled:opacity-60"
              >
                <div className="font-semibold text-forest">{b.branchName} Office</div>
                <div className="text-[11px] text-[#5A655D] mt-0.5">{b.location}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-border-beige rounded-xl shadow-xs p-6">
          <div className="pb-4 border-b border-border-beige/80">
            <h3 className="text-base font-semibold text-forest">
              Connected India Regional Hubs
            </h3>
            <p className="text-xs text-[#5A655D] mt-0.5">
              Branch operators synchronize shipments in real time across these hubs
            </p>
          </div>

          <ul className="mt-4 divide-y divide-border-beige/60">
            {branches.map((b) => (
              <li key={b.branchId} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-forest">{b.branchName}</div>
                  <div className="text-xs text-[#5A655D]">
                    {b.location} · Mgr: {b.manager}
                  </div>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-deep-green font-medium">
                  {b.branchId}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
