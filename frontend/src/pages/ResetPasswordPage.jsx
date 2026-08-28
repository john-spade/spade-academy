import React, { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { PasswordFields, validatePasswordPair } from '../components/Auth/PasswordFields';
import '../styles/auth.css';

/** Completes a password reset, or sets the first password on a staff-created
 *  account — both arrive here with a single-use token. */
export function ResetPasswordPage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { login } = useAuth();
    const token = params.get('token') ?? '';

    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    if (!token) {
        return (
            <div className="auth-page">
                <div className="auth-card">
                    <h1>This link is incomplete</h1>
                    <p>The reset code is missing. Request a new link from the sign-in page.</p>
                    <Link className="text-link" to="/forgot-password">Request a new link</Link>
                </div>
            </div>
        );
    }

    const handleSubmit = async (event) => {
        event.preventDefault();
        const problem = validatePasswordPair(password, confirm);
        if (problem) { setError(problem); return; }

        setError(null);
        setSubmitting(true);
        try {
            const result = await api.resetPassword(token, password);
            login(result);
            navigate('/', { replace: true });
        } catch (err) {
            setError(errorMessage(err, 'We could not reset your password.'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="auth-page">
            <form className="auth-card" onSubmit={handleSubmit}>
                <KeyRound size={28} aria-hidden="true" />
                <h1>Choose a new password</h1>
                <p className="auth-copy">Pick something you have not used on another site.</p>

                <PasswordFields
                    password={password}
                    confirm={confirm}
                    onPasswordChange={setPassword}
                    onConfirmChange={setConfirm}
                />

                {error && <p className="form-error" role="alert">{error}</p>}

                <button type="submit" className="button full" disabled={submitting}>
                    {submitting ? 'Saving…' : 'Save and sign in'}
                </button>
            </form>
        </div>
    );
}

export default ResetPasswordPage;
