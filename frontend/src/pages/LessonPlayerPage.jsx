import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import ReactPlayer from 'react-player';
import { CheckCircle2, AlertTriangle, ArrowLeft, ArrowRight, ClipboardCheck } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { QuizModal } from '../components/QuizModal';
import { useNotification } from '../context/NotificationContext';
import '../styles/lessonPlayer.css';

/** How often the player reports its position. The server credits only elapsed
 *  wall-clock time, so a shorter interval does not earn progress faster. */
const HEARTBEAT_SECONDS = 15;

/**
 * The module player: ordered lessons, then the video, then the assessment.
 *
 * Watch progress is proposed by the client and decided by the server — the
 * response is the source of truth for whether the video counts as watched.
 */
export function LessonPlayerPage() {
    const { courseId, lessonSlug: moduleId } = useParams();
    const navigate = useNavigate();
    const { notify } = useNotification();

    const [module, setModule] = useState(null);
    const [lessons, setLessons] = useState([]);
    const [activeLesson, setActiveLesson] = useState(0);
    const [watch, setWatch] = useState({ watchedSeconds: 0, requiredSeconds: 0, videoWatched: false });
    const [quizOpen, setQuizOpen] = useState(false);
    const [error, setError] = useState(null);
    const [saving, setSaving] = useState(false);

    const playerRef = useRef(null);
    const lastReported = useRef(0);

    const load = useCallback(async () => {
        try {
            const modules = await api.getModules(courseId);
            const current = modules.find((m) => m.id === moduleId);
            if (!current) { setError('That section is not part of this course.'); return; }

            setModule(current);
            setWatch((value) => ({ ...value, videoWatched: current.videoWatched }));

            if (current.lessonCount > 0) {
                const rows = await api.getLessons(moduleId);
                setLessons(rows);
                const firstUnfinished = rows.findIndex((lesson) => !lesson.completed);
                setActiveLesson(firstUnfinished === -1 ? rows.length - 1 : firstUnfinished);
            }

            // SB 553 counts the opportunity to ask as the interactive element,
            // so record that it was presented even if nothing is asked.
            api.recordInteractionOffer(courseId, moduleId).catch(() => {});
        } catch (err) {
            setError(errorMessage(err, 'We could not load this section.'));
        }
    }, [courseId, moduleId]);

    useEffect(() => { load(); }, [load]);

    /** Reports the current position; the server decides what it is worth. */
    const reportProgress = useCallback(async (seconds) => {
        try {
            const result = await api.reportWatchProgress(moduleId, Math.floor(seconds));
            setWatch({
                watchedSeconds: result.watchedSeconds ?? 0,
                requiredSeconds: result.requiredSeconds ?? 0,
                videoWatched: Boolean(result.videoWatched),
            });
            if (result.videoWatched && !result.alreadyComplete) {
                notify({ type: 'success', message: 'This video is now marked complete.' });
            }
        } catch (err) {
            if (err?.response?.data?.code === 'PLAN_ACKNOWLEDGEMENT_REQUIRED') {
                navigate('/plan');
                return;
            }
            // A dropped heartbeat is not worth interrupting the learner for.
            console.warn('Progress report failed:', errorMessage(err));
        }
    }, [moduleId, notify, navigate]);

    const handleProgress = ({ playedSeconds }) => {
        if (watch.videoWatched) return;
        if (playedSeconds - lastReported.current < HEARTBEAT_SECONDS) return;
        lastReported.current = playedSeconds;
        reportProgress(playedSeconds);
    };

    const handleCompleteLesson = async (lesson) => {
        setSaving(true);
        try {
            await api.completeLesson(lesson.id);
            const rows = await api.getLessons(moduleId);
            setLessons(rows);
            const nextIndex = rows.findIndex((row) => !row.completed);
            if (nextIndex !== -1) setActiveLesson(nextIndex);
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'We could not save your progress.') });
        } finally {
            setSaving(false);
        }
    };

    if (error) {
        return (
            <div className="page-state error">
                <AlertTriangle size={24} aria-hidden="true" />
                <p>{error}</p>
                <Link className="text-link" to={`/training/${courseId}`}>Back to the course</Link>
            </div>
        );
    }

    if (!module) return <LoadingScreen message="Loading this section…" />;

    const lessonsDone = lessons.length > 0 && lessons.every((lesson) => lesson.completed);
    const videoDone = !module.video || watch.videoWatched;
    const canTakeQuiz = lessonsDone !== false && videoDone;
    const lesson = lessons[activeLesson];
    const watchPercent = watch.requiredSeconds > 0
        ? Math.min(100, Math.round((watch.watchedSeconds / watch.requiredSeconds) * 100))
        : 0;

    return (
        <div className="lesson-player">
            <header className="player-head">
                <Link className="text-link back" to={`/training/${courseId}`}>
                    <ArrowLeft size={16} aria-hidden="true" /> Back to the course
                </Link>
                <h1>{module.title}</h1>
                {module.description && <p className="sub">{module.description}</p>}
            </header>

            {lessons.length > 0 && (
                <section className="lesson-section">
                    <nav className="lesson-rail" aria-label="Lessons in this section">
                        <ol>
                            {lessons.map((row, index) => {
                                // Lessons unlock in order, matching the server's own gate.
                                const locked = index > 0 && !lessons[index - 1].completed;
                                return (
                                    <li key={row.id}>
                                        <button
                                            type="button"
                                            className={`lesson-tab ${index === activeLesson ? 'is-active' : ''} ${row.completed ? 'is-done' : ''}`}
                                            onClick={() => setActiveLesson(index)}
                                            disabled={locked && !row.completed}
                                            aria-current={index === activeLesson ? 'true' : undefined}
                                        >
                                            <span className="tab-index">{index + 1}</span>
                                            <span className="tab-title">{row.title}</span>
                                            {row.completed && <CheckCircle2 size={14} aria-label="Completed" />}
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                    </nav>

                    {lesson && (
                        <article className="lesson-body">
                            <h2>{lesson.title}</h2>
                            {lesson.content.split(/\n{2,}/).map((paragraph, index) => (
                                <p key={index}>{paragraph}</p>
                            ))}

                            {!lesson.completed && (
                                <button
                                    type="button"
                                    className="button"
                                    onClick={() => handleCompleteLesson(lesson)}
                                    disabled={saving}
                                >
                                    {saving ? 'Saving…' : 'Mark as read and continue'}{' '}
                                    <ArrowRight size={16} aria-hidden="true" />
                                </button>
                            )}
                        </article>
                    )}
                </section>
            )}

            {module.video && (
                <section className="video-section">
                    <h2>Watch</h2>
                    <div className="video-frame">
                        <ReactPlayer
                            ref={playerRef}
                            src={module.video}
                            controls
                            width="100%"
                            height="100%"
                            onTimeUpdate={(event) => handleProgress({ playedSeconds: event.target.currentTime })}
                            onEnded={() => reportProgress(module.duration || 0)}
                        />
                    </div>

                    {watch.videoWatched ? (
                        <p className="watch-status done">
                            <CheckCircle2 size={16} aria-hidden="true" /> You have watched this video.
                        </p>
                    ) : (
                        <>
                            <div
                                className="progress-track slim"
                                role="progressbar"
                                aria-valuenow={watchPercent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label="Video watched"
                            >
                                <span className="progress-fill" style={{ width: `${watchPercent}%` }} />
                            </div>
                            <p className="watch-status">
                                {watchPercent}% watched. Skipping ahead does not count &mdash; your employer&rsquo;s
                                record has to show you actually saw this.
                            </p>
                        </>
                    )}
                </section>
            )}

            <section className="quiz-section">
                <h2>Check your understanding</h2>
                {canTakeQuiz ? (
                    <button type="button" className="button" onClick={() => setQuizOpen(true)}>
                        <ClipboardCheck size={16} aria-hidden="true" /> Start the assessment
                    </button>
                ) : (
                    <p className="muted">
                        {lessons.length > 0 && !lessonsDone
                            ? 'Finish every lesson above to unlock the assessment.'
                            : 'Watch the video above to unlock the assessment.'}
                    </p>
                )}
            </section>

            {quizOpen && (
                <QuizModal
                    moduleId={moduleId}
                    onClose={() => setQuizOpen(false)}
                    onPassed={() => {
                        setQuizOpen(false);
                        notify({ type: 'success', message: 'Assessment passed.' });
                        navigate(`/training/${courseId}`);
                    }}
                />
            )}
        </div>
    );
}

export default LessonPlayerPage;
