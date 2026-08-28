import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { PasswordFields, validatePasswordPair } from '../components/Auth/PasswordFields';
import '../styles/auth.css';

/**
 * Where an emailed invitation lands. The employee sets their own password here;
 * there is no shared or default credential to hand out.
 */
export function AcceptInvitePage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { login } = useAuth();
    const token = params.get('token') ?? '';

    const [invite, setInvite] = useState(null);
    const [loadError, setLoadError] = useState(null);
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [formError, setFormError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!token) {
            setLoadError('This link is missing its invitation code. Ask your administrator to resend it.');
            return;
        }
        api.inspectInvite(token)
            .then(setInvite)
            .catch((err) => setLoadError(errorMessage(err, 'This invitation link is not valid.')));
    }, [token]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const problem = validatePasswordPair(password, confirm);
        if (problem) { setFormError(problem); return; }

        setFormError(null);
        setSubmitting(true);
        try {
            const result = await api.acceptInvite(token, password);
            login(result);
            navigate('/', { replace: true });
        } catch (err) {
            setFormError(errorMessage(err, 'We could not set up your account.'));
        } finally {
            setSubmitting(false);
        }
    };

    if (loadError) {
        return (
            <div className="auth-page">
                <div className="auth-card">
                    <AlertTriangle size={28} aria-hidden="true" />
                    <h1>This invitation cannot be used</h1>
                    <p>{loadError}</p>
                    <Link className="text-link" to="/login">Go to sign in</Link>
                </div>
            </div>
        );
    }

    if (!invite) return <LoadingScreen message="Checking your invitation…" />;

    return (
        <div className="auth-page">
            <form className="auth-card" onSubmit={handleSubmit}>
                <ShieldCheck size={28} aria-hidden="true" />
                <p className="eyebrow">{invite.organizationName}</p>
                <h1>Welcome, {invite.fullName.split(' ')[0]}</h1>
                <p className="auth-copy">
                    Your employer assigned you required workplace training. Choose a password to get started —
                    you will sign in with <strong>{invite.email}</strong>.
                </p>

                <PasswordFields
                    password={password}
                    confirm={confirm}
                    onPasswordChange={setPassword}
                    onConfirmChange={setConfirm}
                    autoComplete="new-password"
                />

                {formError && <p className="form-error" role="alert">{formError}</p>}

                <button type="submit" className="button full" disabled={submitting}>
                    {submitting ? 'Setting up…' : 'Set my password and continue'}
                </button>
            </form>
        </div>
    );
}

export default AcceptInvitePage;
