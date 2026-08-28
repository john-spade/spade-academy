import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, CheckCircle2, AlertTriangle, ArrowDown } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/plan.css';

/** Reading time we expect before a sign-off is credible. Mirrors the server. */
const MINIMUM_SECONDS = 15;

/**
 * The Workplace Violence Prevention Plan viewer and digital sign-off.
 *
 * SB 553 training is only valid when employees have been trained on their own
 * employer's written plan, so this gates the course modules. The evidence
 * recorded is deliberately modest but honest: that the reader reached the end,
 * how long they spent, and their typed name.
 */
export function PlanReviewPage() {
    const { user, refreshProfile } = useAuth();
    const navigate = useNavigate();

    const [state, setState] = useState(null);
    const [error, setError] = useState(null);
    const [activeIndex, setActiveIndex] = useState(0);
    const [reachedEnd, setReachedEnd] = useState(false);
    const [seconds, setSeconds] = useState(0);
    const [typedName, setTypedName] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState(null);

    const scrollRef = useRef(null);

    const load = useCallback(async () => {
        try {
            setState(await api.myPlanRequirement());
        } catch (err) {
            setError(errorMessage(err, 'We could not load your workplace plan.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    // Time spent on the document. Only counts while the tab is visible, so
    // leaving it open in the background earns nothing.
    useEffect(() => {
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') setSeconds((value) => value + 1);
        }, 1000);
        return () => clearInterval(timer);
    }, [activeIndex]);

    // Reset the gate whenever a different document is opened.
    useEffect(() => {
        setReachedEnd(false);
        setSeconds(0);
        setTypedName('');
        setFormError(null);
        scrollRef.current?.scrollTo({ top: 0 });
    }, [activeIndex]);

    const handleScroll = (event) => {
        const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
        // 24px of slack: sub-pixel rounding otherwise makes the end unreachable.
        if (scrollTop + clientHeight >= scrollHeight - 24) setReachedEnd(true);
    };

    if (error) {
        return (
            <div className="page-state error">
                <AlertTriangle size={24} aria-hidden="true" />
                <p>{error}</p>
            </div>
        );
    }

    if (!state) return <LoadingScreen message="Loading your workplace plan…" />;

    if (!state.documents?.length) {
        return (
            <div className="plan-page">
                <div className="page-state">
                    <FileText size={28} aria-hidden="true" />
                    <h1>No plan published yet</h1>
                    <p>
                        {state.message
                            || 'Your employer has not published a Workplace Violence Prevention Plan yet. You will be asked to review it here once they do.'}
                    </p>
                    <button type="button" className="button" onClick={() => navigate('/')}>Back to your training</button>
                </div>
            </div>
        );
    }

    const documents = state.documents;
    const active = documents[activeIndex];
    const alreadySigned = active.acknowledged;
    const secondsRemaining = Math.max(0, MINIMUM_SECONDS - seconds);
    const canSign = reachedEnd && secondsRemaining === 0 && typedName.trim().length > 1;

    const handleSubmit = async (event) => {
        event.preventDefault();
        setFormError(null);
        setSubmitting(true);
        try {
            const result = await api.acknowledgePlan({
                versionId: active.versionId,
                scrolledToEnd: true,
                secondsOnDocument: seconds,
                typedFullName: typedName.trim(),
            });
            await Promise.all([load(), refreshProfile()]);
            const outstanding = documents.filter((doc, index) => index !== activeIndex && !doc.acknowledged);
            if (outstanding.length > 0) {
                setActiveIndex(documents.findIndex((doc) => doc === outstanding[0]));
            } else {
                navigate('/', { state: { flash: result.message } });
            }
        } catch (err) {
            setFormError(errorMessage(err, 'We could not record your sign-off.'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="plan-page">
            <header className="plan-head">
                <p className="eyebrow">Required review</p>
                <h1>{active.title}</h1>
                <p className="sub">
                    Version {active.versionLabel} · published{' '}
                    {new Date(active.publishedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </p>
            </header>

            {documents.length > 1 && (
                <nav className="plan-tabs" aria-label="Documents to review">
                    {documents.map((doc, index) => (
                        <button
                            key={doc.versionId}
                            type="button"
                            className={`plan-tab ${index === activeIndex ? 'is-active' : ''}`}
                            onClick={() => setActiveIndex(index)}
                            aria-current={index === activeIndex ? 'true' : undefined}
                        >
                            {doc.title}
                            {doc.acknowledged && <CheckCircle2 size={14} aria-label="Signed" />}
                        </button>
                    ))}
                </nav>
            )}

            <div className="plan-viewer" ref={scrollRef} onScroll={handleScroll} tabIndex={0}>
                {active.contentText ? (
                    <article className="plan-text">
                        {active.contentText.split(/\n{2,}/).map((paragraph, index) => (
                            <p key={index}>{paragraph}</p>
                        ))}
                    </article>
                ) : active.fileUrl ? (
                    <div className="plan-file">
                        <FileText size={32} aria-hidden="true" />
                        <p>{active.fileName || 'Your employer’s written plan'}</p>
                        <a className="button" href={active.fileUrl} target="_blank" rel="noopener noreferrer">
                            Open the document
                        </a>
                        <p className="hint">
                            Open and read the document, then scroll to the bottom of this page to sign off.
                        </p>
                        <div className="file-spacer" aria-hidden="true" />
                    </div>
                ) : (
                    <p>This version has no readable content. Contact your administrator.</p>
                )}
                <div className="plan-end-marker">You have reached the end of the plan.</div>
            </div>

            {!reachedEnd && (
                <p className="scroll-hint">
                    <ArrowDown size={16} aria-hidden="true" /> Scroll to the end of the plan to continue.
                </p>
            )}

            {alreadySigned ? (
                <div className="callout callout-good">
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <p>You have already signed off on this version. No further action is needed.</p>
                </div>
            ) : (
                <form className="signoff" onSubmit={handleSubmit}>
                    <h2>Sign off</h2>
                    <p className="signoff-copy">
                        By typing your name you confirm you have read this plan and had the chance to ask
                        questions about it. This record is kept as part of your training file.
                    </p>

                    <label htmlFor="typed-name">
                        Type your full name, exactly as it appears on your account
                        <span className="field-hint">{user?.fullName}</span>
                    </label>
                    <input
                        id="typed-name"
                        type="text"
                        value={typedName}
                        onChange={(event) => setTypedName(event.target.value)}
                        autoComplete="off"
                        disabled={!reachedEnd}
                        placeholder={reachedEnd ? user?.fullName : 'Read the plan first'}
                    />

                    {formError && <p className="form-error" role="alert">{formError}</p>}

                    <button type="submit" className="button" disabled={!canSign || submitting}>
                        {submitting ? 'Recording…' : 'Sign off and unlock my training'}
                    </button>

                    {!canSign && reachedEnd && secondsRemaining > 0 && (
                        <p className="hint">Take another {secondsRemaining} second{secondsRemaining === 1 ? '' : 's'} to review before signing.</p>
                    )}
                </form>
            )}
        </div>
    );
}

export default PlanReviewPage;
