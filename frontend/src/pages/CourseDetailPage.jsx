import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Play, Edit2, Trash2, ChevronDown, ChevronRight, Lock, CheckCircle, X } from 'lucide-react';
import { Modal } from '../components/Common/Modal';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import api from '../services/api';
import { CourseCompliancePanel } from '../components/CourseCompliancePanel';
import '../styles/courseDetail.css';

export const CourseDetailPage = () => {
    const { courseSlug } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const notification = useNotification();
    const [course, setCourse] = useState(null);
    const [userProgress, setUserProgress] = useState(new Set());
    const [loading, setLoading] = useState(true);
    const [expandedModules, setExpandedModules] = useState({});
    const [isModuleModalOpen, setIsModuleModalOpen] = useState(false);
    const [isLessonModalOpen, setIsLessonModalOpen] = useState(false);
    const [selectedModuleId, setSelectedModuleId] = useState(null);
    const [moduleForm, setModuleForm] = useState({ title: '', description: '' });
    const [lessonForm, setLessonForm] = useState({ title: '', description: '', video_url: '', duration: '', has_quiz: false, quiz_question: '', quiz_answer: '', quiz_timestamp: '' });
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [editForm, setEditForm] = useState({ title: '', description: '', status: 'draft', requiresAnnualRetraining: false, renewalMonths: 12, planVersion: '', trainingSummary: '', trainingFacilitatorName: '', trainingFacilitatorQualifications: '', companyContactName: '', companyContactTitle: '', companyContactMethod: '' });
    const [uploadingVideo, setUploadingVideo] = useState(false);
    const [uploadProgress, setUploadProgress] = useState('');
    // Lesson editing state
    const [isEditLessonModalOpen, setIsEditLessonModalOpen] = useState(false);
    const [editLessonForm, setEditLessonForm] = useState({ id: null, title: '', description: '', video_url: '', duration: '' });

    // Module Editing State
    const [isEditingModule, setIsEditingModule] = useState(false);
    const [editingModuleId, setEditingModuleId] = useState(null);

    useEffect(() => {
        fetchCourse();
        if (user?.$id) {
            const fetchProgress = async () => {
                const dbProg = await api.getUserProgress(user.$id);
                const localProg = JSON.parse(localStorage.getItem(`progress_${user.$id}`) || '[]');
                const merged = new Set([...Array.from(dbProg), ...localProg].map(String));
                setUserProgress(merged);
            };
            fetchProgress();
        }
    }, [courseSlug, user]);

    const fetchCourse = async () => {
        try {
            const response = await api.getCourse(courseSlug);
            setCourse(response);
            // Expand all modules by default
            const expanded = {};
            response.modules?.forEach(m => expanded[m.id] = true);
            setExpandedModules(expanded);
        } catch (error) {
            console.error('Failed to fetch course:', error);
        } finally {
            setLoading(false);
        }
    };

    const toggleModule = (moduleId) => {
        setExpandedModules(prev => ({
            ...prev,
            [moduleId]: !prev[moduleId]
        }));
    };



    // Generate slug from title
    const generateSlug = (title) => {
        return title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    };

    const handleModuleSubmit = async (e) => {
        e.preventDefault();
        try {
            if (isEditingModule && editingModuleId) {
                await api.updateModule(editingModuleId, moduleForm);
                notification.success('Module updated successfully');
            } else {
                await api.createModule(course.id, moduleForm);
                notification.success('Module added successfully');
            }
            fetchCourse();
            setIsModuleModalOpen(false);
            setModuleForm({ title: '', description: '' });
            setIsEditingModule(false);
            setEditingModuleId(null);
        } catch (error) {
            notification.error('Failed to save module: ' + error.message);
        }
    };

    const handleCreateLesson = async (e) => {
        e.preventDefault();
        try {
            // Get module ID - use selected, or first existing, or create default
            let moduleId = selectedModuleId;

            if (!moduleId && course.modules?.length > 0) {
                moduleId = course.modules[0].id;
            }

            if (!moduleId) {
                // Create a default module first
                const moduleResponse = await api.createModule(course.id, {
                    title: 'Lessons',
                    description: 'Course lessons'
                });
                moduleId = moduleResponse.id;
            }

            // Create the lesson
            const lessonData = {
                title: lessonForm.title,
                description: lessonForm.description,
                video_url: lessonForm.video_url,
                duration: (() => {
                    const [mins, secs] = lessonForm.duration.split(':').map(Number);
                    return ((mins || 0) * 60) + (secs || 0);
                })(),
                has_quiz: lessonForm.has_quiz && lessonForm.quiz_question && lessonForm.quiz_answer
            };
            const response = await api.createLesson(moduleId, lessonData);

            // Create quiz if has_quiz is checked and question/answer provided
            if (lessonForm.has_quiz && lessonForm.quiz_question && lessonForm.quiz_answer && response?.id) {
                // Convert mm:ss timestamp to seconds
                let timestampSeconds = null;
                if (lessonForm.quiz_timestamp) {
                    const parts = lessonForm.quiz_timestamp.split(':').map(Number);
                    if (parts.length === 2) {
                        timestampSeconds = (parts[0] || 0) * 60 + (parts[1] || 0);
                    } else if (parts.length === 1) {
                        timestampSeconds = parts[0] || 0;
                    }
                }

                await api.createQuiz(response.id, {
                    question: lessonForm.quiz_question,
                    quiz_type: 'text_input',
                    correct_answer: lessonForm.quiz_answer,
                    timestamp_seconds: timestampSeconds
                });
            }

            fetchCourse();
            setIsLessonModalOpen(false);
            setLessonForm({ title: '', description: '', video_url: '', duration: '', has_quiz: false, quiz_question: '', quiz_answer: '', quiz_timestamp: '' });
        } catch (error) {
            notification.error('Failed to create lesson: ' + error.message);
        }
    };

    const openLessonModal = (moduleId) => {
        setSelectedModuleId(moduleId);
        setIsLessonModalOpen(true);
    };

    const handleDeleteModule = async (moduleId) => {
        if (!confirm('Delete this module and all its lessons?')) return;
        try {
            await api.deleteModule(moduleId);
            fetchCourse();
        } catch (error) {
            notification.error('Failed to delete module: ' + error.message);
        }
    };

    const handleDeleteLesson = async (lessonId) => {
        if (!confirm('Delete this lesson?')) return;
        try {
            await api.deleteLesson(lessonId);
            fetchCourse();
        } catch (error) {
            notification.error('Failed to delete lesson: ' + error.message);
        }
    };

    const openEditLessonModal = async (lesson) => {
        // Convert duration from seconds to mm:ss
        const durationSeconds = lesson.duration || 0;
        const mins = Math.floor(durationSeconds / 60);
        const secs = durationSeconds % 60;
        const durationStr = `${mins}:${secs.toString().padStart(2, '0')}`;

        setEditLessonForm({
            id: lesson.id,
            title: lesson.title || '',
            description: lesson.description || '',
            video_url: lesson.video_url || '',
            duration: durationStr,
            quiz_id: null,
            quiz_timestamp: ''
        });
        setIsEditLessonModalOpen(true);

        // Fetch quiz for this lesson
        try {
            const quizzes = await api.getLessonQuizzes(lesson.id);
            if (quizzes.length > 0) {
                const q = quizzes[0];
                const qSecs = q.timestamp_seconds || 0;
                const qMins = Math.floor(qSecs / 60);
                const qSeconds = qSecs % 60;
                const timeStr = `${qMins}:${qSeconds.toString().padStart(2, '0')}`;

                setEditLessonForm(prev => ({
                    ...prev,
                    quiz_id: q.$id,
                    quiz_timestamp: timeStr
                }));
            }
        } catch (error) {
            console.error("Failed to fetch quizzes", error);
        }
    };

    const handleEditLesson = async (e) => {
        e.preventDefault();
        try {
            // Convert duration from mm:ss to seconds
            const [mins, secs] = editLessonForm.duration.split(':').map(Number);
            const durationSeconds = ((mins || 0) * 60) + (secs || 0);

            await api.updateLesson(editLessonForm.id, {
                title: editLessonForm.title,
                description: editLessonForm.description,
                video_url: editLessonForm.video_url,
                duration: durationSeconds
            });

            // Update Quiz Timestamp if quiz exists
            if (editLessonForm.quiz_id && editLessonForm.quiz_timestamp) {
                const [qMins, qSecs] = editLessonForm.quiz_timestamp.split(':').map(Number);
                const qTimestamp = ((qMins || 0) * 60) + (qSecs || 0);
                await api.updateQuiz(editLessonForm.quiz_id, {
                    timestamp_seconds: qTimestamp
                });
            }

            fetchCourse();
            setIsEditLessonModalOpen(false);
            setEditLessonForm({ id: null, title: '', description: '', video_url: '', duration: '', quiz_timestamp: '' });
        } catch (error) {
            notification.error('Failed to update lesson: ' + error.message);
        }
    };

    // ... (rest of code)

    // And update the Modal JSX below:
    /* ... inside modal form ... */
    // <div className="form-group">
    //    <label>Duration (mm:ss)</label>
    //    ...
    // </div>
    // ADD THIS:
    /*
    <div className="form-group">
        <label>Quiz Timestamp (mm:ss)</label>
        <input
            type="text"
            value={editLessonForm.quiz_timestamp}
            onChange={(e) => {
                 let value = e.target.value.replace(/[^0-9:]/g, '');
                 if (value.length === 2 && !value.includes(':') && e.nativeEvent.inputType !== 'deleteContentBackward') {
                     value = value + ':';
                 }
                 if (value.length > 5) return;
                 setEditLessonForm({ ...editLessonForm, quiz_timestamp: value });
            }}
            placeholder="0:30"
            disabled={!editLessonForm.quiz_id}
        />
        {!editLessonForm.quiz_id && <small style={{color: '#94a3b8'}}>No quiz attached to this lesson.</small>}
    </div>
    */

    const handleWatchLesson = (lesson, moduleTitle) => {
        // Check if we're on guard route
        const isGuardRoute = window.location.pathname.startsWith('/guard');

        const slug = lesson.slug || generateSlug(lesson.title);

        if (isGuardRoute) {
            // Guard route uses /guard/dashboard/:lessonSlug
            navigate(`/guard/dashboard/${slug}`);
        } else {
            const courseSlug = course?.title ? generateSlug(course.title) : 'course';
            navigate(`/courses/${courseSlug}/${slug}`);
        }
    };

    const handleWatchModule = (module) => {
        const isGuardRoute = window.location.pathname.startsWith('/guard');
        const slug = generateSlug(module.title);
        const courseSlug = course?.title ? generateSlug(course.title) : 'course';

        if (isGuardRoute) {
            navigate(`/guard/module/${slug}`);
        } else {
            navigate(`/courses/${courseSlug}/module/${slug}`);
        }
    };


    const handleDeleteCourse = async () => {
        try {
            await api.deleteCourse(course.id);
            navigate('/courses');
        } catch (error) {
            notification.error('Failed to delete course: ' + error.message);
        }
    };

    const openEditModal = () => {
        setEditForm({
            title: course.title || '',
            description: course.description || '',
            status: course.status || 'draft',
            requiresAnnualRetraining: !!course.requiresAnnualRetraining,
            renewalMonths: course.renewalMonths || 12,
            planVersion: course.planVersion || '',
            trainingSummary: course.trainingSummary || '',
            trainingFacilitatorName: course.trainingFacilitatorName || '',
            trainingFacilitatorQualifications: course.trainingFacilitatorQualifications || '',
            companyContactName: course.companyContactName || '',
            companyContactTitle: course.companyContactTitle || '',
            companyContactMethod: course.companyContactMethod || '',
        });
        setIsEditModalOpen(true);
    };

    const handleEditCourse = async (e) => {
        e.preventDefault();
        try {
            await api.updateCourse(course.id, {
                ...editForm,
                isPublished: editForm.status === 'published',
            });
            fetchCourse();
            setIsEditModalOpen(false);
        } catch (error) {
            notification.error('Failed to update course: ' + error.message);
        }
    };

    if (loading) return <div className="loading">Loading course...</div>;
    if (!course) return <div className="error">Course not found</div>;

    const isGuardRoute = window.location.pathname.startsWith('/guard');

    return (
        <div className="course-detail-page">
            <button className="back-btn" onClick={() => navigate(isGuardRoute ? '/guard/dashboard' : '/courses')}>
                <ArrowLeft size={20} />
                {isGuardRoute ? 'Back to Dashboard' : 'Back to Courses'}
            </button>

            <div className="course-header">
                <div className="course-info">
                    <span className={`status-tag ${course.status}`}>{course.status}</span>
                    <h1>{course.title}</h1>
                    <p>{course.description || 'No description'}</p>
                </div>
                {!isGuardRoute && (
                    <div className="course-header-actions">
                        <button className="header-action-btn" onClick={() => {
                            setModuleForm({ title: '', description: '' });
                            setIsEditingModule(false);
                            setEditingModuleId(null);
                            setIsModuleModalOpen(true);
                        }}>
                            Add
                        </button>
                        <button className="header-action-btn" onClick={openEditModal}>
                            Edit
                        </button>
                        <button className="header-action-btn delete" onClick={() => setIsDeleteModalOpen(true)}>
                            Delete
                        </button>
                    </div>
                )}
            </div>

            {isGuardRoute && <CourseCompliancePanel courseId={course.id} />}

            {/* Modules - Accordion view with lessons */}
            <div className="modules-container">
                {!isGuardRoute && (
                    <button className="add-module-btn" onClick={() => {
                        setModuleForm({ title: '', description: '' });
                        setIsEditingModule(false);
                        setEditingModuleId(null);
                        setIsModuleModalOpen(true);
                    }}>
                        <Plus size={18} /> Add Module
                    </button>
                )}

                {(!course.modules || course.modules.length === 0) ? (
                    <div className="empty-modules">
                        <p>No modules yet. Click "Add Module" to create your first module.</p>
                    </div>
                ) : (
                    <div className="modules-grid">
                        {(() => {
                            let isPreviousModuleCompleted = true; // First module unlocked

                            return course.modules.map((module, moduleIndex) => {
                                // Progress & Status Logic
                                const mLessons = module.lessons || [];
                                const totalLessons = mLessons.length;
                                const completedCount = mLessons.filter(l => userProgress.has(String(l.id || l.$id))).length;
                                const isCompleted = totalLessons > 0 && completedCount === totalLessons;
                                const progressPercent = totalLessons > 0 ? (completedCount / totalLessons) * 100 : 0;

                                // Lock Logic
                                const isLocked = !isPreviousModuleCompleted && user?.role !== 'admin';

                                // Update for next iteration
                                isPreviousModuleCompleted = isCompleted;

                                const handleCardClick = (e) => {
                                    if (e.target.closest('button')) return;

                                    // if (user?.role === 'admin') return; // Allow admins to click
                                    if (isLocked) return;

                                    if (mLessons.length > 0) {
                                        // Navigate to first lesson
                                        const firstLesson = mLessons[0];
                                        const lessonSlug = firstLesson.slug || generateSlug(firstLesson.title);
                                        navigate(isGuardRoute ? `/guard/dashboard/${lessonSlug}` : `/courses/${courseSlug}/${lessonSlug}`);
                                    }
                                };

                                return (
                                    <div
                                        key={module.id}
                                        className={`module-card ${isLocked ? 'locked' : ''}`}
                                        onClick={handleCardClick}
                                    >
                                        <div className="module-card-header">
                                            <span className="module-number">Module {moduleIndex + 1}</span>
                                            {isLocked && <Lock size={16} className="text-gray-400" />}
                                            {isCompleted && <CheckCircle size={16} fill="#10b981" color="white" />}
                                        </div>

                                        <div className="module-card-body">
                                            <h3 className="module-card-title">{module.title}</h3>
                                            <p className="module-card-description">{module.description || 'No description available.'}</p>
                                        </div>

                                        <div className="module-card-footer">
                                            <div className="module-progress-info">
                                                <span className="progress-text">{completedCount}/{totalLessons} Lessons Done</span>
                                                <div className="progress-bar-bg">
                                                    <div className="progress-bar-fill" style={{ width: `${progressPercent}%` }}></div>
                                                </div>
                                            </div>

                                            {/* Admin Actions */}
                                            {!isGuardRoute && (
                                                <div className="module-card-actions">
                                                    <button
                                                        className="icon-btn edit"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setModuleForm({ title: module.title, description: module.description || '' });
                                                            setEditingModuleId(module.id);
                                                            setIsEditingModule(true);
                                                            setIsModuleModalOpen(true);
                                                        }}
                                                    >
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button
                                                        className="icon-btn delete"
                                                        onClick={(e) => { e.stopPropagation(); handleDeleteModule(module.id); }}
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                    <button
                                                        className="icon-btn add-lesson"
                                                        onClick={(e) => { e.stopPropagation(); openLessonModal(module.id); }}
                                                        title="Add Lesson"
                                                    >
                                                        <Plus size={16} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            });
                        })()}
                    </div>
                )}
            </div>

            {/* Create Module Modal */}
            <Modal isOpen={isModuleModalOpen} onClose={() => setIsModuleModalOpen(false)} title={isEditingModule ? "Edit Module" : "Add Module"}>
                <form onSubmit={handleModuleSubmit} className="create-form">
                    <div className="form-group">
                        <label>Module Title</label>
                        <input
                            type="text"
                            value={moduleForm.title}
                            onChange={(e) => setModuleForm({ ...moduleForm, title: e.target.value })}
                            placeholder="e.g. Introduction to Security"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Description</label>
                        <textarea
                            value={moduleForm.description}
                            onChange={(e) => setModuleForm({ ...moduleForm, description: e.target.value })}
                            placeholder="What does this module cover?"
                            rows={3}
                        />
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={() => setIsModuleModalOpen(false)}>Cancel</button>
                        <button type="submit" className="btn-submit">{isEditingModule ? "Save Changes" : "Add Module"}</button>
                    </div>
                </form>
            </Modal>

            {/* Create Lesson Modal */}
            <Modal isOpen={isLessonModalOpen} onClose={() => setIsLessonModalOpen(false)} title="Add Lesson">
                <form onSubmit={handleCreateLesson} className="create-form">
                    <div className="form-group">
                        <label>Lesson Title</label>
                        <input
                            type="text"
                            value={lessonForm.title}
                            onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
                            placeholder="e.g. Episode 1: Getting Started"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Video URL</label>
                        <input
                            type="text"
                            value={lessonForm.video_url}
                            onChange={(e) => setLessonForm({ ...lessonForm, video_url: e.target.value })}
                            placeholder="https://your-server.com/videos/..."
                        />
                    </div>
                    <div className="form-group">
                        <label>Duration</label>
                        <input
                            type="text"
                            value={lessonForm.duration}
                            onChange={(e) => {
                                let value = e.target.value.replace(/[^0-9:]/g, '');
                                if (value.length === 2 && !value.includes(':') && e.nativeEvent.inputType !== 'deleteContentBackward') {
                                    value = value + ':';
                                }
                                if (value.length > 5) return;
                                setLessonForm({ ...lessonForm, duration: value });
                            }}
                            placeholder="00:00"
                            maxLength={5}
                        />
                    </div>
                    <div className="form-group">
                        <label>Description</label>
                        <textarea
                            value={lessonForm.description}
                            onChange={(e) => setLessonForm({ ...lessonForm, description: e.target.value })}
                            placeholder="What will students learn?"
                            rows={2}
                        />
                    </div>

                    {/* Add Quiz Checkbox */}
                    <div className="form-group checkbox-group">
                        <label className="checkbox-label">
                            <input
                                type="checkbox"
                                checked={lessonForm.has_quiz}
                                onChange={(e) => setLessonForm({ ...lessonForm, has_quiz: e.target.checked })}
                            />
                            <span>Add Quiz</span>
                        </label>
                    </div>

                    {/* Quiz Fields - shown when Add Quiz is checked */}
                    {lessonForm.has_quiz && (
                        <div className="quiz-fields">
                            <div className="form-group">
                                <label>Quiz Question</label>
                                <textarea
                                    value={lessonForm.quiz_question}
                                    onChange={(e) => setLessonForm({ ...lessonForm, quiz_question: e.target.value })}
                                    placeholder="Enter your question..."
                                    required={lessonForm.has_quiz}
                                    rows={3}
                                />
                            </div>
                            <div className="form-group">
                                <label>Correct Answer</label>
                                <input
                                    type="text"
                                    value={lessonForm.quiz_answer}
                                    onChange={(e) => setLessonForm({ ...lessonForm, quiz_answer: e.target.value })}
                                    placeholder="Enter the correct answer..."
                                    required={lessonForm.has_quiz}
                                />
                            </div>
                            <div className="form-group timestamp-group">
                                <label>Question Timestamp (mm:ss)</label>
                                <input
                                    type="text"
                                    value={lessonForm.quiz_timestamp}
                                    onChange={(e) => {
                                        let value = e.target.value.replace(/[^0-9:]/g, '');
                                        if (value.length === 2 && !value.includes(':') && e.nativeEvent.inputType !== 'deleteContentBackward') {
                                            value = value + ':';
                                        }
                                        if (value.length > 5) return;
                                        setLessonForm({ ...lessonForm, quiz_timestamp: value });
                                    }}
                                    placeholder="00:05 (5 seconds into video)"
                                    maxLength={5}
                                />
                                <small className="field-hint">When should this question appear? (Leave empty for end of video)</small>
                            </div>
                        </div>
                    )}

                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={() => setIsLessonModalOpen(false)}>Cancel</button>
                        <button type="submit" className="btn-submit">Add Lesson</button>
                    </div>
                </form>
            </Modal>
            {/* Delete Course Confirmation Modal */}
            <Modal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                title=""
            >
                <div className="delete-confirm-content">
                    <div className="delete-icon">
                        <Trash2 size={48} />
                    </div>
                    <h3>Delete Course</h3>
                    <p>Are you sure you want to delete <strong>{course?.title}</strong>?</p>
                    <p className="warning-text">This will delete all modules and lessons. This action cannot be undone.</p>

                    <div className="delete-actions">
                        <button className="btn-cancel" onClick={() => setIsDeleteModalOpen(false)}>
                            Cancel
                        </button>
                        <button className="btn-delete" onClick={handleDeleteCourse}>
                            Delete
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Edit Course Modal */}
            <Modal
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                title="Edit Course"
            >
                <form onSubmit={handleEditCourse} className="create-form">
                    <div className="form-group">
                        <label>Course Title</label>
                        <input
                            type="text"
                            value={editForm.title}
                            onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                            placeholder="Enter course title"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Description</label>
                        <textarea
                            value={editForm.description}
                            onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                            placeholder="Enter course description"
                            rows={3}
                        />
                    </div>
                    <div className="form-group">
                        <label>Status</label>
                        <select
                            value={editForm.status}
                            onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                        >
                            <option value="draft">Draft</option>
                            <option value="published">Published</option>
                        </select>
                    </div>
                    <div className="form-group checkbox-group">
                        <label className="checkbox-label">
                            <input type="checkbox" checked={editForm.requiresAnnualRetraining} onChange={(e) => setEditForm({ ...editForm, requiresAnnualRetraining: e.target.checked })} />
                            Annual retraining required
                        </label>
                    </div>
                    {editForm.requiresAnnualRetraining && <div className="form-group">
                        <label>Renewal period (months)</label>
                        <input type="number" min="1" value={editForm.renewalMonths} onChange={(e) => setEditForm({ ...editForm, renewalMonths: e.target.value })} />
                    </div>}
                    <div className="form-group">
                        <label>Employer plan version</label>
                        <input type="text" value={editForm.planVersion} onChange={(e) => setEditForm({ ...editForm, planVersion: e.target.value })} placeholder="e.g. WPVPP v1.0 — January 2026" />
                    </div>
                    <div className="form-group">
                        <label>Training contents / summary</label>
                        <textarea value={editForm.trainingSummary} onChange={(e) => setEditForm({ ...editForm, trainingSummary: e.target.value })} rows={3} placeholder="Topics covered in this training session" />
                    </div>
                    <div className="form-group">
                        <label>Training facilitator</label>
                        <input type="text" value={editForm.trainingFacilitatorName} onChange={(e) => setEditForm({ ...editForm, trainingFacilitatorName: e.target.value })} placeholder="Name of trainer or instructor" />
                    </div>
                    <div className="form-group">
                        <label>Facilitator qualifications</label>
                        <textarea value={editForm.trainingFacilitatorQualifications} onChange={(e) => setEditForm({ ...editForm, trainingFacilitatorQualifications: e.target.value })} rows={2} placeholder="Relevant plan knowledge, training, or credentials" />
                    </div>
                    <div className="form-group">
                        <label>Knowledgeable company contact</label>
                        <input type="text" value={editForm.companyContactName} onChange={(e) => setEditForm({ ...editForm, companyContactName: e.target.value })} placeholder="Name" />
                        <input type="text" value={editForm.companyContactTitle} onChange={(e) => setEditForm({ ...editForm, companyContactTitle: e.target.value })} placeholder="Job title" style={{ marginTop: '8px' }} />
                        <input type="text" value={editForm.companyContactMethod} onChange={(e) => setEditForm({ ...editForm, companyContactMethod: e.target.value })} placeholder="Email, phone, or other contact method" style={{ marginTop: '8px' }} />
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={() => setIsEditModalOpen(false)}>Cancel</button>
                        <button type="submit" className="btn-submit">Save Changes</button>
                    </div>
                </form>
            </Modal>

            {/* Edit Lesson Modal */}
            <Modal isOpen={isEditLessonModalOpen} onClose={() => setIsEditLessonModalOpen(false)} title="Edit Lesson">
                <form onSubmit={handleEditLesson} className="create-form">
                    <div className="form-group">
                        <label>Lesson Title</label>
                        <input
                            type="text"
                            value={editLessonForm.title}
                            onChange={(e) => setEditLessonForm({ ...editLessonForm, title: e.target.value })}
                            placeholder="Enter lesson title"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Video URL</label>
                        <input
                            type="text"
                            value={editLessonForm.video_url}
                            onChange={(e) => setEditLessonForm({ ...editLessonForm, video_url: e.target.value })}
                            placeholder="YouTube or video URL"
                        />
                    </div>
                    <div className="form-group">
                        <label>Duration (mm:ss)</label>
                        <input
                            type="text"
                            value={editLessonForm.duration}
                            onChange={(e) => setEditLessonForm({ ...editLessonForm, duration: e.target.value })}
                            placeholder="5:30"
                        />
                    </div>
                    <div className="form-group">
                        <label>Quiz Popup Timestamp (mm:ss)</label>
                        <input
                            type="text"
                            value={editLessonForm.quiz_timestamp}
                            onChange={(e) => {
                                let value = e.target.value.replace(/[^0-9:]/g, '');
                                if (value.length === 2 && !value.includes(':') && e.nativeEvent.inputType !== 'deleteContentBackward') {
                                    value = value + ':';
                                }
                                if (value.length > 5) return;
                                setEditLessonForm({ ...editLessonForm, quiz_timestamp: value });
                            }}
                            placeholder="0:30"
                            disabled={!editLessonForm.quiz_id}
                        />
                        {!editLessonForm.quiz_id && <small style={{ color: '#94a3b8', fontSize: '0.8rem', marginTop: '0.25rem', display: 'block' }}>No quiz attached to this lesson.</small>}
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={() => setIsEditLessonModalOpen(false)}>Cancel</button>
                        <button type="submit" className="btn-submit">Save Changes</button>
                    </div>
                </form>
            </Modal>
        </div>
    );
};
