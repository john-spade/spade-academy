import React, { useState, useEffect } from 'react';
import './EditStudentForm.css';

export const EditStudentForm = ({ student, onSubmit, onCancel }) => {
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        password: '',
        role: 'user'
    });

    useEffect(() => {
        if (student) {
            setFormData({
                name: student.name || '',
                email: student.email || '',
                password: '', // Don't pre-fill password for security
                role: student.role || 'user'
            });
        }
    }, [student]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        // Only include password if it was changed
        const submitData = { ...formData };
        if (!submitData.password) {
            delete submitData.password;
        }
        onSubmit(submitData);
    };

    return (
        <form onSubmit={handleSubmit} className="edit-student-form">
            <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                    type="text"
                    name="name"
                    className="form-input"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    placeholder="e.g. John Doe"
                />
            </div>

            <div className="form-group">
                <label className="form-label">Email Address</label>
                <input
                    type="email"
                    name="email"
                    className="form-input"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    placeholder="e.g. john@example.com"
                />
            </div>

            <div className="form-group">
                <label className="form-label">Password</label>
                <input
                    type="password"
                    name="password"
                    className="form-input"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Leave blank to keep current password"
                    autoComplete="new-password"
                />
                <span className="form-hint">Leave blank to keep current password</span>
            </div>

            <div className="form-group">
                <label className="form-label">Role</label>
                <select
                    name="role"
                    className="form-input"
                    value={formData.role}
                    onChange={handleChange}
                >
                    <option value="user">Student</option>
                    <option value="admin">Admin</option>
                </select>
            </div>

            <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={onCancel}>
                    Cancel
                </button>
                <button type="submit" className="btn-submit">
                    Save Changes
                </button>
            </div>
        </form>
    );
};
