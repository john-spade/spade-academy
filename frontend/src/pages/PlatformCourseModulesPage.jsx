import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
    ArrowLeft, Plus, BookOpen, Clock, MoreVertical, AlertTriangle, X,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/courses.css';

const emptyModule = { title: '', description: '', video: '', duration: 600 };

/**
 * Module management for one course — the operator's view.
 *
 * Verge staff previously landed on the learner player here, complete with a
 * progress bar and locked sections, which is the wrong job entirely. Staff
 * author modules; "Preview player" is how they look at the learner side.
 */
export function PlatformCourseModulesPage() {
    const { courseId } = useParams();
    const navigate = useNavigate();
    const { notify } = useNotification();

    const [course, setCourse] = useState(null);
    const [modules, setModules] = useState(null);
    const [error, setError] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [form, setForm] = useState(emptyModule);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        try {
            const [courses, rows] = await Promise.all([api.getCourses(), api.getModules(courseId)]);
            setCourse(courses.find((c) => c.id === courseId) ?? null);
            setModules(rows);
        } catch (err) {
            setError(errorMessage(err, 'We could not load this course.'));
        }
    }, [courseId]);

    useEffect(() => { load(); }, [load]);

    const handleCreate = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            await api.createModule(courseId, {
                ...form,
                duration: Number(form.duration) || 0,
                video: form.video || undefined,
            });
            notify({ type: 'success', message: `${form.title} added.` });
            setModalOpen(false);
            setForm(emptyModule);
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That module could not be added.') });
        } finally {
            setSaving(false);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!modules) return <LoadingScreen message="Loading modules…" />;

    return (
        <div className="catalog-page">
            <Link className="back-link" to="/platform/courses">
                <ArrowLeft size={17} aria-hidden="true" /> Back to courses
            </Link>

            <header className="console-head">
                <div>
                    <h1>Course modules</h1>
                    <p className="page-sub">
                        {course ? `Manage modules for ${course.title}.` : 'Manage modules for this course.'}
                    </p>
                </div>
                <div className="head-actions">
                    <button type="button" className="button" onClick={() => setModalOpen(true)}>
                        <Plus size={16} aria-hidden="true" /> Add module
                    </button>
                </div>
            </header>

            {modules.length === 0 ? (
                <div className="empty-state">
                    <BookOpen size={28} aria-hidden="true" />
                    <p>No modules yet. Add the first one to start building this course.</p>
                </div>
            ) : (
                <div className="catalog-grid">
                    {modules.map((module, index) => (
                        <article key={module.id} className="catalog-card">
                            <div className="catalog-thumb is-module">
                                <div className="thumb-fallback" aria-hidden="true"><BookOpen size={34} /></div>
                                <span className="module-badge">Module {index + 1}</span>
                                <button
                                    type="button"
                                    className="catalog-menu"
                                    aria-label={`Manage ${module.title}`}
                                    onClick={() => navigate(`/platform/courses/${courseId}/modules/${module.id}`)}
                                >
                                    <MoreVertical size={16} aria-hidden="true" />
                                </button>
                            </div>

                            <div className="catalog-body">
                                <h2>{module.title}</h2>
                                {module.description && <p>{module.description}</p>}
                            </div>

                            <footer className="catalog-foot">
                                <span>
                                    <Clock size={14} aria-hidden="true" />
                                    {module.lessonCount} lesson{module.lessonCount === 1 ? '' : 's'}
                                </span>
                                <button type="button" className="text-link"
                                    onClick={() => navigate(`/platform/courses/${courseId}/modules/${module.id}`)}>
                                    Manage
                                </button>
                            </footer>
                        </article>
                    ))}
                </div>
            )}

            {modalOpen && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="add-module-title">
                    <form className="modal-card is-compact" onSubmit={handleCreate}>
                        <header className="modal-header">
                            <h2 id="add-module-title">Add a module</h2>
                            <button type="button" className="modal-close" onClick={() => setModalOpen(false)} aria-label="Close">
                                <X size={18} aria-hidden="true" />
                            </button>
                        </header>

                        <div className="modal-body">
                            <div className="form-grid">
                                <div className="field span-2">
                                    <label htmlFor="m-title">Title</label>
                                    <input id="m-title" value={form.title} required
                                        placeholder="What SB 553 requires of your employer"
                                        onChange={(e) => setForm({ ...form, title: e.target.value })} />
                                </div>

                                <div className="field span-2">
                                    <label htmlFor="m-desc">Description</label>
                                    <textarea id="m-desc" rows={3} value={form.description}
                                        placeholder="What this module covers."
                                        onChange={(e) => setForm({ ...form, description: e.target.value })} />
                                </div>

                                <div className="field">
                                    <label htmlFor="m-video">Video URL</label>
                                    <input id="m-video" value={form.video}
                                        placeholder="https://…"
                                        onChange={(e) => setForm({ ...form, video: e.target.value })} />
                                </div>

                                <div className="field">
                                    <label htmlFor="m-duration">Runtime (seconds)</label>
                                    <input id="m-duration" type="number" min="0" value={form.duration}
                                        onChange={(e) => setForm({ ...form, duration: e.target.value })} />
                                    <p className="field-note">
                                        Watch verification checks against this, so it must be accurate.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <footer className="modal-footer">
                            <button type="button" className="button ghost" onClick={() => setModalOpen(false)}>Cancel</button>
                            <button type="submit" className="button" disabled={saving}>
                                {saving ? 'Adding…' : 'Add module'}
                            </button>
                        </footer>
                    </form>
                </div>
            )}
        </div>
    );
}

export default PlatformCourseModulesPage;
