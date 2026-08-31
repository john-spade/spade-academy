import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Inbox, AlertTriangle, Send, CheckCircle2, Building2, Mail, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/support.css';

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'OPEN', label: 'Needs a reply' },
    { key: 'PENDING', label: 'Waiting on customer' },
    { key: 'RESOLVED', label: 'Resolved' },
];

/** Poll rate while the tab is open. There is no socket layer in this build. */
const POLL_MS = 20000;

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
 * Verge staff answering customer support.
 *
 * Distinct from the employer's own Q&A screen: there, an employer answers
 * their own employees about their own workplace plan and the exchange is
 * compliance evidence. This is the software helpdesk, and nothing here is
 * part of a training record.
 */
export function SupportInboxPage() {
    const { notify } = useNotification();

    const [filter, setFilter] = useState('all');
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [activeId, setActiveId] = useState(null);
    const [conversation, setConversation] = useState(null);
    const [reply, setReply] = useState('');
    const [sending, setSending] = useState(false);
    const endRef = useRef(null);

    const loadInbox = useCallback(async () => {
        try {
            setData(await api.supportInbox(filter === 'all' ? undefined : filter));
        } catch (err) {
            setError(errorMessage(err, 'We could not load the inbox.'));
        }
    }, [filter]);

    const openThread = useCallback(async (id) => {
        setActiveId(id);
        setConversation(null);
        try {
            setConversation(await api.supportThread(id));
            // Opening marks it read server-side, so the badge has to be re-read.
            await loadInbox();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'We could not open that conversation.') });
        }
    }, [loadInbox, notify]);

    useEffect(() => { loadInbox(); }, [loadInbox]);

    // Someone watching the inbox expects new messages to appear without
    // reaching for reload.
    useEffect(() => {
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') loadInbox();
        }, POLL_MS);
        return () => clearInterval(timer);
    }, [loadInbox]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ block: 'end' });
    }, [conversation]);

    const send = async (event) => {
        event.preventDefault();
        const body = reply.trim();
        if (!body) return;

        setSending(true);
        try {
            await api.sendSupportMessage(activeId, body);
            setReply('');
            await openThread(activeId);
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That reply could not be sent.') });
        } finally {
            setSending(false);
        }
    };

    const setStatus = async (status) => {
        try {
            await api.setSupportThreadStatus(activeId, status);
            notify({ type: 'success', message: `Marked ${status.toLowerCase()}.` });
            await Promise.all([loadInbox(), openThread(activeId)]);
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That change could not be saved.') });
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!data) return <LoadingScreen message="Loading the inbox…" />;

    return (
        <div className="catalog-page">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Verge operations</p>
                    <h1>Support inbox</h1>
                    <p className="page-sub">
                        {data.counts.waitingOnUs > 0
                            ? `${data.counts.waitingOnUs} conversation${data.counts.waitingOnUs === 1 ? '' : 's'} waiting on a reply`
                            : 'Nothing is waiting on a reply.'}
                    </p>
                </div>
                <div className="head-actions">
                    <button type="button" className="button ghost" onClick={loadInbox}>
                        <RefreshCw size={15} aria-hidden="true" /> Refresh
                    </button>
                </div>
            </header>

            <div className="filter-row">
                {FILTERS.map((option) => (
                    <button
                        key={option.key}
                        type="button"
                        className={`chip ${filter === option.key ? 'is-active' : ''}`}
                        onClick={() => setFilter(option.key)}
                    >
                        {option.label}
                    </button>
                ))}
            </div>

            {data.threads.length === 0 ? (
                <div className="empty-state">
                    <Inbox size={28} aria-hidden="true" />
                    <p>No conversations here.</p>
                </div>
            ) : (
                <div className="inbox-layout">
                    <ul className="inbox-list">
                        {data.threads.map((thread) => (
                            <li key={thread.id}>
                                <button
                                    type="button"
                                    className={`inbox-item ${activeId === thread.id ? 'is-active' : ''} ${thread.unread > 0 ? 'is-unread' : ''}`}
                                    onClick={() => openThread(thread.id)}
                                >
                                    <span className="inbox-item-top">
                                        <strong>{thread.subject}</strong>
                                        {thread.unread > 0 && <span className="inbox-dot" aria-label={`${thread.unread} unread`} />}
                                    </span>
                                    <span className="inbox-item-who">
                                        {thread.userName}
                                        {thread.organizationName && (
                                            <> · <Building2 size={11} aria-hidden="true" /> {thread.organizationName}</>
                                        )}
                                    </span>
                                    <span className="inbox-item-preview">{thread.preview}</span>
                                    <span className="inbox-item-foot">
                                        <span className={`pill status-${thread.status.toLowerCase()}`}>{thread.status}</span>
                                        <time dateTime={thread.lastMessageAt}>{when(thread.lastMessageAt)}</time>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>

                    <section className="panel inbox-thread">
                        {!activeId ? (
                            <div className="empty-state">
                                <Mail size={26} aria-hidden="true" />
                                <p>Choose a conversation to read it.</p>
                            </div>
                        ) : !conversation ? (
                            <div className="empty-state"><p>Loading…</p></div>
                        ) : (
                            <>
                                <div className="panel-head">
                                    <div>
                                        <h2>{conversation.thread.subject}</h2>
                                        <p className="muted">
                                            <span className={`pill status-${conversation.thread.status.toLowerCase()}`}>
                                                {conversation.thread.status}
                                            </span>
                                        </p>
                                    </div>
                                    <div className="head-actions">
                                        {conversation.thread.status !== 'RESOLVED' ? (
                                            <button type="button" className="button ghost tiny" onClick={() => setStatus('RESOLVED')}>
                                                <CheckCircle2 size={14} aria-hidden="true" /> Resolve
                                            </button>
                                        ) : (
                                            <button type="button" className="button ghost tiny" onClick={() => setStatus('OPEN')}>
                                                Reopen
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="message-scroll">
                                    {conversation.messages.map((message) => (
                                        <article
                                            key={message.id}
                                            className={`chat-msg ${message.fromStaff ? 'is-mine' : 'is-theirs'}`}
                                        >
                                            <p className="chat-msg-meta">
                                                {message.fromStaff ? `${message.senderName} · Verge` : message.senderName}
                                                <time dateTime={message.createdAt}> · {when(message.createdAt)}</time>
                                            </p>
                                            <p className="chat-msg-body">{message.body}</p>
                                        </article>
                                    ))}
                                    <div ref={endRef} />
                                </div>

                                <form className="message-composer" onSubmit={send}>
                                    <label htmlFor="reply" className="sr-only">Your reply</label>
                                    <textarea
                                        id="reply"
                                        rows={3}
                                        value={reply}
                                        placeholder="Write a reply…"
                                        onChange={(e) => setReply(e.target.value)}
                                    />
                                    <button type="submit" className="button" disabled={sending || !reply.trim()}>
                                        <Send size={15} aria-hidden="true" /> {sending ? 'Sending…' : 'Send'}
                                    </button>
                                </form>
                            </>
                        )}
                    </section>
                </div>
            )}
        </div>
    );
}

export default SupportInboxPage;
