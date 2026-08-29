import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ShieldX } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { MARKETING_HOME } from '../lib/marketing';
import '../styles/verify.css';

/**
 * Confirms an email address from the link in the confirmation message.
 *
 * Public: the person clicking may have opened their mail on a device that is
 * not signed in, and the token is the credential either way.
 */
export function VerifyEmailPage() {
    const [params] = useSearchParams();
    const token = params.get('token');
    const [state, setState] = useState({ status: token ? 'checking' : 'missing' });

    // React runs effects twice in development. Without this guard the
    // single-use token is spent by the first pass and the second reports it
    // as already used.
    //
    // Note there is deliberately no per-run "cancelled" flag here: the
    // development remount would set it on the only request actually in
    // flight, and the result would never be shown.
    const attempted = useRef(false);

    useEffect(() => {
        if (!token || attempted.current) return;
        attempted.current = true;

        api.verifyEmail(token)
            .then(() => setState({ status: 'confirmed' }))
            .catch((err) => setState({
                status: 'failed',
                message: errorMessage(err, 'We could not confirm this address.'),
            }));
    }, [token]);

    return (
        <div className="verify-page">
            <div className="verify-card">
                <p className="brand">Verge Academy</p>

                {state.status === 'checking' && (
                    <p className="verify-status">Confirming your email address…</p>
                )}

                {state.status === 'confirmed' && (
                    <>
                        <ShieldCheck size={38} aria-hidden="true" />
                        <h1>Email confirmed</h1>
                        <p className="verify-status">
                            Your address is confirmed. Training records issued to you will carry it.
                        </p>
                        <p className="verify-foot"><Link to="/">Go to your dashboard</Link></p>
                    </>
                )}

                {(state.status === 'failed' || state.status === 'missing') && (
                    <>
                        <ShieldX size={38} aria-hidden="true" />
                        <h1>This link did not work</h1>
                        <p className="verify-status">
                            {state.status === 'missing'
                                ? 'This confirmation link is incomplete.'
                                : state.message}
                        </p>
                        <p className="verify-status">
                            Sign in and use the banner at the top of your dashboard to send a fresh one.
                        </p>
                        <p className="verify-foot">
                            <Link to="/login">Sign in</Link>
                            {' · '}
                            <a href={MARKETING_HOME}>Back to vergeacademy.com</a>
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}

export default VerifyEmailPage;
