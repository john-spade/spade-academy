import React, { useState } from 'react';

export const CreateCourseForm = ({ onSubmit, onCancel }) => {
    const [formData, setFormData] = useState({
        title: '',
        author: '',
        price: '',
        description: ''
    });

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        console.log('Course Submitted:', formData);
        onSubmit(formData);
    };

    return (
        <form onSubmit={handleSubmit}>
            <div className="form-group">
                <label className="form-label">Course Title</label>
                <input
                    type="text"
                    name="title"
                    className="form-input"
                    value={formData.title}
                    onChange={handleChange}
                    required
                    placeholder="e.g. Advanced React Patterns"
                />
            </div>

            <div className="form-group">
                <label className="form-label">Instructor Name</label>
                <input
                    type="text"
                    name="author"
                    className="form-input"
                    value={formData.author}
                    onChange={handleChange}
                    required
                    placeholder="e.g. Sarah Drasner"
                />
            </div>

            <div className="form-group">
                <label className="form-label">Price ($)</label>
                <input
                    type="number"
                    name="price"
                    className="form-input"
                    value={formData.price}
                    onChange={handleChange}
                    required
                    placeholder="e.g. 49.99"
                />
            </div>

            <div className="form-group">
                <label className="form-label">Description</label>
                <textarea
                    name="description"
                    className="form-textarea"
                    value={formData.description}
                    onChange={handleChange}
                    required
                    placeholder="Enter course description..."
                />
            </div>

            <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={onCancel}>
                    Cancel
                </button>
                <button type="submit" className="btn-submit">
                    Create Course
                </button>
            </div>
        </form>
    );
};
