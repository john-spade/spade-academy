import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import '../styles/auth.css';

export function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [sent, setSent] = useState(false);
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        setError(null);
        try {
            await api.forgotPassword(email);
            setSent(true);
        } catch (err) {
            setError(errorMessage(err, 'We could not send that link.'));
        } finally {
            setSubmitting(false);
        }
    };

    if (sent) {
        return (
            <div className="auth-page">
                <div className="auth-card">
                    <Mail size={28} aria-hidden="true" />
                    <h1>Check your email</h1>
                    {/* Deliberately does not confirm whether the address exists. */}
                    <p className="auth-copy">
                        If <strong>{email}</strong> has an account, a reset link is on its way. It expires in an hour.
                    </p>
                    <Link className="text-link" to="/login">Back to sign in</Link>
                </div>
            </div>
        );
    }

    return (
        <div className="auth-page">
            <form className="auth-card" onSubmit={handleSubmit}>
                <Mail size={28} aria-hidden="true" />
                <h1>Reset your password</h1>
                <p className="auth-copy">Enter the email you sign in with and we will send you a link.</p>

                <label htmlFor="email">Email</label>
                <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                />

                {error && <p className="form-error" role="alert">{error}</p>}

                <button type="submit" className="button full" disabled={submitting}>
                    {submitting ? 'Sending…' : 'Send the reset link'}
                </button>
                <Link className="text-link" to="/login">Back to sign in</Link>
            </form>
        </div>
    );
}

export default ForgotPasswordPage;
