import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, AlertCircle, Eye, EyeOff, Info } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api-client';
import api from '../services/api';
import { MARKETING_HOME, MARKETING_TERMS, MARKETING_PRIVACY } from '../lib/marketing';
import '../styles/login.css';


/**
 * Consumer mailbox providers.
 *
 * Used for a warning, never a block. Plenty of small California employers run
 * on Gmail, and refusing them would cost real customers to catch a typo — so
 * this nudges and gets out of the way.
 */
const CONSUMER_DOMAINS = [
    'gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com',
    'aol.com', 'live.com', 'msn.com', 'proton.me', 'protonmail.com',
];

const isConsumerEmail = (email) => {
    const domain = String(email).toLowerCase().split('@')[1];
    return Boolean(domain) && CONSUMER_DOMAINS.includes(domain);
};

const emptyPersonal = { fullName: '', email: '', password: '' };
const emptyCorporate = {
    organizationName: '', adminName: '', contactPhone: '',
    employeeCount: '', workEmail: '', password: '',
};

export function SignupPage() {
    const navigate = useNavigate();
    const { login } = useAuth();

    const [params] = useSearchParams();
    const [mode, setMode] = useState(params.get('mode') === 'corporate' ? 'corporate' : 'personal');
    const [personal, setPersonal] = useState(emptyPersonal);
    const [corporate, setCorporate] = useState(emptyCorporate);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const consumerWarning = mode === 'corporate'
        && corporate.workEmail.includes('@')
        && isConsumerEmail(corporate.workEmail);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);

        try {
            const session = mode === 'personal'
                ? await api.registerPersonal(personal)
                : await api.registerCorporate({
                    ...corporate,
                    employeeCount: Number(corporate.employeeCount) || 0,
                });
            login(session);
            navigate('/', { replace: true });
        } catch (err) {
            setError(errorMessage(err, 'We could not create your account.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-split">
            <div className="auth-shell is-reversed">
                <main className="auth-form-pane">
                    <div className="auth-form-inner is-wide">
                        <h1>Create an account</h1>
                        <p className="auth-lede">
                            Already have one? <Link to="/login">Sign in</Link>
                        </p>

                        <div className="auth-tabs" role="tablist" aria-label="Account type">
                            <button
                                type="button" role="tab"
                                aria-selected={mode === 'personal'}
                                className={`auth-tab ${mode === 'personal' ? 'is-active' : ''}`}
                                onClick={() => { setMode('personal'); setError(''); }}
                            >
                                Personal
                                <em>Training for yourself</em>
                            </button>
                            <button
                                type="button" role="tab"
                                aria-selected={mode === 'corporate'}
                                className={`auth-tab ${mode === 'corporate' ? 'is-active' : ''}`}
                                onClick={() => { setMode('corporate'); setError(''); }}
                            >
                                Corporate
                                <em>Training for your workforce</em>
                            </button>
                        </div>

                        {error && (
                            <div className="auth-error" role="alert">
                                <AlertCircle size={17} aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="auth-form" noValidate>
                            {mode === 'personal' ? (
                                <>
                                    <div className="auth-field">
                                        <label htmlFor="p-name">Full name</label>
                                        <input id="p-name" value={personal.fullName} required
                                            autoComplete="name" placeholder="Dana Ruiz"
                                            onChange={(e) => setPersonal({ ...personal, fullName: e.target.value })} />
                                    </div>
                                    <div className="auth-field">
                                        <label htmlFor="p-email">Email</label>
                                        <input id="p-email" type="email" value={personal.email} required
                                            autoComplete="email" placeholder="you@example.com"
                                            onChange={(e) => setPersonal({ ...personal, email: e.target.value })} />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="auth-grid">
                                        <div className="auth-field">
                                            <label htmlFor="c-org">Company name</label>
                                            <input id="c-org" value={corporate.organizationName} required
                                                autoComplete="organization" placeholder="Harbor Logistics"
                                                onChange={(e) => setCorporate({ ...corporate, organizationName: e.target.value })} />
                                        </div>
                                        <div className="auth-field">
                                            <label htmlFor="c-rep">Representative</label>
                                            <input id="c-rep" value={corporate.adminName} required
                                                autoComplete="name" placeholder="Alex Reyes"
                                                onChange={(e) => setCorporate({ ...corporate, adminName: e.target.value })} />
                                        </div>
                                        <div className="auth-field">
                                            <label htmlFor="c-phone">Contact number</label>
                                            <input id="c-phone" type="tel" value={corporate.contactPhone}
                                                autoComplete="tel" placeholder="(555) 010-2233"
                                                onChange={(e) => setCorporate({ ...corporate, contactPhone: e.target.value })} />
                                        </div>
                                        <div className="auth-field">
                                            <label htmlFor="c-count">Number of employees</label>
                                            <input id="c-count" type="number" min="1" value={corporate.employeeCount}
                                                placeholder="40"
                                                onChange={(e) => setCorporate({ ...corporate, employeeCount: e.target.value })} />
                                        </div>
                                    </div>

                                    <div className="auth-field">
                                        <label htmlFor="c-email">Company email</label>
                                        <input id="c-email" type="email" value={corporate.workEmail} required
                                            autoComplete="email" placeholder="you@yourcompany.com"
                                            onChange={(e) => setCorporate({ ...corporate, workEmail: e.target.value })} />
                                        {consumerWarning && (
                                            <p className="auth-hint">
                                                <Info size={14} aria-hidden="true" />
                                                That looks like a personal mailbox. A company domain is easier for your
                                                team to recognise, but this will still work.
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}

                            <div className="auth-field">
                                <label htmlFor="s-password">Password</label>
                                <div className="auth-password">
                                    <input
                                        id="s-password"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="new-password"
                                        required
                                        placeholder="At least 10 characters"
                                        value={mode === 'personal' ? personal.password : corporate.password}
                                        onChange={(e) => (mode === 'personal'
                                            ? setPersonal({ ...personal, password: e.target.value })
                                            : setCorporate({ ...corporate, password: e.target.value }))}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((value) => !value)}
                                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    >
                                        {showPassword
                                            ? <EyeOff size={17} aria-hidden="true" />
                                            : <Eye size={17} aria-hidden="true" />}
                                    </button>
                                </div>
                                <p className="auth-hint">
                                    At least 10 characters, with upper and lower case and a number.
                                </p>
                            </div>

                            <button type="submit" className="auth-submit" disabled={loading}>
                                {loading ? 'Creating…' : 'Create account'}
                            </button>

                            {/* The terms and the privacy policy live on the marketing site,
                                so this is the one place the app has to reach across. */}
                            <p className="auth-legal">
                                By creating an account you agree to the{' '}
                                <a href={MARKETING_TERMS} target="_blank" rel="noreferrer">Terms of use</a>
                                {' '}and the{' '}
                                <a href={MARKETING_PRIVACY} target="_blank" rel="noreferrer">Privacy policy</a>.
                            </p>
                        </form>

                        {mode === 'corporate' && (
                            <p className="auth-foot">
                                Your workspace opens straight away. A Verge team member confirms your seat
                                count and billing before you assign training.
                            </p>
                        )}
                    </div>
                </main>

                {/* Decorative: the form is the content. */}
                <aside className="auth-visual" aria-hidden="true">
                    <img
                        src={mode === 'corporate'
                            ? 'https://images.pexels.com/photos/5715849/pexels-photo-5715849.jpeg?auto=compress&cs=tinysrgb&w=1200'
                            : 'https://images.pexels.com/photos/7793990/pexels-photo-7793990.jpeg?auto=compress&cs=tinysrgb&w=1200'}
                        alt=""
                        loading="eager"
                    />
                    <div className="auth-visual-top">
                        <span className="auth-wordmark">VERGE</span>
                        <a className="auth-back" href={MARKETING_HOME}>
                            Back to website <ArrowRight size={14} />
                        </a>
                    </div>
                    <div className="auth-visual-caption">
                        {mode === 'corporate' ? (
                            <>
                                <h2>Know who is trained,<br />and prove it.</h2>
                                <p>Assign training, collect sign-off, export the records.</p>
                            </>
                        ) : (
                            <>
                                <h2>Compliance your team<br />can actually finish.</h2>
                                <p>California training for individuals and workforces.</p>
                            </>
                        )}
                    </div>
                </aside>
            </div>
        </div>
    );
}

export default SignupPage;
