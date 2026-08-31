import React, { useState } from 'react';
import { X, Plus, Trash2, AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import { errorMessage } from '../../lib/api-client';
import { useNotification } from '../../context/NotificationContext';

/** Verge issues certificates against 80, so the editor will not go below it. */
const MINIMUM_PASS_MARK = 80;

let seed = 0;
const nextKey = () => `q${Date.now().toString(36)}${(seed += 1)}`;

const blankOption = (index) => ({ id: `o${index}`, text: '', isCorrect: false });

const blankQuestion = () => ({
    key: nextKey(),
    text: '',
    type: 'MULTIPLE_CHOICE',
    options: [blankOption(1), blankOption(2)],
    answerText: '',
});

const TRUE_FALSE_OPTIONS = [
    { id: 'true', text: 'True', isCorrect: false },
    { id: 'false', text: 'False', isCorrect: false },
];

/**
 * Builds editor state from whatever the API returned.
 *
 * Existing option ids are preserved rather than regenerated: a past attempt
 * stored the id it chose, and rewriting ids would leave that history pointing
 * at answers that no longer exist.
 */
const fromQuiz = (quiz) => {
    const rows = Array.isArray(quiz?.questions) ? quiz.questions : [];
    if (rows.length === 0) return [blankQuestion()];

    return rows.map((question) => ({
        key: question.id ?? nextKey(),
        text: question.text ?? '',
        type: question.type === 'TRUE_OR_FALSE' ? 'TRUE_OR_FALSE' : 'MULTIPLE_CHOICE',
        options: (Array.isArray(question.options) ? question.options : []).map((option, index) => ({
            id: String(option?.id ?? `o${index + 1}`),
            text: String(option?.text ?? ''),
            isCorrect: Boolean(option?.isCorrect),
        })),
        answerText: question.answerText ?? '',
    }));
};

/**
 * The assessment author for one module.
 *
 * Saving replaces the module's whole question bank. Attempts already recorded
 * are left untouched by the server — they are evidence of what a learner
 * answered on the day, not a draft of the current quiz.
 */
export function QuizEditor({ moduleId, quiz, onSaved, onClose }) {
    const { notify } = useNotification();

    const [passMark, setPassMark] = useState(quiz?.passMark ?? MINIMUM_PASS_MARK);
    const [maxAttempts, setMaxAttempts] = useState(quiz?.maxAttempts ?? 5);
    const [questions, setQuestions] = useState(() => fromQuiz(quiz));
    const [problem, setProblem] = useState(null);
    const [saving, setSaving] = useState(false);

    const patchQuestion = (key, patch) =>
        setQuestions((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

    const patchOption = (key, optionId, patch) =>
        setQuestions((rows) => rows.map((row) => (
            row.key === key
                ? { ...row, options: row.options.map((o) => (o.id === optionId ? { ...o, ...patch } : o)) }
                : row
        )));

    const changeType = (key, type) => {
        const row = questions.find((q) => q.key === key);
        if (!row || row.type === type) return;
        patchQuestion(key, {
            type,
            // A true/false question carrying four options makes no sense, so
            // the options are replaced rather than carried across.
            options: type === 'TRUE_OR_FALSE'
                ? TRUE_FALSE_OPTIONS.map((o) => ({ ...o }))
                : [blankOption(1), blankOption(2)],
        });
    };

    const addOption = (key) => setQuestions((rows) => rows.map((row) => {
        if (row.key !== key) return row;
        // Ids need only be unique inside their question, but must never collide
        // with one already used, so count up from the highest seen.
        const used = row.options.map((o) => Number(String(o.id).replace(/[^0-9]/g, '')) || 0);
        return { ...row, options: [...row.options, blankOption(Math.max(0, ...used) + 1)] };
    }));

    const removeOption = (key, optionId) => setQuestions((rows) => rows.map((row) => (
        row.key === key && row.options.length > 2
            ? { ...row, options: row.options.filter((o) => o.id !== optionId) }
            : row
    )));

    /** Mirrors the server's checks so a mistake surfaces before a round trip. */
    const firstProblem = () => {
        if (questions.length === 0) return 'Add at least one question.';
        for (const [index, question] of questions.entries()) {
            const position = index + 1;
            if (!question.text.trim()) return `Question ${position} has no text.`;
            const filled = question.options.filter((o) => o.text.trim());
            if (filled.length < 2) return `Question ${position} needs at least two answer options.`;
            if (!filled.some((o) => o.isCorrect)) return `Question ${position} has no correct answer marked.`;
        }
        return null;
    };

    const handleSave = async (event) => {
        event.preventDefault();
        const found = firstProblem();
        setProblem(found);
        if (found) return;

        setSaving(true);
        try {
            const result = await api.updateModuleQuiz(moduleId, {
                passMark: Number(passMark),
                maxAttempts: Number(maxAttempts),
                questions: questions.map((question) => ({
                    text: question.text.trim(),
                    type: question.type,
                    options: question.options
                        .filter((o) => o.text.trim())
                        .map((o) => ({ id: o.id, text: o.text.trim(), isCorrect: o.isCorrect })),
                    answerText: question.answerText?.trim() || null,
                })),
            });
            notify({
                type: 'success',
                message: `Assessment saved — ${result.questionCount} questions at ${result.passMark}%.`,
            });
            await onSaved?.();
            onClose();
        } catch (err) {
            // Kept in the form rather than raised as a toast: the message names
            // the question at fault, and that question is on screen.
            setProblem(errorMessage(err, 'That assessment could not be saved.'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="quiz-editor-title">
            <form className="modal-card is-wide" onSubmit={handleSave}>
                <header className="modal-header">
                    <h2 id="quiz-editor-title">{quiz ? 'Edit assessment' : 'Build assessment'}</h2>
                    <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
                        <X size={18} aria-hidden="true" />
                    </button>
                </header>

                <div className="modal-body">
                    {problem && (
                        <p className="form-alert" role="alert">
                            <AlertTriangle size={15} aria-hidden="true" /> {problem}
                        </p>
                    )}

                    <fieldset className="form-block">
                        <legend>Marking</legend>
                        <div className="form-grid">
                            <div className="field">
                                <label htmlFor="q-passmark">Pass mark</label>
                                <div className="input-suffix">
                                    <input id="q-passmark" type="number" min={MINIMUM_PASS_MARK} max={100}
                                        value={passMark}
                                        onChange={(e) => setPassMark(e.target.value)} />
                                    <span aria-hidden="true">%</span>
                                </div>
                                <p className="field-note">
                                    Verge certificates assert 80% comprehension, so this cannot go lower.
                                </p>
                            </div>
                            <div className="field">
                                <label htmlFor="q-attempts">Attempts allowed</label>
                                <input id="q-attempts" type="number" min={1} max={20}
                                    value={maxAttempts}
                                    onChange={(e) => setMaxAttempts(e.target.value)} />
                                <p className="field-note">After this many failures the learner is locked out.</p>
                            </div>
                        </div>
                    </fieldset>

                    <ol className="question-editor-list">
                        {questions.map((question, index) => (
                            <li key={question.key} className="question-editor">
                                <div className="question-editor-head">
                                    <span className="lesson-index" aria-hidden="true">{index + 1}</span>
                                    <select
                                        value={question.type}
                                        aria-label={`Question ${index + 1} type`}
                                        onChange={(e) => changeType(question.key, e.target.value)}
                                    >
                                        <option value="MULTIPLE_CHOICE">Multiple choice</option>
                                        <option value="TRUE_OR_FALSE">True or false</option>
                                    </select>
                                    {questions.length > 1 && (
                                        <button type="button" className="button ghost tiny"
                                            onClick={() => setQuestions((rows) => rows.filter((r) => r.key !== question.key))}>
                                            <Trash2 size={14} aria-hidden="true" /> Remove
                                        </button>
                                    )}
                                </div>

                                <div className="field">
                                    <label htmlFor={`q-text-${question.key}`}>Question</label>
                                    <textarea id={`q-text-${question.key}`} rows={2} value={question.text}
                                        placeholder="What must an employee do first when a threat is made?"
                                        onChange={(e) => patchQuestion(question.key, { text: e.target.value })} />
                                </div>

                                <p className="block-note">
                                    Tick every option that counts as correct. A learner must select all of
                                    them, and nothing else, to be marked right.
                                </p>

                                <ul className="option-editor-list">
                                    {question.options.map((option) => (
                                        <li key={option.id}>
                                            <label className="option-correct">
                                                <input type="checkbox" checked={option.isCorrect}
                                                    aria-label="Correct answer"
                                                    onChange={(e) => patchOption(question.key, option.id, { isCorrect: e.target.checked })} />
                                            </label>
                                            <input
                                                value={option.text}
                                                placeholder="Answer option"
                                                readOnly={question.type === 'TRUE_OR_FALSE'}
                                                onChange={(e) => patchOption(question.key, option.id, { text: e.target.value })}
                                            />
                                            {question.type === 'MULTIPLE_CHOICE' && question.options.length > 2 && (
                                                <button type="button" className="button ghost tiny"
                                                    aria-label="Remove option"
                                                    onClick={() => removeOption(question.key, option.id)}>
                                                    <X size={14} aria-hidden="true" />
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>

                                {question.type === 'MULTIPLE_CHOICE' && (
                                    <button type="button" className="button ghost tiny"
                                        onClick={() => addOption(question.key)}>
                                        <Plus size={14} aria-hidden="true" /> Add option
                                    </button>
                                )}

                                <div className="field">
                                    <label htmlFor={`q-explain-${question.key}`}>
                                        Explanation <span className="field-hint">optional</span>
                                    </label>
                                    <input id={`q-explain-${question.key}`} value={question.answerText}
                                        placeholder="Shown when the attempt is reviewed."
                                        onChange={(e) => patchQuestion(question.key, { answerText: e.target.value })} />
                                </div>
                            </li>
                        ))}
                    </ol>

                    <button type="button" className="button ghost"
                        onClick={() => setQuestions((rows) => [...rows, blankQuestion()])}>
                        <Plus size={16} aria-hidden="true" /> Add question
                    </button>
                </div>

                <footer className="modal-footer">
                    <button type="button" className="button ghost" onClick={onClose}>Cancel</button>
                    <button type="submit" className="button" disabled={saving}>
                        {saving ? 'Saving…' : 'Save assessment'}
                    </button>
                </footer>
            </form>
        </div>
    );
}

export default QuizEditor;
