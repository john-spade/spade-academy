import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { PasswordFields, validatePasswordPair } from '../components/Auth/PasswordFields';
import '../styles/auth.css';

/**
 * Where an account holding a placeholder credential is sent.
 *
 * Reached when someone is signed in but has never chosen a password — for
 * example a staff-created account. Nothing else in the app is reachable until
 * this is done.
 */
export function SetPasswordPage() {
    const { user, refreshProfile, logout } = useAuth();
    const navigate = useNavigate();

    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const problem = validatePasswordPair(password, confirm);
        if (problem) { setError(problem); return; }

        setError(null);
        setSubmitting(true);
        try {
            // An invited account has no old password to prove, so none is sent.
            await api.changePassword(undefined, password);
            await refreshProfile();
            navigate('/', { replace: true });
        } catch (err) {
            setError(errorMessage(err, 'We could not set your password.'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="auth-page">
            <form className="auth-card" onSubmit={handleSubmit}>
                <KeyRound size={28} aria-hidden="true" />
                <h1>Choose your password</h1>
                <p className="auth-copy">
                    Your account was created for you, {user?.fullName?.split(' ')[0] ?? 'there'}. Pick a password
                    before you continue.
                </p>

                <PasswordFields
                    password={password}
                    confirm={confirm}
                    onPasswordChange={setPassword}
                    onConfirmChange={setConfirm}
                />

                {error && <p className="form-error" role="alert">{error}</p>}

                <button type="submit" className="button full" disabled={submitting}>
                    {submitting ? 'Saving…' : 'Save and continue'}
                </button>
                <button type="button" className="text-link" onClick={logout}>Sign out instead</button>
            </form>
        </div>
    );
}

export default SetPasswordPage;
