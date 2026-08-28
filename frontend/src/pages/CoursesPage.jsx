import React, { useState, useEffect } from 'react';
import { Search, Plus, BookOpen, Clock, Users, Upload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../components/Common/Modal';
import { useNotification } from '../context/NotificationContext';
import api from '../services/api';
import '../styles/courses.css';

export const CoursesPage = () => {
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('All Courses');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [formData, setFormData] = useState({ title: '', description: '', status: 'draft', thumbnail: '' });
    const [thumbnailFile, setThumbnailFile] = useState(null);
    const [thumbnailPreview, setThumbnailPreview] = useState('');
    const [uploading, setUploading] = useState(false);
    const navigate = useNavigate();
    const notification = useNotification();

    useEffect(() => {
        fetchCourses();
    }, []);

    const fetchCourses = async () => {
        try {
            const response = await api.getCourses();
            setCourses(response || []);
        } catch (error) {
            console.error('Failed to fetch courses:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateCourse = async (e) => {
        e.preventDefault();
        setUploading(true);

        try {
            let thumbnailUrl = formData.thumbnail;

            // Upload thumbnail if file selected
            if (thumbnailFile) {
                const uploadResponse = await api.uploadImage(thumbnailFile);
                thumbnailUrl = uploadResponse.data?.url || uploadResponse.url;
            }

            await api.createCourse({ ...formData, thumbnail: thumbnailUrl });
            fetchCourses();
            setIsModalOpen(false);
            setFormData({ title: '', description: '', status: 'draft', thumbnail: '' });
            setThumbnailFile(null);
            setThumbnailPreview('');
        } catch (error) {
            console.error('Failed to create course:', error);
            notification.error('Failed to create course: ' + error.message);
        } finally {
            setUploading(false);
        }
    };

    // Generate slug helper
    const generateSlug = (title) => {
        return title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
    };

    const handleViewCourse = (course) => {
        // Use existing slug if available, otherwise generate one
        const slug = course.slug || generateSlug(course.title);
        navigate(`/courses/${slug}`);
    };

    if (loading) return <div className="loading">Loading courses...</div>;

    return (
        <div className="courses-page">
            <div className="courses-header">
                <div className="courses-intro">
                    <h1>Training Courses</h1>
                    <p>Manage your training modules and lessons.</p>
                </div>
                <button className="btn-add" onClick={() => setIsModalOpen(true)}>
                    <Plus size={18} />
                    Add Course
                </button>
            </div>

            <div className="courses-toolbar">
                <div className="course-search">
                    <Search className="search-icon" />
                    <input type="text" placeholder="Search courses..." />
                </div>

                <div className="course-filters">
                    {['All Courses', 'Published', 'Draft'].map(tab => (
                        <button
                            key={tab}
                            className={`filter-btn ${activeTab === tab ? 'active' : ''}`}
                            onClick={() => setActiveTab(tab)}
                        >
                            {tab}
                        </button>
                    ))}
                </div>
            </div>

            {courses.length === 0 ? (
                <div className="empty-state">
                    <BookOpen size={48} />
                    <h3>No courses yet</h3>
                    <p>Create your first course to get started.</p>
                    <button className="btn-add" onClick={() => setIsModalOpen(true)}>
                        <Plus size={18} />
                        Create Course
                    </button>
                </div>
            ) : (
                <div className="courses-grid">
                    {courses
                        .filter(course => {
                            if (activeTab === 'Published') return course.status === 'published';
                            if (activeTab === 'Draft') return course.status === 'draft';
                            return true;
                        })
                        .map(course => (
                            <div
                                key={course.id}
                                className="course-card"
                                onClick={() => handleViewCourse(course)}
                            >
                                <div className="course-thumbnail">
                                    {course.thumbnail ? (
                                        <img src={course.thumbnail} alt={course.title} />
                                    ) : (
                                        <div className="thumbnail-placeholder">
                                            <BookOpen size={32} />
                                        </div>
                                    )}
                                    <span className={`status-tag ${course.status}`}>
                                        {course.status}
                                    </span>
                                </div>
                                <div className="course-content">
                                    <h3>{course.title}</h3>
                                    <p>{course.description || 'No description'}</p>
                                    <div className="course-meta">
                                        <span>
                                            <BookOpen size={14} />
                                            {course.modules?.length || 0} modules
                                        </span>
                                        <span>
                                            <Clock size={14} />
                                            {course.modules?.reduce((acc, m) => acc + (m.lessons?.length || 0), 0) || 0} lessons
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ))}
                </div>
            )}

            {/* Create Course Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Create New Course"
            >
                <form onSubmit={handleCreateCourse} className="create-course-form">
                    <div className="form-group">
                        <label>Course Title</label>
                        <input
                            type="text"
                            value={formData.title}
                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                            placeholder="e.g. Security Guard Training"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Description</label>
                        <textarea
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            placeholder="What will students learn?"
                            rows={3}
                        />
                    </div>
                    <div className="form-group">
                        <label>Status</label>
                        <select
                            value={formData.status}
                            onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        >
                            <option value="draft">Draft</option>
                            <option value="published">Published</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Thumbnail</label>
                        <div className="file-upload-wrapper" style={{ border: '2px dashed #e2e8f0', borderRadius: '8px', padding: '1rem', textAlign: 'center', cursor: 'pointer' }}>
                            <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                    const file = e.target.files[0];
                                    if (file) {
                                        setThumbnailFile(file);
                                        setThumbnailPreview(URL.createObjectURL(file));
                                    }
                                }}
                                style={{ display: 'none' }}
                                id="thumbnail-upload"
                            />
                            <label htmlFor="thumbnail-upload" style={{ cursor: 'pointer', display: 'block' }}>
                                {thumbnailPreview ? (
                                    <img
                                        src={thumbnailPreview}
                                        alt="Preview"
                                        style={{ maxWidth: '100%', maxHeight: '150px', borderRadius: '8px', objectFit: 'cover' }}
                                    />
                                ) : (
                                    <div style={{ color: '#64748b' }}>
                                        <Upload size={32} style={{ marginBottom: '0.5rem' }} />
                                        <p style={{ margin: 0 }}>Click to upload thumbnail</p>
                                        <small>JPEG, PNG, GIF, WebP</small>
                                    </div>
                                )}
                            </label>
                        </div>
                    </div>
                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={() => setIsModalOpen(false)}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-submit" disabled={uploading}>
                            {uploading ? 'Uploading...' : 'Create Course'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
};
