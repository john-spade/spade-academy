import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Lock, CheckCircle, BookOpen } from 'lucide-react';
import api from '../services/api';
import '../styles/training.css';

export const TrainingPage = () => {
    const navigate = useNavigate();
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [watchedLessons, setWatchedLessons] = useState(() => {
        const saved = localStorage.getItem('watchedLessons');
        return saved ? JSON.parse(saved) : [];
    });

    useEffect(() => {
        fetchCourses();
    }, []);

    const fetchCourses = async () => {
        try {
            const response = await api.getCourses();
            // Get full course details with modules and lessons
            const coursesWithDetails = await Promise.all(
                (response.data || []).map(async (course) => {
                    try {
                        const fullCourse = await api.getCourse(course.id);
                        return fullCourse.data;
                    } catch {
                        return course;
                    }
                })
            );
            setCourses(coursesWithDetails);
        } catch (error) {
            console.error('Failed to fetch courses:', error);
        } finally {
            setLoading(false);
        }
    };

    const getAllLessons = (course) => {
        if (!course?.modules) return [];
        const lessons = [];
        course.modules.forEach((module, moduleIndex) => {
            module.lessons?.forEach((lesson, lessonIndex) => {
                lessons.push({
                    ...lesson,
                    moduleIndex: moduleIndex + 1,
                    lessonIndex: lessonIndex + 1
                });
            });
        });
        return lessons;
    };

    const isLessonUnlocked = (lessons, index) => {
        // First lesson is always unlocked
        if (index === 0) return true;
        // Other lessons unlock when previous is watched
        const previousLesson = lessons[index - 1];
        return watchedLessons.includes(String(previousLesson?.id));
    };

    const isLessonWatched = (lessonId) => {
        return watchedLessons.includes(String(lessonId));
    };

    const handleLessonClick = (lesson, lessons, index) => {
        if (isLessonUnlocked(lessons, index)) {
            navigate(`/training/${lesson.id}`);
        }
    };

    if (loading) {
        return (
            <div className="training-page">
                <div className="training-loading">Loading training modules...</div>
            </div>
        );
    }

    return (
        <div className="training-page">
            <header className="training-header">
                <div className="training-logo">
                    <BookOpen size={32} />
                </div>
                <h1>Spade Security Training</h1>
                <p>Complete each lesson in order to unlock the next one</p>
            </header>

            <main className="training-content">
                {courses.length === 0 ? (
                    <div className="no-courses">
                        <p>No training courses available yet.</p>
                    </div>
                ) : (
                    courses.map((course) => {
                        const lessons = getAllLessons(course);
                        const completedCount = lessons.filter(l => isLessonWatched(l.id)).length;

                        return (
                            <div key={course.id} className="training-course">
                                <div className="course-banner">
                                    <h2>{course.title}</h2>
                                    <p>{course.description}</p>
                                    <div className="course-progress">
                                        <div className="progress-bar">
                                            <div
                                                className="progress-fill"
                                                style={{ width: `${lessons.length > 0 ? (completedCount / lessons.length) * 100 : 0}%` }}
                                            />
                                        </div>
                                        <span>{completedCount} / {lessons.length} lessons completed</span>
                                    </div>
                                </div>

                                <div className="lessons-grid">
                                    {lessons.map((lesson, index) => {
                                        const unlocked = isLessonUnlocked(lessons, index);
                                        const watched = isLessonWatched(lesson.id);

                                        return (
                                            <div
                                                key={lesson.id}
                                                className={`lesson-card ${unlocked ? 'unlocked' : 'locked'} ${watched ? 'watched' : ''}`}
                                                onClick={() => handleLessonClick(lesson, lessons, index)}
                                            >
                                                <div className="lesson-number">
                                                    Lesson {index + 1}
                                                </div>
                                                <div className="lesson-icon">
                                                    {watched ? (
                                                        <CheckCircle size={32} />
                                                    ) : unlocked ? (
                                                        <Play size={32} />
                                                    ) : (
                                                        <Lock size={32} />
                                                    )}
                                                </div>
                                                <h3>{lesson.title}</h3>
                                                <div className="lesson-status">
                                                    {watched ? 'Completed' : unlocked ? 'Start Lesson' : 'Locked'}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })
                )}
            </main>

            <footer className="training-footer">
                <p>© 2024 Spade Security Services</p>
            </footer>
        </div>
    );
};
