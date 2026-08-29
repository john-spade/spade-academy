import React, { useState } from 'react';
import { MailWarning } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

/**
 * Prompts a self-registered account to confirm its address.
 *
 * Deliberately non-blocking: nothing is withheld while an address is
 * unconfirmed. It is worth revisiting before certificates are issued, since a
 * training record names the attendee and an unverified address is weaker
 * evidence that the record belongs to a real, reachable person.
 *
 * Invited accounts never see this — the invitation itself proved the address.
 */
export const EmailVerificationBanner = () => {
    const { user } = useAuth();
    const [state, setState] = useState('idle');

    if (!user || !user.email || user.emailVerifiedAt) return null;

    const resend = async () => {
        setState('sending');
        try {
            await api.resendEmailVerification();
            setState('sent');
        } catch {
            setState('failed');
        }
    };

    return (
        <div className="verify-banner" role="status">
            <MailWarning size={18} aria-hidden="true" />
            <p>
                Confirm your email address so your training records reach you.
                We sent a link to <strong>{user.email}</strong>.
            </p>
            {state === 'sent' ? (
                <span className="verify-banner-done">New link sent</span>
            ) : (
                <button type="button" onClick={resend} disabled={state === 'sending'}>
                    {state === 'sending' ? 'Sending…' : state === 'failed' ? 'Try again' : 'Resend link'}
                </button>
            )}
        </div>
    );
};

export default EmailVerificationBanner;
