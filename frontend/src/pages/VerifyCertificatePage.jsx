import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, ShieldX } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import '../styles/verify.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : null;

/**
 * Public certificate verification, reached from the QR code on the certificate.
 *
 * This route did not exist before, so every printed QR code led to the login
 * screen. It is intentionally public and shows only what a verifier needs.
 */
export function VerifyCertificatePage() {
    const { code } = useParams();
    const [state, setState] = useState({ status: 'loading' });

    useEffect(() => {
        let cancelled = false;
        api.verifyCertificate(code)
            .then((data) => { if (!cancelled) setState({ status: 'found', data }); })
            .catch((err) => {
                if (cancelled) return;
                setState({
                    status: err?.response?.status === 404 ? 'missing' : 'error',
                    message: errorMessage(err, 'We could not check this certificate.'),
                });
            });
        return () => { cancelled = true; };
    }, [code]);

    return (
        <div className="verify-page">
            <div className="verify-card">
                <p className="brand">Verge Academy</p>

                {state.status === 'loading' && <p className="verify-status">Checking certificate {code}…</p>}

                {state.status === 'missing' && (
                    <>
                        <ShieldX size={40} className="icon bad" aria-hidden="true" />
                        <h1>No matching certificate</h1>
                        <p>Code <code>{code}</code> does not match any certificate we have issued.</p>
                    </>
                )}

                {state.status === 'error' && (
                    <>
                        <ShieldAlert size={40} className="icon warn" aria-hidden="true" />
                        <h1>We could not check this right now</h1>
                        <p>{state.message}</p>
                    </>
                )}

                {state.status === 'found' && (
                    <>
                        {state.data.expired ? (
                            <ShieldAlert size={40} className="icon warn" aria-hidden="true" />
                        ) : (
                            <ShieldCheck size={40} className="icon good" aria-hidden="true" />
                        )}

                        <h1>{state.data.expired ? 'Certificate has expired' : 'Certificate is valid'}</h1>

                        <dl className="verify-details">
                            <div><dt>Issued to</dt><dd>{state.data.userName}</dd></div>
                            <div><dt>Course</dt><dd>{state.data.courseTitle}</dd></div>
                            <div><dt>Completed</dt><dd>{formatDate(state.data.issuedAt)}</dd></div>
                            {state.data.expiresAt && (
                                <div><dt>{state.data.expired ? 'Expired' : 'Valid until'}</dt><dd>{formatDate(state.data.expiresAt)}</dd></div>
                            )}
                            {state.data.facilitatorName && (
                                <div><dt>Delivered by</dt><dd>{state.data.facilitatorName}</dd></div>
                            )}
                            {state.data.facilitatorQualifications && (
                                <div><dt>Qualifications</dt><dd>{state.data.facilitatorQualifications}</dd></div>
                            )}
                            <div><dt>Certificate code</dt><dd><code>{state.data.certCode}</code></dd></div>
                        </dl>

                        {state.data.expired && (
                            <p className="verify-note">
                                This training requires annual renewal. The holder should complete the current cycle.
                            </p>
                        )}
                    </>
                )}

                <p className="verify-footer">
                    A Certificate of Completion documents course completion. It is not a government licence,
                    registration, or professional certification unless the applicable program expressly states otherwise.
                </p>
            </div>
        </div>
    );
}

export default VerifyCertificatePage;
