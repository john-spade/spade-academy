import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
    ArrowLeft, Plus, FileText, ClipboardList, AlertTriangle, X, Pencil, Clock, CheckCircle2,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { VideoField } from '../components/Common/VideoField';
import { QuizEditor } from '../components/Courses/QuizEditor';
import '../styles/courses.css';

const emptyLesson = { title: '', content: '', video: '' };

/**
 * Lesson management for one module — the operator's view.
 *
 * Nothing here is a learner control: no progress, no locked state, no "mark as
 * read". Staff author content; they do not consume it.
 */
export function PlatformModuleLessonsPage() {
    const { courseId, moduleId } = useParams();
    const { notify } = useNotification();

    const [module, setModule] = useState(null);
    const [lessons, setLessons] = useState(null);
    const [quiz, setQuiz] = useState(null);
    const [error, setError] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(emptyLesson);
    const [saving, setSaving] = useState(false);
    const [quizOpen, setQuizOpen] = useState(false);

    const load = useCallback(async () => {
        try {
            const [modules, rows] = await Promise.all([
                api.getModules(courseId),
                api.getLessons(moduleId),
            ]);
            setModule(modules.find((m) => m.id === moduleId) ?? null);
            setLessons(rows);
            // A module without a quiz is normal, so a 404 here is not an error.
            setQuiz(await api.getModuleQuiz(moduleId).catch(() => null));
        } catch (err) {
            setError(errorMessage(err, 'We could not load this module.'));
        }
    }, [courseId, moduleId]);

    useEffect(() => { load(); }, [load]);

    const openNew = () => { setEditing(null); setForm(emptyLesson); setModalOpen(true); };
    const openEdit = (lesson) => {
        setEditing(lesson);
        setForm({ title: lesson.title, content: lesson.content, video: lesson.video ?? '' });
        setModalOpen(true);
    };

    const handleSave = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            const payload = { ...form, video: form.video || undefined };
            if (editing) {
                await api.updateLesson(moduleId, editing.id, payload);
                notify({ type: 'success', message: `${form.title} updated.` });
            } else {
                await api.createLesson(moduleId, payload);
                notify({ type: 'success', message: `${form.title} added.` });
            }
            setModalOpen(false);
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That lesson could not be saved.') });
        } finally {
            setSaving(false);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!lessons) return <LoadingScreen message="Loading lessons…" />;

    return (
        <div className="catalog-page">
            <Link className="back-link" to={`/courses/${courseId}`}>
                <ArrowLeft size={17} aria-hidden="true" /> Back to modules
            </Link>

            <header className="console-head">
                <div>
                    <h1>{module?.title ?? 'Module lessons'}</h1>
                    <p className="page-sub">
                        {lessons.length} lesson{lessons.length === 1 ? '' : 's'}
                        {module?.duration ? ` · ${Math.round(module.duration / 60)} min runtime` : ''}
                        {quiz ? ` · assessment at ${quiz.passMark}% pass mark` : ' · no assessment yet'}
                    </p>
                </div>
                <div className="head-actions">
                    <button type="button" className="button" onClick={openNew}>
                        <Plus size={16} aria-hidden="true" /> Add lesson
                    </button>
                </div>
            </header>

            {lessons.length === 0 ? (
                <div className="empty-state">
                    <FileText size={28} aria-hidden="true" />
                    <p>No lessons in this module yet.</p>
                </div>
            ) : (
                <ol className="lesson-manage-list">
                    {lessons.map((lesson, index) => (
                        <li key={lesson.id}>
                            <span className="lesson-index" aria-hidden="true">{index + 1}</span>
                            <div className="lesson-manage-body">
                                <h2>{lesson.title}</h2>
                                <p>{lesson.content}</p>
                                {lesson.video && (
                                    <span className="foot-tag"><Clock size={12} aria-hidden="true" /> Has video</span>
                                )}
                            </div>
                            <button type="button" className="button ghost tiny" onClick={() => openEdit(lesson)}>
                                <Pencil size={14} aria-hidden="true" /> Edit
                            </button>
                        </li>
                    ))}
                </ol>
            )}

            <section className="panel">
                <div className="panel-head">
                    <h2><ClipboardList size={18} aria-hidden="true" /> Assessment</h2>
                    <div className="head-actions">
                        {quiz && (
                            <span className="muted">
                                Pass mark {quiz.passMark}% · {quiz.maxAttempts ?? 5} attempts
                            </span>
                        )}
                        <button type="button" className="button ghost tiny" onClick={() => setQuizOpen(true)}>
                            {quiz?.questions?.length
                                ? <><Pencil size={14} aria-hidden="true" /> Edit assessment</>
                                : <><Plus size={14} aria-hidden="true" /> Build assessment</>}
                        </button>
                    </div>
                </div>
                {quiz?.questions?.length ? (
                    <ol className="question-manage-list">
                        {quiz.questions.map((question) => {
                            const options = Array.isArray(question.options) ? question.options : [];
                            const correct = options.filter((option) => option?.isCorrect).length;
                            return (
                                <li key={question.id}>
                                    <strong>{question.text}</strong>
                                    <span>
                                        {options.length} options
                                        {correct > 0 && (
                                            <> · <CheckCircle2 size={12} aria-hidden="true" /> {correct} correct</>
                                        )}
                                    </span>
                                </li>
                            );
                        })}
                    </ol>
                ) : (
                    <div className="empty-state">
                        <ClipboardList size={28} aria-hidden="true" />
                        <p>No assessment on this module yet.</p>
                        <p className="muted">
                            A learner cannot clear the comprehension gate — and so cannot be issued a
                            certificate — until this module has questions to answer.
                        </p>
                    </div>
                )}
            </section>

            {quizOpen && (
                <QuizEditor
                    moduleId={moduleId}
                    quiz={quiz}
                    onSaved={load}
                    onClose={() => setQuizOpen(false)}
                />
            )}

            {modalOpen && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="lesson-title">
                    <form className="modal-card is-compact" onSubmit={handleSave}>
                        <header className="modal-header">
                            <h2 id="lesson-title">{editing ? 'Edit lesson' : 'Add a lesson'}</h2>
                            <button type="button" className="modal-close" onClick={() => setModalOpen(false)} aria-label="Close">
                                <X size={18} aria-hidden="true" />
                            </button>
                        </header>

                        <div className="modal-body">
                            <div className="form-grid">
                                <div className="field span-2">
                                    <label htmlFor="l-title">Title</label>
                                    <input id="l-title" value={form.title} required
                                        placeholder="The law and who it covers"
                                        onChange={(e) => setForm({ ...form, title: e.target.value })} />
                                </div>
                                <div className="field span-2">
                                    <label htmlFor="l-content">Content</label>
                                    <textarea id="l-content" rows={8} value={form.content} required
                                        placeholder="The lesson text an employee reads."
                                        onChange={(e) => setForm({ ...form, content: e.target.value })} />
                                </div>
                                <VideoField
                                    id="l-video"
                                    value={form.video}
                                    onChange={(video) => setForm({ ...form, video })}
                                />
                            </div>
                        </div>

                        <footer className="modal-footer">
                            <button type="button" className="button ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                            <button type="submit" className="button" disabled={saving}>
                                {saving ? 'Saving…' : editing ? 'Save changes' : 'Add lesson'}
                            </button>
                        </footer>
                    </form>
                </div>
            )}
        </div>
    );
}

export default PlatformModuleLessonsPage;
