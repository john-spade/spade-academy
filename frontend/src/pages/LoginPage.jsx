import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ArrowRight, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/api-client';
import api from '../services/api';
import { MARKETING_HOME } from '../lib/marketing';
import '../styles/login.css';


export const LoginPage = () => {
    const [formData, setFormData] = useState({ identifier: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { login } = useAuth();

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
                        src="https://images.pexels.com/photos/5946219/pexels-photo-5946219.jpeg?auto=compress&cs=tinysrgb&w=1200"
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
                        <h2>Training that holds up<br />when someone asks.</h2>
                        <p>California compliance training for every employee.</p>
                    </div>
                </aside>

                <main className="auth-form-pane">
                    <div className="auth-form-inner">
                        <h1>Sign in</h1>
                        <p className="auth-lede">
                            New to Verge? <Link to="/signup">Create an account</Link>
                        </p>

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
                                <label htmlFor="identifier">Work email or employee ID</label>
                                <input
                                    id="identifier"
                                    type="text"
                                    autoComplete="username"
                                    value={formData.identifier}
                                    onChange={(e) => setFormData({ ...formData, identifier: e.target.value })}
                                    placeholder="you@company.com"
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
