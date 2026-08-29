import React, { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { MARKETING_HOME } from '../lib/marketing';
import '../styles/verify.css';

/**
 * Public entry point for certificate verification.
 *
 * The marketing site's lookup form is a plain GET form, so it can only ever
 * produce /verify-certificate?code=… — never a path segment. Without this
 * route that URL fell through to the catch-all and bounced anyone checking a
 * certificate to the sign-in screen, which is the opposite of what the page
 * promises. Here we accept the query form and hand off to the real page.
 *
 * Landing here with no code at all shows the lookup form rather than an error.
 */
export function VerifyCertificateEntry() {
    const [params] = useSearchParams();
    const [code, setCode] = useState('');

    const supplied = (params.get('code') ?? '').trim();
    if (supplied) {
        return <Navigate to={`/verify-certificate/${encodeURIComponent(supplied)}`} replace />;
    }

    const submit = (event) => {
        event.preventDefault();
        const trimmed = code.trim();
        if (trimmed) window.location.assign(`/verify-certificate/${encodeURIComponent(trimmed)}`);
    };

    return (
        <div className="verify-page">
            <div className="verify-card">
                <p className="brand">Verge Academy</p>
                <ShieldCheck size={38} aria-hidden="true" />
                <h1>Verify a certificate</h1>
                <p className="verify-status">
                    Enter the code printed on the certificate. No account is needed.
                </p>

                <form className="verify-form" onSubmit={submit}>
                    <label htmlFor="cert-code">Certificate code</label>
                    <input
                        id="cert-code"
                        name="code"
                        type="text"
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        placeholder="VRG-2026-A1B2C3D4E5"
                        autoComplete="off"
                        required
                    />
                    <button type="submit">Verify certificate</button>
                </form>

                <p className="verify-foot">
                    <a href={MARKETING_HOME}>Back to vergeacademy.com</a>
                </p>
            </div>
        </div>
    );
}

export default VerifyCertificateEntry;
