import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, X } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import '../styles/quizModal.css';

/**
 * Module assessment.
 *
 * Questions arrive already structured from the API, with the correct answers
 * stripped server-side — the previous version parsed options out of the
 * question text, which is why answer keys had to be shipped to the browser.
 */
export function QuizModal({ moduleId, onClose, onPassed }) {
    const [quiz, setQuiz] = useState(null);
    const [answers, setAnswers] = useState({});
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        api.getModuleQuiz(moduleId)
            .then((data) => { if (!cancelled) setQuiz(data); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load the assessment.')); });
        return () => { cancelled = true; };
    }, [moduleId]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        const unanswered = quiz.questions.filter((question) => !answers[question.id]);
        if (unanswered.length > 0) {
            setError(`Answer all ${quiz.questions.length} questions before submitting.`);
            return;
        }

        setError(null);
        setSubmitting(true);
        try {
            const payload = quiz.questions.map((question) => ({
                questionId: question.id,
                optionId: answers[question.id],
            }));
            const outcome = await api.submitModuleQuiz(moduleId, payload);
            setResult(outcome);
            if (outcome.passed) setTimeout(() => onPassed?.(), 1600);
        } catch (err) {
            setError(errorMessage(err, 'Your answers could not be submitted.'));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="quiz-overlay" role="dialog" aria-modal="true" aria-label="Module assessment">
            <div className="quiz-modal">
                <button type="button" className="quiz-close" onClick={onClose} aria-label="Close the assessment">
                    <X size={18} aria-hidden="true" />
                </button>

                {!quiz && !error && <p className="quiz-loading">Loading the assessment…</p>}

                {error && !quiz && (
                    <div className="quiz-state">
                        <AlertTriangle size={24} aria-hidden="true" />
                        <p>{error}</p>
                    </div>
                )}

                {result ? (
                    <div className={`quiz-result ${result.passed ? 'passed' : 'failed'}`}>
                        {result.passed
                            ? <CheckCircle2 size={40} aria-hidden="true" />
                            : <XCircle size={40} aria-hidden="true" />}
                        <h2>{result.passed ? 'Passed' : 'Not quite'}</h2>
                        <p className="quiz-score">You scored {result.score}%. The pass mark is {quiz.passMark}%.</p>

                        {result.wasReset ? (
                            <p className="quiz-note">
                                You have used all your attempts, so this course has been reset. Start again from the
                                first section.
                            </p>
                        ) : !result.passed ? (
                            <>
                                <p className="quiz-note">Review the material and try again.</p>
                                <button
                                    type="button"
                                    className="button"
                                    onClick={() => { setResult(null); setAnswers({}); }}
                                >
                                    Try again
                                </button>
                            </>
                        ) : null}

                        {(result.passed || result.wasReset) && (
                            <button type="button" className="button ghost" onClick={onClose}>Close</button>
                        )}
                    </div>
                ) : quiz ? (
                    <form onSubmit={handleSubmit}>
                        <h2>Check your understanding</h2>
                        <p className="quiz-intro">
                            {quiz.questions.length} question{quiz.questions.length === 1 ? '' : 's'} ·
                            pass mark {quiz.passMark}%
                        </p>

                        <ol className="quiz-questions">
                            {quiz.questions.map((question) => (
                                <li key={question.id}>
                                    <fieldset>
                                        <legend>{question.text}</legend>
                                        {(Array.isArray(question.options) ? question.options : []).map((option) => (
                                            <label key={option.id} className="quiz-option">
                                                <input
                                                    type="radio"
                                                    name={question.id}
                                                    value={option.id}
                                                    checked={answers[question.id] === option.id}
                                                    onChange={() => setAnswers({ ...answers, [question.id]: option.id })}
                                                />
                                                <span>{option.text}</span>
                                            </label>
                                        ))}
                                    </fieldset>
                                </li>
                            ))}
                        </ol>

                        {error && <p className="form-error" role="alert">{error}</p>}

                        <div className="quiz-actions">
                            <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
                            <button type="submit" className="button" disabled={submitting}>
                                {submitting ? 'Submitting…' : 'Submit answers'}
                            </button>
                        </div>
                    </form>
                ) : null}
            </div>
        </div>
    );
}

export default QuizModal;
