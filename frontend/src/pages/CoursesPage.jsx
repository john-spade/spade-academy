import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Plus, BookOpen, Layers, AlertTriangle, X, MoreVertical } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/courses.css';

const FILTERS = [
    { key: 'all', label: 'All courses' },
    { key: 'published', label: 'Published' },
    { key: 'draft', label: 'Draft' },
];

const emptyForm = {
    title: '',
    description: '',
    isPublished: false,
    requiresAnnualRetraining: true,
    requiresPlanAcknowledgement: true,
    renewalMonths: 12,
    trainingSummary: '',
    trainingFacilitatorName: '',
    trainingFacilitatorQualifications: '',
    priceUsd: '9.99',
};

/**
 * The Verge catalog manager. Staff-only: this is where courses are authored,
 * not where anyone takes them.
 */
export function CoursesPage() {
    const navigate = useNavigate();
    const { notify } = useNotification();
    const [params, setParams] = useSearchParams();

    const [courses, setCourses] = useState(null);
    const [error, setError] = useState(null);
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [modalOpen, setModalOpen] = useState(params.get('new') === '1');
    const [form, setForm] = useState(emptyForm);
    const [thumbnail, setThumbnail] = useState(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        try {
            setCourses(await api.getCourses());
        } catch (err) {
            setError(errorMessage(err, 'We could not load the catalog.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const closeModal = () => {
        setModalOpen(false);
        setForm(emptyForm);
        setThumbnail(null);
        if (params.get('new')) {
            params.delete('new');
            setParams(params, { replace: true });
        }
    };

    const handleCreate = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            let thumbnailUrl;
            if (thumbnail) {
                // Kind matters: the server checks role, MIME type, and size per kind.
                const uploaded = await api.upload(thumbnail, 'image');
                thumbnailUrl = uploaded.url;
            }
            const { priceUsd, ...rest } = form;
            // The API stores whole cents. Blank means "leave it at the default",
            // and 0 is a real value — a course a personal learner takes free —
            // so it has to survive the conversion rather than be treated as unset.
            const priceUsdCents = priceUsd === '' ? undefined : Math.round(Number(priceUsd) * 100);
            const created = await api.createCourse({ ...rest, priceUsdCents, thumbnail: thumbnailUrl });
            notify({ type: 'success', message: `${created.title} created.` });
            closeModal();
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That course could not be created.') });
        } finally {
            setSaving(false);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!courses) return <LoadingScreen message="Loading the catalog…" />;

    const visible = courses
        .filter((course) => (filter === 'all' ? true : filter === 'published' ? course.isPublished : !course.isPublished))
        .filter((course) => course.title.toLowerCase().includes(query.trim().toLowerCase()));

    return (
        <div className="catalog-page">
            <header className="console-head">
                <div>
                    <p className="eyebrow">Verge operations</p>
                    <h1>Training courses</h1>
                    <p className="page-sub">Author the modules and lessons your customers assign.</p>
                </div>
                <div className="head-actions">
                    <button type="button" className="button" onClick={() => setModalOpen(true)}>
                        <Plus size={16} aria-hidden="true" /> Add course
                    </button>
                </div>
            </header>

            <div className="catalog-toolbar">
                <div className="search-field">
                    <Search size={16} aria-hidden="true" />
                    <label htmlFor="course-search" className="sr-only">Search courses</label>
                    <input
                        id="course-search"
                        type="search"
                        placeholder="Search courses…"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </div>

                <div className="filter-tabs" role="tablist" aria-label="Filter courses">
                    {FILTERS.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={filter === tab.key}
                            className={`filter-tab ${filter === tab.key ? 'is-active' : ''}`}
                            onClick={() => setFilter(tab.key)}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {visible.length === 0 ? (
                <div className="empty-state">
                    <BookOpen size={28} aria-hidden="true" />
                    <p>{query || filter !== 'all' ? 'No courses match that filter.' : 'No courses yet. Add your first one.'}</p>
                </div>
            ) : (
                <div className="catalog-grid">
                    {visible.map((course) => (
                        <article key={course.id} className="catalog-card">
                            <div className="catalog-thumb">
                                {course.thumbnail
                                    ? <img src={course.thumbnail} alt="" />
                                    : <div className="thumb-fallback" aria-hidden="true"><BookOpen size={30} /></div>}
                                <span className={`catalog-badge ${course.isPublished ? '' : 'is-draft'}`}>
                                    {course.isPublished ? 'Published' : 'Draft'}
                                </span>
                                <button
                                    type="button"
                                    className="catalog-menu"
                                    aria-label={`Manage ${course.title}`}
                                    onClick={() => navigate(`/courses/${course.id}`)}
                                >
                                    <MoreVertical size={16} aria-hidden="true" />
                                </button>
                            </div>

                            <div className="catalog-body">
                                <h2>{course.title}</h2>
                                <p>{course.description}</p>
                            </div>

                            <footer className="catalog-foot">
                                <span><Layers size={14} aria-hidden="true" /> {course.moduleCount} module{course.moduleCount === 1 ? '' : 's'}</span>
                                <span><BookOpen size={14} aria-hidden="true" /> {course.lessonCount} lesson{course.lessonCount === 1 ? '' : 's'}</span>
                                <button type="button" className="text-link"
                                    onClick={() => navigate(`/courses/${course.id}`)}>
                                    Manage
                                </button>
                            </footer>
                        </article>
                    ))}
                </div>
            )}

            {modalOpen && (
                <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="add-course-title">
                    <form className="modal-card" onSubmit={handleCreate}>
                        <header className="modal-header">
                            <h2 id="add-course-title">Add a course</h2>
                            <button type="button" className="modal-close" onClick={closeModal} aria-label="Close">
                                <X size={18} aria-hidden="true" />
                            </button>
                        </header>

                        <div className="modal-body">
                            <fieldset className="form-block">
                                <legend>Course details</legend>

                                <div className="form-grid">
                                    <div className="field">
                                        <label htmlFor="c-title">Title</label>
                                        <input id="c-title" value={form.title} required
                                            placeholder="Workplace Violence Prevention (SB 553)"
                                            onChange={(e) => setForm({ ...form, title: e.target.value })} />
                                    </div>

                                    <div className="field">
                                        <label htmlFor="c-thumb">Thumbnail</label>
                                        <input id="c-thumb" type="file" className="file-input"
                                            accept="image/png,image/jpeg,image/webp"
                                            onChange={(e) => setThumbnail(e.target.files?.[0] ?? null)} />
                                        <p className="field-note">
                                            {thumbnail ? `Selected: ${thumbnail.name}` : 'PNG, JPEG, or WebP · up to 10 MB'}
                                        </p>
                                    </div>

                                    <div className="field">
                                        <label htmlFor="c-price">Price</label>
                                        <div className="input-prefix">
                                            <span aria-hidden="true">$</span>
                                            <input id="c-price" type="number" min="0" step="0.01"
                                                value={form.priceUsd}
                                                onChange={(e) => setForm({ ...form, priceUsd: e.target.value })} />
                                        </div>
                                        <p className="field-note">
                                            {Number(form.priceUsd) === 0
                                                ? 'Free — personal learners can start this without paying.'
                                                : 'What a personal learner pays. Seats assigned by an employer are covered by their plan.'}
                                        </p>
                                    </div>

                                    <div className="field span-2">
                                        <label htmlFor="c-desc">Description</label>
                                        <textarea id="c-desc" rows={3} value={form.description} required
                                            placeholder="What this course covers, in a sentence or two."
                                            onChange={(e) => setForm({ ...form, description: e.target.value })} />
                                    </div>
                                </div>
                            </fieldset>

                            {/* These three end up verbatim in every training record, which is
                                what an inspector asks for — so they are grouped and labelled
                                as such rather than mixed in with the marketing copy. */}
                            <fieldset className="form-block">
                                <legend>Training record fields</legend>
                                <p className="block-note">Cal/OSHA requires these on every completion record.</p>

                                <div className="form-grid">
                                    <div className="field span-2">
                                        <label htmlFor="c-summary">Training summary</label>
                                        <textarea id="c-summary" rows={3} value={form.trainingSummary}
                                            placeholder="A written summary of what the training covered."
                                            onChange={(e) => setForm({ ...form, trainingSummary: e.target.value })} />
                                    </div>

                                    <div className="field">
                                        <label htmlFor="c-facilitator">Trainer name</label>
                                        <input id="c-facilitator" value={form.trainingFacilitatorName}
                                            placeholder="Spade Security Services"
                                            onChange={(e) => setForm({ ...form, trainingFacilitatorName: e.target.value })} />
                                    </div>
                                    <div className="field">
                                        <label htmlFor="c-quals">Trainer qualifications</label>
                                        <input id="c-quals" value={form.trainingFacilitatorQualifications}
                                            placeholder="California licensed provider"
                                            onChange={(e) => setForm({ ...form, trainingFacilitatorQualifications: e.target.value })} />
                                    </div>
                                </div>
                            </fieldset>

                            <fieldset className="form-block">
                                <legend>Options</legend>

                                <div className="option-grid">
                                <label className="switch-row">
                                    <input type="checkbox" checked={form.requiresAnnualRetraining}
                                        onChange={(e) => setForm({ ...form, requiresAnnualRetraining: e.target.checked })} />
                                    <span>
                                        <strong>Renews annually</strong>
                                        <em>Issues a new certificate each training cycle</em>
                                    </span>
                                </label>

                                <label className="switch-row">
                                    <input type="checkbox" checked={form.requiresPlanAcknowledgement}
                                        onChange={(e) => setForm({ ...form, requiresPlanAcknowledgement: e.target.checked })} />
                                    <span>
                                        <strong>Requires the employer&rsquo;s written plan</strong>
                                        <em>Employees sign off on their WVPP before this unlocks</em>
                                    </span>
                                </label>

                                <label className="switch-row">
                                    <input type="checkbox" checked={form.isPublished}
                                        onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
                                    <span>
                                        <strong>Publish immediately</strong>
                                        <em>Otherwise it stays a draft only Verge staff can see</em>
                                    </span>
                                </label>
                                </div>
                            </fieldset>
                        </div>

                        <footer className="modal-footer">
                            <button type="button" className="button ghost" onClick={closeModal}>Cancel</button>
                            <button type="submit" className="button" disabled={saving}>
                                {saving ? 'Creating…' : 'Create course'}
                            </button>
                        </footer>
                    </form>
                </div>
            )}
        </div>
    );
}

export default CoursesPage;
