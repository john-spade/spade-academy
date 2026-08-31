import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MessageCircle, X, Send, ArrowLeft, Plus } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import '../styles/support.css';

/** Poll rate while the widget is open. There is no socket layer in this build. */
const POLL_MS = 15000;

const when = (value) => {
    if (!value) return '';
    const date = new Date(value);
    const mins = Math.round((Date.now() - date.getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/**
 * Support chat for customers, anchored bottom-right.
 *
 * This reaches Verge, not the customer's own employer. An employee asking
 * their employer about their workplace plan uses the Q&A step inside the
 * course — that exchange is SB 553 evidence and belongs in the training
 * record, which is why the two are kept apart.
 *
 * Verge staff never see this widget: they answer from the console inbox.
 */
export const SupportWidget = () => {
    const { user, isPlatformAdmin } = useAuth();

    const [open, setOpen] = useState(false);
    const [threads, setThreads] = useState([]);
    const [unreadTotal, setUnreadTotal] = useState(0);
    const [view, setView] = useState('list');
    const [conversation, setConversation] = useState(null);
    const [draft, setDraft] = useState('');
    const [subject, setSubject] = useState('');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState(null);
    const endRef = useRef(null);

    const active = Boolean(user) && !isPlatformAdmin;

    const loadThreads = useCallback(async () => {
        if (!active) return;
        try {
            const data = await api.mySupportThreads();
            setThreads(data.threads);
            setUnreadTotal(data.unreadTotal);
        } catch {
            // The badge is an enhancement; a failure here is not worth a toast.
        }
    }, [active]);

    // The badge has to be right before the widget is ever opened, so this
    // polls whether or not the panel is showing.
    useEffect(() => {
        if (!active) return undefined;
        loadThreads();
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') loadThreads();
        }, POLL_MS);
        return () => clearInterval(timer);
    }, [active, loadThreads]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ block: 'end' });
    }, [conversation]);

    if (!active) return null;

    const openThread = async (id) => {
        setView('thread');
        setConversation(null);
        try {
            setConversation(await api.supportThread(id));
            await loadThreads();
        } catch (err) {
            setProblem(errorMessage(err, 'We could not open that conversation.'));
        }
    };

    const startThread = async (event) => {
        event.preventDefault();
        const body = draft.trim();
        if (!subject.trim() || !body) return;

        setBusy(true);
        setProblem(null);
        try {
            const { thread } = await api.createSupportThread({ subject: subject.trim(), body });
            setSubject('');
            setDraft('');
            await loadThreads();
            await openThread(thread.id);
        } catch (err) {
            setProblem(errorMessage(err, 'We could not send that message.'));
        } finally {
            setBusy(false);
        }
    };

    const sendReply = async (event) => {
        event.preventDefault();
        const body = draft.trim();
        if (!body) return;

        setBusy(true);
        setProblem(null);
        try {
            await api.sendSupportMessage(conversation.thread.id, body);
            setDraft('');
            await openThread(conversation.thread.id);
        } catch (err) {
            setProblem(errorMessage(err, 'That message could not be sent.'));
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <button
                type="button"
                className="support-launcher"
                aria-expanded={open}
                aria-label={unreadTotal > 0 ? `Support — ${unreadTotal} unread` : 'Support'}
                onClick={() => { setOpen((o) => !o); if (!open) loadThreads(); }}
            >
                {open ? <X size={20} aria-hidden="true" /> : <MessageCircle size={20} aria-hidden="true" />}
                {!open && unreadTotal > 0 && <span className="support-badge">{unreadTotal}</span>}
            </button>

            {open && (
                <section className="support-panel" aria-label="Support">
                    <header className="support-panel-head">
                        {view !== 'list' ? (
                            <button
                                type="button"
                                className="support-back"
                                onClick={() => { setView('list'); setConversation(null); setDraft(''); setProblem(null); }}
                            >
                                <ArrowLeft size={16} aria-hidden="true" /> All messages
                            </button>
                        ) : (
                            <div>
                                <strong>Verge support</strong>
                                <span>We usually reply within a business day.</span>
                            </div>
                        )}
                        <button type="button" className="support-close" onClick={() => setOpen(false)} aria-label="Close support">
                            <X size={16} aria-hidden="true" />
                        </button>
                    </header>

                    {problem && <p className="support-problem" role="alert">{problem}</p>}

                    {view === 'list' && (
                        <div className="support-body">
                            {threads.length === 0 ? (
                                <p className="support-empty">
                                    Question about the software, your account, or billing? Start a
                                    conversation and a person will answer.
                                </p>
                            ) : (
                                <ul className="support-thread-list">
                                    {threads.map((thread) => (
                                        <li key={thread.id}>
                                            <button type="button" onClick={() => openThread(thread.id)}>
                                                <span className="support-thread-top">
                                                    <strong>{thread.subject}</strong>
                                                    {thread.unread > 0 && <span className="support-dot" aria-label="unread" />}
                                                </span>
                                                <span className="support-thread-foot">
                                                    <span className={`pill status-${thread.status.toLowerCase()}`}>{thread.status}</span>
                                                    <time dateTime={thread.lastMessageAt}>{when(thread.lastMessageAt)}</time>
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            <button type="button" className="button ghost support-new" onClick={() => { setView('new'); setProblem(null); }}>
                                <Plus size={15} aria-hidden="true" /> New message
                            </button>
                        </div>
                    )}

                    {view === 'new' && (
                        <form className="support-body support-form" onSubmit={startThread}>
                            <label htmlFor="support-subject">What is this about?</label>
                            <input
                                id="support-subject"
                                value={subject}
                                required
                                placeholder="Assigning a course to a new hire"
                                onChange={(e) => setSubject(e.target.value)}
                            />
                            <label htmlFor="support-body">Your message</label>
                            <textarea
                                id="support-body"
                                rows={5}
                                value={draft}
                                required
                                placeholder="Tell us what is happening and what you expected."
                                onChange={(e) => setDraft(e.target.value)}
                            />
                            <button type="submit" className="button" disabled={busy}>
                                <Send size={15} aria-hidden="true" /> {busy ? 'Sending…' : 'Send message'}
                            </button>
                        </form>
                    )}

                    {view === 'thread' && (
                        <>
                            <div className="support-body support-messages">
                                {!conversation ? (
                                    <p className="support-empty">Loading…</p>
                                ) : (
                                    <>
                                        {conversation.messages.map((message) => (
                                            <article
                                                key={message.id}
                                                className={`chat-msg ${message.fromStaff ? 'is-theirs' : 'is-mine'}`}
                                            >
                                                <p className="chat-msg-meta">
                                                    {message.fromStaff ? 'Verge support' : 'You'}
                                                    <time dateTime={message.createdAt}> · {when(message.createdAt)}</time>
                                                </p>
                                                <p className="chat-msg-body">{message.body}</p>
                                            </article>
                                        ))}
                                        <div ref={endRef} />
                                    </>
                                )}
                            </div>
                            <form className="support-composer" onSubmit={sendReply}>
                                <label htmlFor="support-reply" className="sr-only">Your reply</label>
                                <textarea
                                    id="support-reply"
                                    rows={2}
                                    value={draft}
                                    placeholder="Write a reply…"
                                    onChange={(e) => setDraft(e.target.value)}
                                />
                                <button type="submit" className="button" disabled={busy || !draft.trim()}>
                                    <Send size={15} aria-hidden="true" />
                                </button>
                            </form>
                        </>
                    )}
                </section>
            )}
        </>
    );
};

export default SupportWidget;
