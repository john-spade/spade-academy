import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api-client';
import api from '../services/api';
import { MARKETING_HOME } from '../lib/marketing';
import { isStaffHost, customerOrigin } from '../lib/host';
import '../styles/login.css';


export const LoginPage = () => {
    const [formData, setFormData] = useState({ identifier: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { login } = useAuth();

    // Which entry point they came through. This never changes how the
    // credentials are checked — the account itself decides what it is — it
    // only confirms they are on the right door and adjusts the wording.
    const account = params.get('account') === 'corporate' ? 'corporate' : null;

    // The staff console is a different site on its own hostname. Its sign-in
    // has no personal/corporate choice and no way to create an account: staff
    // accounts are issued, never self-served.
    const staff = isStaffHost();

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);

        try {
            // The API returns the whole session; AuthContext decides where the
            // account belongs, so this no longer routes by role itself.
            const session = await api.login(formData.identifier, formData.password);
            login(session);
            navigate('/', { replace: true });
        } catch (err) {
            setError(errorMessage(err, 'We could not sign you in. Check your details and try again.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-split">
            <div className="auth-shell">
                {/* Decorative: the form is the content, so this pane is hidden
                    from assistive tech and dropped entirely on small screens. */}
                <aside className="auth-visual" aria-hidden="true">
                    <img
                        src={staff
                            ? 'https://images.pexels.com/photos/3182812/pexels-photo-3182812.jpeg?auto=compress&cs=tinysrgb&w=1200'
                            : account === 'corporate'
                                ? 'https://images.pexels.com/photos/5946219/pexels-photo-5946219.jpeg?auto=compress&cs=tinysrgb&w=1200'
                                : 'https://images.pexels.com/photos/8297137/pexels-photo-8297137.jpeg?auto=compress&cs=tinysrgb&w=1200'}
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
                        {staff ? (
                            <>
                                <h2>The console behind<br />the compliance.</h2>
                                <p>Verge Academy staff only.</p>
                            </>
                        ) : account === 'corporate' ? (
                            <>
                                <h2>Know who is trained,<br />and prove it.</h2>
                                <p>Your workforce, your written plan, your records.</p>
                            </>
                        ) : (
                            <>
                                <h2>Training that holds up<br />when someone asks.</h2>
                                <p>California compliance training for every employee.</p>
                            </>
                        )}
                    </div>
                </aside>

                <main className="auth-form-pane">
                    <div className="auth-form-inner">
                        <p className="eyebrow auth-eyebrow">
                            {staff ? 'Verge staff' : account === 'corporate' ? 'Corporate account' : 'Personal account'}
                        </p>
                        <h1>{staff ? 'Operator console' : 'Sign in'}</h1>
                        {staff ? (
                            <p className="auth-lede">
                                Looking for your own training?{' '}
                                <a href={customerOrigin()}>Verge Academy is over here</a>.
                            </p>
                        ) : (
                            <>
                                <p className="auth-lede">
                                    {account === 'corporate'
                                        ? <>Not a workforce account? <Link to="/login?account=personal">Sign in personally</Link></>
                                        : <>Managing a workforce? <Link to="/login?account=corporate">Sign in as an organization</Link></>}
                                </p>
                                <p className="auth-lede">
                                    New to Verge? <Link to={`/signup${account === 'corporate' ? '?mode=corporate' : ''}`}>Create an account</Link>
                                </p>
                            </>
                        )}

                        {params.get('expired') && !error && (
                            <div className="auth-notice">
                                <AlertCircle size={17} aria-hidden="true" />
                                <span>Your session timed out. Sign in again to carry on.</span>
                            </div>
                        )}

                        {error && (
                            <div className="auth-error" role="alert">
                                <AlertCircle size={17} aria-hidden="true" />
                                <span>{error}</span>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="auth-form" noValidate>
                            <div className="auth-field">
                                <label htmlFor="identifier">
                                    {account === 'corporate' ? 'Work email or employee ID' : 'Email address'}
                                </label>
                                <input
                                    id="identifier"
                                    type="text"
                                    autoComplete="username"
                                    value={formData.identifier}
                                    onChange={(e) => setFormData({ ...formData, identifier: e.target.value })}
                                    placeholder={account === 'corporate' ? 'you@company.com' : 'you@example.com'}
                                    required
                                />
                            </div>

                            <div className="auth-field">
                                <label htmlFor="password">Password</label>
                                <div className="auth-password">
                                    <input
                                        id="password"
                                        type={showPassword ? 'text' : 'password'}
                                        autoComplete="current-password"
                                        value={formData.password}
                                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                        placeholder="Enter your password"
                                        required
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
                            </div>

                            <div className="auth-row">
                                <Link className="auth-forgot" to="/forgot-password">Forgot your password?</Link>
                            </div>

                            <button type="submit" className="auth-submit" disabled={loading}>
                                {loading ? 'Signing in…' : 'Sign in'}
                            </button>
                        </form>

                        <p className="auth-foot">
                            Verge Academy is operated by Spade Security Services.
                            <br />
                            &copy; {new Date().getFullYear()} Spade Security Services
                        </p>
                    </div>
                </main>
            </div>
        </div>
    );
};

export default LoginPage;
