import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
    PlayCircle, CheckCircle2, Lock, FileText, AlertTriangle,
    Award, ChevronRight, ClipboardList,
} from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import { CourseCompliancePanel } from '../components/CourseCompliancePanel';
import '../styles/courseDetail.css';

const formatDuration = (seconds) => (seconds ? `${Math.round(seconds / 60)} min` : null);

/**
 * Course overview: what the course covers, where the learner is, and what is
 * blocking them. Modules unlock in order, so the ordered flow the training
 * record asserts is the flow the learner actually experienced.
 */
export function CourseDetailPage() {
    const { courseId } = useParams();
    const navigate = useNavigate();

    const [state, setState] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;

        Promise.all([
            api.getModules(courseId),
            api.courseCompliance(courseId),
            api.myEnrollments(),
            api.myPlanRequirement(courseId).catch(() => ({ required: false })),
        ])
            .then(([modules, compliance, enrollments, planRequirement]) => {
                if (cancelled) return;
                const enrollment = enrollments.find((row) => row.courseId === courseId) ?? null;
                setState({ modules, compliance, enrollment, planRequirement });
            })
            .catch((err) => {
                if (!cancelled) setError(errorMessage(err, 'We could not load this course.'));
            });

        return () => { cancelled = true; };
    }, [courseId]);

    if (error) {
        return (
            <div className="page-state error">
                <AlertTriangle size={24} aria-hidden="true" />
                <p>{error}</p>
                <Link className="text-link" to="/">Back to your training</Link>
            </div>
        );
    }

    if (!state) return <LoadingScreen message="Loading the course…" />;

    const { modules, compliance, enrollment, planRequirement } = state;
    const course = compliance.course;
    const progress = enrollment?.progress;
    const planBlocked = planRequirement?.required;

    // A module opens once every earlier one is finished, so the ordered flow the
    // training record asserts is the flow the learner actually took.
    const moduleStates = modules.map((module, index) => {
        const complete = module.videoWatched && module.quizPassed !== false;
        const earlierDone = modules.slice(0, index).every((m) => m.videoWatched);
        return { ...module, complete, locked: planBlocked || !earlierDone };
    });

    const nextModule = moduleStates.find((m) => !m.complete && !m.locked);

    return (
        <div className="course-detail">
            <header className="course-head">
                <p className="eyebrow">
                    {enrollment?.source === 'CORPORATE' ? 'Assigned by your employer' : 'Your training'}
                </p>
                <h1>{course.title}</h1>
                {course.trainingSummary && <p className="course-summary">{course.trainingSummary}</p>}

                {progress && (
                    <div className="course-progress">
                        <div
                            className="progress-track"
                            role="progressbar"
                            aria-valuenow={progress.completionPercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Course progress"
                        >
                            <span
                                className={`progress-fill ${progress.isComplete ? 'done' : ''}`}
                                style={{ width: `${progress.completionPercent}%` }}
                            />
                        </div>
                        <p>
                            {progress.isComplete
                                ? 'Course complete'
                                : `${progress.clearedGates} of ${progress.totalGates} sections complete`}
                        </p>
                    </div>
                )}
            </header>

            {planBlocked && (
                <div className="callout callout-action">
                    <FileText size={20} aria-hidden="true" />
                    <div>
                        <strong>Review your workplace plan first</strong>
                        <p>
                            California requires you to be trained on your employer&rsquo;s own written plan.
                            Read it and sign off, and this course unlocks straight away.
                        </p>
                    </div>
                    <button type="button" className="button" onClick={() => navigate('/plan')}>
                        Review the plan
                    </button>
                </div>
            )}

            {!enrollment && !planBlocked && (
                <div className="callout callout-warn">
                    <AlertTriangle size={20} aria-hidden="true" />
                    <p>You are not enrolled in this course yet. <Link to="/catalog">Enroll from the catalog</Link>.</p>
                </div>
            )}

            {progress?.isComplete && (
                <div className="callout callout-good">
                    <Award size={20} aria-hidden="true" />
                    <p>You have completed this course. <Link to="/">See your certificate</Link>.</p>
                </div>
            )}

            {nextModule && (
                <div className="resume-bar">
                    <div>
                        <p className="eyebrow">Up next</p>
                        <strong>{nextModule.title}</strong>
                    </div>
                    <button
                        type="button"
                        className="button"
                        onClick={() => navigate(`/training/${courseId}/${nextModule.id}`)}
                    >
                        <PlayCircle size={16} aria-hidden="true" /> Continue
                    </button>
                </div>
            )}

            <section className="module-section">
                <h2>What this course covers</h2>
                <ol className="module-list">
                    {moduleStates.map((module, index) => (
                        <li
                            key={module.id}
                            className={`module ${module.complete ? 'is-done' : ''} ${module.locked ? 'is-locked' : ''}`}
                        >
                            <span className="module-index" aria-hidden="true">{index + 1}</span>

                            <div className="module-body">
                                <h3>{module.title}</h3>
                                {module.description && <p>{module.description}</p>}
                                <p className="module-meta">
                                    {module.lessonCount > 0 && `${module.lessonCount} lesson${module.lessonCount === 1 ? '' : 's'}`}
                                    {module.lessonCount > 0 && module.video ? ' · ' : ''}
                                    {module.video && formatDuration(module.duration)}
                                    {module.quizPassed && ' · Assessment passed'}
                                </p>
                            </div>

                            <div className="module-action">
                                {module.complete ? (
                                    <span className="pill pill-good"><CheckCircle2 size={13} aria-hidden="true" /> Done</span>
                                ) : module.locked ? (
                                    <span className="pill"><Lock size={13} aria-hidden="true" /> Locked</span>
                                ) : (
                                    <button
                                        type="button"
                                        className="button ghost"
                                        onClick={() => navigate(`/training/${courseId}/${module.id}`)}
                                    >
                                        Open <ChevronRight size={15} aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        </li>
                    ))}
                </ol>
            </section>

            {compliance.employerPlan && (
                <section className="employer-panel">
                    <h2><ClipboardList size={18} aria-hidden="true" /> Your workplace details</h2>
                    <dl>
                        {course.companyContactName && (
                            <div>
                                <dt>Who to contact</dt>
                                <dd>
                                    {course.companyContactName}
                                    {course.companyContactTitle && `, ${course.companyContactTitle}`}
                                    {course.companyContactMethod && <span>{course.companyContactMethod}</span>}
                                </dd>
                            </div>
                        )}
                        {compliance.employerPlan.reportingProcedure && (
                            <div><dt>How to report</dt><dd>{compliance.employerPlan.reportingProcedure}</dd></div>
                        )}
                        {compliance.employerPlan.evacuationRoutes && (
                            <div><dt>Evacuation routes</dt><dd>{compliance.employerPlan.evacuationRoutes}</dd></div>
                        )}
                        {compliance.employerPlan.emergencyNumbers && (
                            <div><dt>Emergency numbers</dt><dd>{compliance.employerPlan.emergencyNumbers}</dd></div>
                        )}
                        {compliance.employerPlan.siteNotes && (
                            <div><dt>Site notes</dt><dd>{compliance.employerPlan.siteNotes}</dd></div>
                        )}
                    </dl>
                </section>
            )}

            <CourseCompliancePanel courseId={courseId} />

            {course.trainingFacilitatorName && (
                <p className="facilitator-note">
                    Training delivered by <strong>{course.trainingFacilitatorName}</strong>
                    {course.trainingFacilitatorQualifications && ` — ${course.trainingFacilitatorQualifications}`}.
                </p>
            )}
        </div>
    );
}

export default CourseDetailPage;
