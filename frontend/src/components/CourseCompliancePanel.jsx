import { useEffect, useState } from 'react';
import { MessageCircleQuestion, Send, CalendarClock, UserRoundCheck } from 'lucide-react';
import apiClient from '../lib/api-client';
import { useAuth } from '../context/AuthContext';

export function CourseCompliancePanel({ courseId }) {
    const { user } = useAuth();
    const [data, setData] = useState(null);
    const [question, setQuestion] = useState('');
    const [responses, setResponses] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    const isAdmin = user?.role === 'ADMIN' || user?.role === 'admin';
    const load = async () => {
        if (!courseId) return;
        try {
            const response = await apiClient.get(`/compliance/courses/${courseId}`);
            setData(response.data);
        } catch (requestError) {
            setError(requestError.response?.data?.message || 'Compliance details are not available right now.');
        }
    };

    useEffect(() => { load(); }, [courseId]);

    const submitQuestion = async (event) => {
        event.preventDefault();
        if (!question.trim()) return;
        setSubmitting(true);
        setError('');
        try {
            await apiClient.post(`/compliance/courses/${courseId}/questions`, { question: question.trim() });
            setQuestion('');
            await load();
        } catch (requestError) {
            setError(requestError.response?.data?.message || 'Your question could not be sent.');
        } finally {
            setSubmitting(false);
        }
    };

    const submitResponse = async (questionId) => {
        const response = responses[questionId]?.trim();
        if (!response) return;
        setSubmitting(true);
        setError('');
        try {
            await apiClient.post(`/compliance/questions/${questionId}/answer`, { response });
            setResponses((current) => ({ ...current, [questionId]: '' }));
            await load();
        } catch (requestError) {
            setError(requestError.response?.data?.message || 'The response could not be saved.');
        } finally {
            setSubmitting(false);
        }
    };

    if (!data) return error ? <p className="notice">{error}</p> : null;
    const { course, questions } = data;
    const hasContact = course.companyContactName || course.companyContactTitle || course.companyContactMethod;

    return (
        <section className="course-compliance-panel" aria-label="Course compliance and questions" style={{ margin: '24px 0', padding: '20px', border: '1px solid #dbe3ea', borderRadius: '12px', background: '#f8fafc' }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '12px' }}>
                <MessageCircleQuestion size={22} aria-hidden="true" />
                <div>
                    <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Questions about this training</h2>
                    <p style={{ margin: '4px 0 0', color: '#475569' }}>Ask a question and receive a response from the person knowledgeable about your employer’s plan.</p>
                </div>
            </div>

            {course.requiresAnnualRetraining && (
                <p style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '14px 0' }}><CalendarClock size={18} aria-hidden="true" /> Annual training is required. This course renews every {course.renewalMonths || 12} months{course.planVersion ? ` (plan version ${course.planVersion})` : ''}.</p>
            )}

            {hasContact && (
                <div style={{ padding: '12px', borderRadius: '8px', background: '#fff', border: '1px solid #e2e8f0' }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><UserRoundCheck size={18} aria-hidden="true" /> Knowledgeable contact</strong>
                    <p style={{ margin: '6px 0 0' }}>{[course.companyContactName, course.companyContactTitle, course.companyContactMethod].filter(Boolean).join(' · ')}</p>
                </div>
            )}

            {!isAdmin && (
                <form onSubmit={submitQuestion} style={{ marginTop: '16px' }}>
                    <label htmlFor={`company-question-${courseId}`} style={{ display: 'block', fontWeight: 600, marginBottom: '6px' }}>Ask a question</label>
                    <textarea id={`company-question-${courseId}`} value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} required placeholder="Ask about your employer’s workplace-violence prevention plan or this training." style={{ width: '100%', boxSizing: 'border-box', padding: '10px' }} />
                    <button type="submit" disabled={submitting} style={{ marginTop: '8px', display: 'inline-flex', alignItems: 'center', gap: '7px' }}><Send size={16} aria-hidden="true" /> Send question</button>
                </form>
            )}

            {error && <p className="notice" role="alert">{error}</p>}
            {questions?.length > 0 && <div style={{ marginTop: '18px' }}>
                <h3 style={{ fontSize: '1rem' }}>{isAdmin ? 'Learner questions' : 'Your questions'}</h3>
                {questions.map((item) => <article key={item.id} style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #dbe3ea' }}>
                    <strong>{isAdmin && item.learnerName ? `${item.learnerName}: ` : ''}{item.question}</strong>
                    {item.response ? <p style={{ margin: '6px 0 0' }}><b>Response:</b> {item.response}</p> : isAdmin ? <div style={{ marginTop: '8px' }}><textarea rows={2} value={responses[item.id] || ''} onChange={(event) => setResponses((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Write the plan-specific response" style={{ width: '100%', boxSizing: 'border-box', padding: '8px' }} /><button type="button" disabled={submitting} onClick={() => submitResponse(item.id)} style={{ marginTop: '6px' }}>Save response</button></div> : <p style={{ margin: '6px 0 0', color: '#64748b' }}>Awaiting a response.</p>}
                </article>)}
            </div>}
        </section>
    );
}
