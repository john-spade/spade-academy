import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MailWarning } from 'lucide-react';
import { signInWithCustomToken, sendEmailVerification, reload } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import { firebaseAuth, firebaseEnabled } from '../lib/firebase';
import api from '../services/api';

/** How often to re-check while the tab is open and the banner still showing. */
const POLL_MS = 10000;

/**
 * Prompts a self-registered account to confirm its address.
 *
 * Deliberately non-blocking: nothing is withheld while an address is
 * unconfirmed. It is worth revisiting before certificates are issued, since a
 * training record names the attendee and an unverified address is weaker
 * evidence that the record belongs to a real, reachable person.
 *
 * Invited accounts never see this — the invitation itself proved the address.
 *
 * Delivery goes through Firebase while the sending domain is unverified:
 * Google will deliver to any address, which our own SMTP currently cannot.
 * Falls back to the SMTP path whenever Firebase is not configured.
 */
export const EmailVerificationBanner = () => {
    const { user, refreshProfile } = useAuth();
    const [state, setState] = useState('idle');
    const checking = useRef(false);

    const useFirebase = firebaseEnabled && firebaseAuth;
    const pending = Boolean(user?.email) && !user?.emailVerifiedAt;

    /**
     * Asks the server whether Google has recorded the confirmation.
     *
     * The check is server-side on purpose: the browser is not trusted to
     * report its own verification, since that flag gates the product.
     */
    const syncVerification = useCallback(async () => {
        // The link is usually opened in a second tab, so this runs on a timer
        // and on refocus. The guard stops those overlapping.
        if (checking.current) return;
        checking.current = true;
        try {
            const current = firebaseAuth?.currentUser;
            // Refresh the cached user first, or a confirmation completed in
            // another tab is invisible until the token happens to renew.
            if (current) await reload(current).catch(() => {});

            const { verified } = await api.firebaseConfirmEmail();
            if (verified) await refreshProfile();
        } catch {
            // Nothing to tell the user: they have not asked for anything here.
        } finally {
            checking.current = false;
        }
    }, [refreshProfile]);

    /**
     * Confirmation happens on Firebase's page, in another tab. Nothing tells
     * this tab about it, so it watches for the moment the person comes back
     * and re-checks then — with a slow poll to cover staying on this tab
     * while confirming on a phone.
     */
    useEffect(() => {
        if (!useFirebase || !pending) return undefined;

        syncVerification();

        const onFocus = () => {
            if (document.visibilityState === 'visible') syncVerification();
        };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onFocus);

        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') syncVerification();
        }, POLL_MS);

        return () => {
            window.removeEventListener('focus', onFocus);
            document.removeEventListener('visibilitychange', onFocus);
            clearInterval(timer);
        };
    }, [useFirebase, pending, syncVerification]);

    if (!user || !user.email || user.emailVerifiedAt) return null;

    const resend = async () => {
        setState('sending');
        try {
            if (useFirebase) {
                const { token, alreadyVerified } = await api.firebaseMailSession();
                if (alreadyVerified) {
                    await refreshProfile();
                    return;
                }
                const credential = await signInWithCustomToken(firebaseAuth, token);
                // Google sends this one; the Admin SDK on the server can only
                // generate the link, not deliver it. The continue URL brings
                // them back here afterwards instead of stranding them on
                // Firebase's own confirmation page.
                await sendEmailVerification(credential.user, {
                    url: `${window.location.origin}/`,
                    handleCodeInApp: false,
                });
            } else {
                await api.resendEmailVerification();
            }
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
