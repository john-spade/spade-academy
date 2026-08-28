import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquare, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/corporate.css';

const formatDateTime = (value) =>
    value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

/**
 * The knowledgeable contact's answering queue.
 *
 * SB 553 expects the employer's own designated person to answer questions about
 * their plan, which is why this lives on the employer side rather than with
 * Verge staff.
 */
export function EmployerQuestionsPage() {
    const { notify } = useNotification();
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [drafts, setDrafts] = useState({});
    const [sending, setSending] = useState(null);

    const load = useCallback(async () => {
        try {
            setData(await api.questionQueue());
        } catch (err) {
            setError(errorMessage(err, 'We could not load the question queue.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const handleAnswer = async (question) => {
        const response = (drafts[question.id] ?? '').trim();
        if (!response) {
            notify({ type: 'error', message: 'Write a response before sending it.' });
            return;
        }

        setSending(question.id);
        try {
            await api.answerQuestion(question.id, response);
            notify({ type: 'success', message: `Your answer was sent to ${question.learnerName}.` });
            setDrafts((current) => ({ ...current, [question.id]: '' }));
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'Your answer could not be sent.') });
        } finally {
            setSending(null);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!data) return <LoadingScreen message="Loading questions…" />;

    const open = data.questions.filter((q) => q.status === 'OPEN');
    const answered = data.questions.filter((q) => q.status !== 'OPEN');

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Employee questions</p>
                    <h1>Questions about your plan</h1>
                    <p className="sub">
                        {open.length === 0
                            ? 'Nothing is waiting for an answer.'
                            : `${open.length} question${open.length === 1 ? '' : 's'} waiting for your response.`}
                    </p>
                </div>
            </header>

            {open.length === 0 && answered.length === 0 && (
                <div className="empty-state">
                    <MessageSquare size={28} aria-hidden="true" />
                    <p>No employee has asked a question yet.</p>
                    <p className="muted">
                        Questions submitted during training arrive here, and both the question and your answer
                        are kept with that employee&rsquo;s training record.
                    </p>
                </div>
            )}

            {open.length > 0 && (
                <section className="panel">
                    <div className="panel-head"><h2>Waiting for an answer</h2></div>
                    <ul className="question-list">
                        {open.map((question) => (
                            <li key={question.id} className="question is-open">
                                <div className="question-meta">
                                    <strong>{question.learnerName}</strong>
                                    {question.learnerJobTitle && <span> · {question.learnerJobTitle}</span>}
                                    <span> · {question.courseTitle}</span>
                                    <span className="muted"> · {formatDateTime(question.askedAt)}</span>
                                </div>
                                <blockquote>{question.question}</blockquote>

                                <label htmlFor={`answer-${question.id}`} className="sr-only">
                                    Your response to {question.learnerName}
                                </label>
                                <textarea
                                    id={`answer-${question.id}`}
                                    rows={3}
                                    value={drafts[question.id] ?? ''}
                                    onChange={(e) => setDrafts({ ...drafts, [question.id]: e.target.value })}
                                    placeholder="Answer using your own plan and site procedures…"
                                />
                                <button
                                    type="button"
                                    className="button"
                                    onClick={() => handleAnswer(question)}
                                    disabled={sending === question.id}
                                >
                                    {sending === question.id ? 'Sending…' : 'Send answer'}
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {answered.length > 0 && (
                <section className="panel">
                    <div className="panel-head"><h2>Answered</h2></div>
                    <ul className="question-list">
                        {answered.map((question) => (
                            <li key={question.id}>
                                <div className="question-meta">
                                    <CheckCircle2 size={14} aria-hidden="true" />
                                    <strong>{question.learnerName}</strong>
                                    <span> · {question.courseTitle}</span>
                                    <span className="muted"> · answered {formatDateTime(question.respondedAt)}</span>
                                </div>
                                <blockquote>{question.question}</blockquote>
                                <p className="answer">{question.response}</p>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </div>
    );
}

export default EmployerQuestionsPage;
