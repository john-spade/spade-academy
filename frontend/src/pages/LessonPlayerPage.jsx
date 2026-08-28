import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Play, Layout, Maximize, CheckCircle, Lock, ArrowLeft } from 'lucide-react';
import YouTube from 'react-youtube';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { QuizModal } from '../components/QuizModal';
import '../styles/lessonPlayer.css';

const LessonPlayerPage = () => {
    const { courseSlug, lessonSlug } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const notification = useNotification();

    // State
    const [lesson, setLesson] = useState(null);
    const [course, setCourse] = useState(null);
    const [loading, setLoading] = useState(true);
    const [theaterMode, setTheaterMode] = useState(false);
    const [videoUrl, setVideoUrl] = useState('');
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isVideoEnded, setIsVideoEnded] = useState(false);
    const [userProgress, setUserProgress] = useState(new Set());

    // Quiz State
    const [quizzes, setQuizzes] = useState([]);
    const [triggeredQuizzes, setTriggeredQuizzes] = useState(new Set());

    const handleBack = () => {
        if (user?.role === 'admin') {
            navigate('/courses');
        } else {
            navigate('/guard/dashboard');
        }
    };
    const [showQuizModal, setShowQuizModal] = useState(false);
    const [currentQuizGroup, setCurrentQuizGroup] = useState([]);
    const [videoDuration, setVideoDuration] = useState(0);
    const playerRef = useRef(null);
    const timerRef = useRef(null);

    // Initial Fetch
    useEffect(() => {
        const fetchLessonData = async () => {
            setIsVideoEnded(false); // Reset overlay
            try {
                let currentLesson = null;
                let currentCourse = null;

                // Scenario A: We have courseSlug (Admin/Standard Route)
                if (courseSlug) {
                    const courseRes = await api.getCourse(courseSlug);
                    currentCourse = courseRes;
                    console.log("Debug: Course loaded", courseRes);
                    console.log("Debug: Looking for lessonSlug:", lessonSlug);

                    // Find lesson
                    if (courseRes && courseRes.modules) {
                        for (const mod of courseRes.modules) {
                            const l = mod.lessons.find(l => {
                                const slug = l.slug || l.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                                // console.log(`Checking lesson: ${l.title} (Slug: ${slug}, ID: ${l.id}) vs ${lessonSlug}`);
                                return slug === lessonSlug || l.id === lessonSlug || l.$id === lessonSlug;
                            });
                            if (l) {
                                currentLesson = l;
                                break;
                            }
                        }
                    }
                }
                // Scenario B: We ONLY have lessonSlug (Guard Route)
                else if (lessonSlug) {
                    // Fetch lesson directly
                    try {
                        const lessonRes = await api.getLesson(lessonSlug);
                        currentLesson = lessonRes;

                        // Now try to fetch course context if possible
                        // Handle both moduleId (camelCase from Appwrite) and module_id (snake_case from imported JSON)
                        const mId = lessonRes.moduleId || lessonRes.module_id;
                        if (mId) {
                            try {
                                const courseDoc = await api.getCourseByModule(mId);
                                // Fetch full course details (modules & lessons) using the ID
                                const fullCourse = await api.getCourse(courseDoc.$id);
                                currentCourse = fullCourse;
                            } catch (e) {
                                console.warn("Could not fetch course context", e);
                            }
                        }
                    } catch (e) {
                        // Fallback or error
                        console.error("Failed to fetch lesson by slug", e);
                    }
                }

                if (!currentLesson) throw new Error('Lesson not found');

                // ID Alignment Fix: Ensure lesson object matches course data (for consistent IDs)
                if (currentCourse && currentLesson) {
                    let found = null;
                    if (currentCourse.modules) {
                        for (const m of currentCourse.modules) {
                            if (m.lessons) {
                                const match = m.lessons.find(l =>
                                    // Match by Slug, ID, or Title
                                    (l.slug && l.slug === lessonSlug) ||
                                    (l.id && String(l.id) === String(currentLesson.id)) ||
                                    l.title === currentLesson.title
                                );
                                if (match) {
                                    found = match;
                                    break;
                                }
                            }
                        }
                    }
                    if (found) {
                        console.log("Aligned lesson ID:", found.$id || found.id);
                        currentLesson = found;
                    }
                }

                // Set Data
                setLesson(currentLesson);
                if (currentCourse) setCourse(currentCourse);

                // Extract Video ID
                let vId = '';
                if (currentLesson.video_url) {
                    const url = currentLesson.video_url;
                    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
                    const match = url.match(regExp);
                    vId = (match && match[2].length === 11) ? match[2] : null;
                }
                setVideoUrl(vId);

                // Fetch Quizzes for this lesson
                try {
                    const quizRes = await api.getLessonQuizzes(currentLesson.id);
                    setQuizzes(quizRes || []);
                } catch (err) {
                    console.warn('Failed to load quizzes', err);
                }

                // Mark Lesson as Started
                if (user?.$id) {
                    api.markLessonStarted(user.$id, String(currentLesson.id || currentLesson.$id)).then(() => {
                        // Refresh progress silently
                        fetchProgress();
                    });
                }

            } catch (error) {
                console.error('Error loading lesson:', error);
                notification.error('Failed to load lesson content.');
            } finally {
                setLoading(false);
            }
        };

        const fetchProgress = async () => {
            if (user?.$id) {
                // Fetch DB Progress
                const dbProg = await api.getUserProgress(user.$id);
                // Fetch Local Fallback
                const localProg = JSON.parse(localStorage.getItem(`progress_${user.$id}`) || '[]');
                // Merge
                const merged = new Set([...Array.from(dbProg), ...localProg].map(String));
                setUserProgress(merged);
            }
        };



        if (lessonSlug) {
            fetchLessonData();
            fetchProgress();
        } else {
            setLoading(false); // No slug provided
        }

        return () => stopTimer();
    }, [courseSlug, lessonSlug, user]);

    // Keyboard Shortcuts
    useEffect(() => {
        const handleKeyPress = (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key === 'f') toggleFullscreen();
            if (e.key === 't') setTheaterMode(prev => !prev);
        };
        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, []);

    // Timer Logic for Quizzes
    const startTimer = () => {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = setInterval(checkQuizTriggers, 1000);
    };

    const stopTimer = () => {
        if (timerRef.current) clearInterval(timerRef.current);
    };

    const checkQuizTriggers = async () => {
        if (!playerRef.current || showQuizModal) return;

        try {
            // getCurrentTime returns seconds
            const currentTime = await playerRef.current.getCurrentTime();
            const timeInt = Math.floor(currentTime);

            // Early overlay trigger - show 2 seconds before video ends to hide YouTube suggestions
            if (videoDuration > 0 && currentTime >= videoDuration - 2 && !isVideoEnded) {
                setIsVideoEnded(true);
                playerRef.current.pauseVideo();
                // Trigger completion logic
                if (user?.$id && lesson?.id) {
                    const lid = String(lesson.$id || lesson.id);
                    api.markLessonComplete(user.$id, lid).then(success => {
                        if (!success) console.warn("Background progress save failed");
                    });
                    const localKey = `progress_${user.$id}`;
                    const localData = JSON.parse(localStorage.getItem(localKey) || '[]');
                    if (!localData.includes(lid)) {
                        localData.push(lid);
                        localStorage.setItem(localKey, JSON.stringify(localData));
                    }
                    notification.success("Lesson Completed!");
                    setUserProgress(prev => new Set(prev).add(lid));
                    // Auto-advance
                    if (course?.modules) {
                        const allLessons = [];
                        course.modules.forEach(m => {
                            if (m.lessons) allLessons.push(...m.lessons);
                        });
                        const currentId = String(lesson.id || lesson.$id);
                        const currentIndex = allLessons.findIndex(l => String(l.id || l.$id) === currentId);
                        if (currentIndex !== -1 && currentIndex < allLessons.length - 1) {
                            const nextLesson = allLessons[currentIndex + 1];
                            setTimeout(() => handleSidebarClick(nextLesson), 3000);
                        } else {
                            setTimeout(() => navigate('/guard/dashboard'), 3000);
                        }
                    }
                }
                return;
            }

            // Find quizzes at this second that haven't been triggered
            // Use a small window (current second)
            // But ensure we don't re-trigger if already passed? 
            // Logic: trigger if (timestamp <= currentTime) AND (timestamp > currentTime - 2) AND not triggered
            const activeQuizzes = quizzes.filter(q =>
                q.timestamp_seconds !== null &&
                q.timestamp_seconds <= timeInt &&
                q.timestamp_seconds > timeInt - 2 &&
                !triggeredQuizzes.has(q.timestamp_seconds)
            );

            if (activeQuizzes.length > 0) {
                // Trigger Quiz Group
                const timestamp = activeQuizzes[0].timestamp_seconds;

                // Get ALL quizzes at this specific timestamp (in case multiple questions)
                const quizzesAtTime = quizzes.filter(q => q.timestamp_seconds === timestamp);

                playerRef.current.pauseVideo();
                setCurrentQuizGroup(quizzesAtTime);
                setShowQuizModal(true);
                setTriggeredQuizzes(prev => new Set(prev).add(timestamp));
            }
        } catch (e) {
            // Player might not be ready
        }
    };

    const handlePlayerReady = (event) => {
        playerRef.current = event.target;
        // Get video duration for early overlay trigger
        const duration = event.target.getDuration();
        if (duration) setVideoDuration(duration);
    };

    const handlePlayerStateChange = async (event) => {
        // 1 = Playing, 0 = Ended
        const state = event.data;
        const playing = state === 1;
        setIsPlaying(playing);

        if (playing) {
            startTimer();
        } else {
            stopTimer();
        }

        // Handle Video Completion
        if (state === 0) { // ENDED
            setIsVideoEnded(true);

            if (user?.$id && lesson?.id) {
                const lid = String(lesson.$id || lesson.id);
                // Optimistic Update: Mark complete visually and proceed, even if API fails (e.g. network)
                api.markLessonComplete(user.$id, lid).then(success => {
                    if (!success) console.warn("Background progress save failed");
                });

                // PERSIST OFFLINE/LOCAL PROGRESS
                const localKey = `progress_${user.$id}`;
                const localData = JSON.parse(localStorage.getItem(localKey) || '[]');
                if (!localData.includes(lid)) {
                    localData.push(lid);
                    localStorage.setItem(localKey, JSON.stringify(localData));
                }

                notification.success("Lesson Completed!");
                // Update local progress
                setUserProgress(prev => new Set(prev).add(lid));

                // Auto-advance logic
                if (course?.modules) {
                    const allLessons = [];
                    course.modules.forEach(m => {
                        if (m.lessons) allLessons.push(...m.lessons);
                    });

                    const currentId = String(lesson.id || lesson.$id);
                    const currentIndex = allLessons.findIndex(l => String(l.id || l.$id) === currentId);

                    if (currentIndex !== -1 && currentIndex < allLessons.length - 1) {
                        const nextLesson = allLessons[currentIndex + 1];
                        console.log("Auto-advancing to:", nextLesson.title);
                        setTimeout(() => {
                            handleSidebarClick(nextLesson);
                        }, 3000); // 3 second delay to read "Lesson Completed"
                    } else {
                        // End of course
                        setTimeout(() => {
                            navigate('/guard/dashboard');
                        }, 3000);
                    }
                }
            }
        }
    };

    const togglePlay = () => {
        if (!playerRef.current) return;
        if (isPlaying) {
            playerRef.current.pauseVideo();
        } else {
            playerRef.current.playVideo();
        }
    };

    const handleQuizSubmit = async (answers) => {
        try {
            const res = await api.submitLessonQuiz(lesson.id, answers, user?.$id);
            if (res.passed) {
                notification.success(res.message || 'Correct!');
                // Continue video
                setShowQuizModal(false);
                if (playerRef.current) playerRef.current.playVideo();
            } else {
                notification.error(res.message || 'Incorrect answer. Please try again.');
                // Logic: 
                // Option A: Force replay (seek back 10s)
                // Option B: Just close and let them try again later?
                // Option C: Keep modal open?
                // For now: Close and let them continue, but they failed.
                setShowQuizModal(false);
                if (playerRef.current) playerRef.current.playVideo();
            }
        } catch (error) {
            console.error(error);
            notification.error('Failed to submit quiz.');
        }
    };

    const toggleFullscreen = () => {
        const elem = document.querySelector('.lesson-video-wrapper');
        if (!elem) return;
        if (!document.fullscreenElement) {
            elem.requestFullscreen().catch(err => console.log(err));
        } else {
            document.exitFullscreen();
        }
    };

    // Navigation
    const handleNextLesson = () => {
        // Logic to find next lesson not strictly needed if we just redirect to dashboard on finish
        // but nice to have.
    };

    const generateSlug = (title) => {
        return title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    };

    const handleSidebarClick = (l) => {
        const lSlug = l.slug || generateSlug(l.title);

        if (user?.role === 'admin' || courseSlug) {
            // Ensure course slug is available
            const cSlug = course.slug || generateSlug(course.title);
            navigate(`/courses/${cSlug}/${lSlug}`);
        } else {
            navigate(`/guard/dashboard/${lSlug}`);
        }
    };

    if (loading) {
        return (
            <div className="lesson-loading-container">
                <div className="loading-container">
                    <div className="loading-spinner-large"></div>
                    <img src="/SPADE Academy Logo.jpeg" alt="Spade" className="loading-logo" />
                </div>
                <p>Loading lesson...</p>
            </div>
        );
    }

    if (!lesson) return <div className="p-8 text-center">Lesson not found</div>;

    const opts = {
        height: '100%',
        width: '100%',
        playerVars: {
            autoplay: 0,
            controls: 0,          // Hides controls
            disablekb: 1,         // Disables keyboard shortcuts
            fs: 0,                // Disable fullscreen
            modestbranding: 1,    // Minimal YouTube branding
            rel: 0,               // No related videos from other channels
            iv_load_policy: 3,    // Disable annotations
            playsinline: 1,
            showinfo: 0           // Deprecated but still helps
        }
    };

    return (
        <div className={`lesson-player-page ${theaterMode ? 'theater-mode' : ''}`}>
            {/* Header */}
            {/* refined scrollbar styles */}
            <style>
                {`
                    ::-webkit-scrollbar {
                        width: 6px;
                    }
                    ::-webkit-scrollbar-track {
                        background: transparent; 
                    }
                    ::-webkit-scrollbar-thumb {
                        background: #cbd5e1; 
                        border-radius: 3px;
                    }
                    ::-webkit-scrollbar-thumb:hover {
                        background: #94a3b8; 
                    }
                `}
            </style>

            <div className="lesson-content" style={{
                display: 'flex',
                flexDirection: theaterMode ? 'column' : 'row',
                width: '100%',
                minHeight: '100vh',
                alignItems: theaterMode ? 'center' : 'flex-start'
            }}>

                {/* 1. Main Content (Left) - Video & Info */}
                <div className="lesson-main" style={{
                    flex: theaterMode ? 'none' : 1,
                    width: theaterMode ? '85%' : 'auto',
                    display: 'flex',
                    flexDirection: 'column'
                }}>

                    {/* Video Section */}
                    {/* Added sticky top to video so it stays visible while scrolling info? Optional, but user just said sidebar sticky. */}
                    {/* Let's keep video natural flow for now as they asked for sidebar sticky. */}
                    {/* Video Section */}
                    {/* Added sticky top to video so it stays visible while scrolling info? Optional, but user just said sidebar sticky. */}
                    {/* Let's keep video natural flow for now as they asked for sidebar sticky. */}
                    <div className="lesson-video-section" style={{
                        width: '100%',
                        background: 'black',
                        aspectRatio: '16/9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        position: 'relative' // Ensure relative for overlay
                    }}>
                        {/* Custom Overlay to capture clicks and "disable" YouTube controls */}
                        {/* Masking Overlay for Ended State (Hides Suggestions) */}
                        {videoUrl ? (
                            <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                                <YouTube
                                    videoId={videoUrl}
                                    opts={{ ...opts, width: '100%', height: '100%' }}
                                    onReady={handlePlayerReady}
                                    onStateChange={handlePlayerStateChange}
                                    className="youtube-player"
                                    style={{ width: '100%', height: '100%' }}
                                />
                                <div className="youtube-mask" style={{ position: 'absolute', inset: 0, zIndex: 10, pointerEvents: 'none' }}></div>

                                {/* Professional Custom Interface */}

                                {/* 1. Interaction Shield (Blocks YouTube Hovers, Handles Click-to-Play) */}
                                <div
                                    className="interaction-shield"
                                    onClick={togglePlay}
                                    style={{
                                        position: 'absolute', inset: 0, zIndex: 20,
                                        cursor: 'pointer'
                                    }}
                                >
                                    {/* Custom Center Play Button when paused */}
                                    {!isPlaying && (
                                        <div style={{
                                            position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                                            width: '80px', height: '80px', background: 'rgba(0,0,0,0.6)',
                                            borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.3)', border: '2px solid rgba(255,255,255,0.2)'
                                        }}>
                                            <Play size={40} fill="white" color="white" style={{ marginLeft: '5px' }} />
                                        </div>
                                    )}
                                </div>

                                {/* 2. Professional Branding Overlays */}
                                {/* Top Header (Gradient + Title) */}
                                <div style={{
                                    position: 'absolute', top: 0, left: 0, width: '100%',
                                    padding: '24px 32px',
                                    background: 'linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, transparent 100%)',
                                    zIndex: 25, pointerEvents: 'none',
                                    display: 'flex', flexDirection: 'column'
                                }}>
                                    <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '4px' }}>
                                        {course?.title || 'Course Module'}
                                    </span>
                                    <h3 style={{ color: 'white', margin: 0, fontSize: '1.25rem', fontWeight: 700, textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>
                                        {lesson?.title}
                                    </h3>
                                </div>

                                {/* Bottom Right Watermark */}
                                <div style={{
                                    position: 'absolute', bottom: '24px', right: '32px',
                                    zIndex: 25, pointerEvents: 'none', opacity: 0.9,
                                    display: 'flex', alignItems: 'center', gap: '8px'
                                }}>
                                    <span style={{ color: 'white', fontWeight: 900, fontSize: '1.4rem', letterSpacing: '2px', textShadow: '0 2px 6px black', fontFamily: 'Inter, sans-serif' }}>SPADE</span>
                                </div>


                                {/* Video Ended Overlay - Hides Suggestions */}
                                {isVideoEnded && (
                                    <div style={{
                                        position: 'absolute', inset: 0, zIndex: 50,
                                        background: 'black', color: 'white',
                                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'
                                    }}>
                                        <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Lesson Completed</h2>
                                        <CheckCircle size={48} color="#10b981" style={{ marginBottom: '1rem' }} />
                                        <p style={{ color: '#cbd5e1' }}>Loading next lesson...</p>
                                    </div>
                                )}

                            </div>
                        ) : (
                            <div className="video-wrapper" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', color: 'black' }}>
                                <p style={{ marginBottom: '1rem', fontSize: '1.2rem' }}>Video Unavailable</p>
                                <p style={{ fontSize: '0.9rem', color: '#94a3b8' }}>This video cannot be played.</p>
                            </div>
                        )}
                    </div>

                    {/* Info Section (Below Video) */}
                    <div className="lesson-info-section" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
                        <div className="lesson-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                            <div style={{ flex: 1 }}>
                                <h1 style={{ fontSize: '1.5rem', fontWeight: 'bold', color: '#1e293b', marginBottom: '0.5rem', lineHeight: '1.4' }}>{lesson.title}</h1>
                            </div>

                            <button className="mode-btn" onClick={() => setTheaterMode(!theaterMode)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                                    padding: '0.6rem 1rem', background: 'white', border: '1px solid #e2e8f0',
                                    borderRadius: '8px', cursor: 'pointer', fontWeight: '500', color: '#475569',
                                    whiteSpace: 'nowrap'
                                }}>
                                {theaterMode ? <Layout size={18} /> : <Maximize size={18} />}
                                {theaterMode ? 'Default Mode' : 'Theater Mode'}
                            </button>
                        </div>

                        <div className="lesson-description-box" style={{ background: '#f8fafc', padding: '1.5rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                            <h4 style={{ fontSize: '0.85rem', fontWeight: '600', color: '#64748b', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Description</h4>
                            <p style={{ fontSize: '1rem', color: '#334155', lineHeight: '1.7' }}>
                                {lesson.description || "No description available."}
                            </p>
                        </div>
                    </div>
                </div>

                {/* 2. Right Sidebar - Course Content (Moved to Right) */}
                <div className={`lesson-sidebar ${!sidebarOpen ? 'closed' : ''}`} style={{
                    width: theaterMode ? '85%' : '25%',
                    minWidth: '320px',
                    borderLeft: theaterMode ? 'none' : '1px solid #e2e8f0',
                    borderTop: theaterMode ? '1px solid #e2e8f0' : 'none',
                    background: 'white',
                    display: 'flex',
                    flexDirection: 'column',
                    overflowX: 'hidden',
                    position: theaterMode ? 'static' : 'sticky',
                    top: 0,
                    height: theaterMode ? 'auto' : '100vh',
                    overflowY: theaterMode ? 'visible' : 'auto'
                }}>
                    <div className="sidebar-header" style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 10, background: 'white' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <button
                                onClick={handleBack}
                                style={{
                                    background: 'none', border: 'none', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', color: '#64748b'
                                }}
                                title="Back to Course"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 'bold' }}>Course Content</h3>
                        </div>
                        <span className="lesson-count" style={{ background: '#f1f5f9', padding: '0.25rem 0.75rem', borderRadius: '20px', fontSize: '0.8rem', color: '#64748b', fontWeight: '600' }}>
                            {course?.modules ? course.modules.reduce((acc, m) => acc + m.lessons.length, 0) : 0} lessons
                        </span>
                    </div>
                    <div className="lesson-list" style={{ overflowY: 'auto', flex: 1 }}>
                        {course?.modules && (() => {
                            // Filter to show ONLY the current module for Guards
                            // Use robust ID comparison (l.id against lesson.id OR lesson.$id)
                            const currentLessonId = lesson.id || lesson.$id;
                            const activeModule = course.modules.find(m =>
                                m.lessons && m.lessons.some(l => (l.id === currentLessonId || l.$id === currentLessonId))
                            );

                            // If found, and user is NOT admin (Guards should only see active module), restrict list.
                            // Admins should see all modules for navigation.
                            const shouldIsolate = user?.role !== 'admin';
                            const displayedModules = (shouldIsolate && activeModule) ? [activeModule] : course.modules;

                            let isPreviousModuleCompleted = true; // First module is always unlocked

                            return displayedModules.map((module, mIdx) => {
                                // Original index logic might be weird if we filter, but user wants isolation.
                                // Lets verify if we should keep original number or just show title.
                                // We'll keep original mIdx logic if we mapping from full list? 
                                // No, mIdx comes from map. So if we filter, it becomes 0.
                                // Maybe we should just hide the number "2" if it's Module B?
                                // For now, simple map.

                                // Check if current module is completed
                                const mLessons = module.lessons || [];
                                const completedCount = mLessons.filter(l => userProgress.has(String(l.id || l.$id))).length;
                                const isCurrentModuleCompleted = mLessons.length > 0 && completedCount === mLessons.length;

                                // Locked logic is moot if others are hidden, but good to keep for safety
                                const isLocked = false; // Always unlocked if it's the active one (by definition)

                                return (
                                    <div key={module.id} className={`module-section ${isLocked ? 'locked' : ''}`} style={{ opacity: isLocked ? 0.6 : 1, pointerEvents: isLocked ? 'none' : 'auto' }}>
                                        <div style={{ padding: '1rem 1.5rem', background: '#f8fafc', fontWeight: '600', fontSize: '0.9rem', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <div>
                                                {/* <span className="module-number" style={{ marginRight: '0.5rem', color: '#64748b' }}>{mIdx + 1}</span> */}
                                                {/* Removing number to avoid confusion if it resets to 1 */}
                                                {module.title}
                                            </div>
                                            {isLocked && <Lock size={14} color="#94a3b8" />}
                                        </div>
                                        {!isLocked && (
                                            <div className="module-lessons">
                                                {(() => {
                                                    let isPreviousLessonCompleted = true; // First lesson is unlocked by default (if module is unlocked)

                                                    return module.lessons.map((l, lIdx) => {
                                                        const currentLessonId = lesson.id || lesson.$id;
                                                        const isActive = (l.id || l.$id) === currentLessonId;
                                                        const isCompleted = userProgress.has(String(l.id || l.$id));

                                                        // Lock Logic: Locked if previous not finished AND user is not admin
                                                        const isLessonLocked = !isPreviousLessonCompleted && user?.role !== 'admin';

                                                        // Update for next iteration
                                                        isPreviousLessonCompleted = isCompleted;

                                                        const durationSec = l.duration || l.durationMinutes || 0;
                                                        const durationStr = durationSec > 0
                                                            ? `${Math.floor(durationSec / 60)}m ${durationSec % 60}s`
                                                            : '0m';

                                                        return (
                                                            <div
                                                                key={l.id}
                                                                className={`lesson-list-item ${isActive ? 'active' : ''}`}
                                                                onClick={() => !isLessonLocked && handleSidebarClick(l)}
                                                                style={{
                                                                    padding: '0.75rem 1.5rem',
                                                                    borderBottom: '1px solid #f1f5f9',
                                                                    cursor: isLessonLocked ? 'not-allowed' : 'pointer',
                                                                    background: isActive ? '#fffbeb' : 'transparent', // Amber-50
                                                                    borderLeft: isActive ? '4px solid #d97706' : '4px solid transparent', // Amber-600
                                                                    transition: 'all 0.2s ease',
                                                                    opacity: isLessonLocked ? 0.5 : 1,
                                                                    pointerEvents: isLessonLocked ? 'none' : 'auto'
                                                                }}
                                                            >
                                                                <div className="lesson-list-content" style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                                                                    <div className="lesson-list-icon" style={{ marginTop: '0.15rem' }}>
                                                                        {isActive ? (
                                                                            <div style={{
                                                                                width: '24px', height: '24px', borderRadius: '50%',
                                                                                background: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                                                boxShadow: '0 2px 4px rgba(217, 119, 6, 0.2)'
                                                                            }}>
                                                                                <Play size={10} fill="white" color="white" style={{ marginLeft: '1px' }} />
                                                                            </div>
                                                                        ) : isLessonLocked ? (
                                                                            <Lock size={16} color="#94a3b8" />
                                                                        ) : isCompleted ? (
                                                                            <CheckCircle size={20} color="white" fill="#10b981" />
                                                                        ) : (
                                                                            <div className="status-dot" style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#cbd5e1', margin: '6px' }} />
                                                                        )}
                                                                    </div>
                                                                    <div className="lesson-list-info" style={{ flex: 1, minWidth: 0 }}>
                                                                        <span className="lesson-list-title" style={{
                                                                            display: 'block',
                                                                            fontSize: '0.95rem',
                                                                            color: isActive ? '#b45309' : isCompleted ? '#10b981' : '#475569',
                                                                            fontWeight: isActive ? '700' : isCompleted ? '500' : '400',
                                                                            lineHeight: '1.4',
                                                                            whiteSpace: 'normal',
                                                                            wordBreak: 'break-word',
                                                                            overflowWrap: 'anywhere'
                                                                        }}>
                                                                            {l.title}
                                                                        </span>
                                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                                                                            {isCompleted && !isActive && (
                                                                                <span style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 'bold', letterSpacing: '0.05em' }}>
                                                                                    WATCHED
                                                                                </span>
                                                                            )}
                                                                            {isActive && (
                                                                                <span style={{
                                                                                    fontSize: '0.7rem',
                                                                                    fontWeight: '700',
                                                                                    color: '#d97706',
                                                                                    textTransform: 'uppercase',
                                                                                    letterSpacing: '0.05em'
                                                                                }}>
                                                                                    Now Playing
                                                                                </span>
                                                                            )}
                                                                            <span className="lesson-list-duration" style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                                                                                {durationStr}
                                                                            </span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        );
                                                    });
                                                })()}
                                            </div>
                                        )}
                                    </div>
                                );
                            });
                        })()}
                    </div>
                </div>
            </div>

            <QuizModal
                isOpen={showQuizModal}
                quizzes={currentQuizGroup}
                onSubmit={handleQuizSubmit}
            />
        </div>
    );
};

export default LessonPlayerPage;
