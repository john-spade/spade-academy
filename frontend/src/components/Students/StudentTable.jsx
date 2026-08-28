import React, { useState, useEffect, useRef } from 'react';
import { MoreHorizontal, Eye, Edit2, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

// Helper to get initials from name
const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
};

// Helper to format date
const formatDate = (dateString) => {
    if (!dateString) return '-';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

// Action Dropdown Component
const ActionDropdown = ({ student, onEdit, onDelete, onView }) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="action-dropdown" ref={dropdownRef}>
            <button
                className="action-menu-btn"
                onClick={() => setIsOpen(!isOpen)}
            >
                <MoreHorizontal size={18} />
            </button>
            {isOpen && (
                <div className="dropdown-menu">
                    <button onClick={() => { onView(student); setIsOpen(false); }}>
                        <Eye size={16} />
                        <span>View</span>
                    </button>
                    <button onClick={() => { onEdit(student); setIsOpen(false); }}>
                        <Edit2 size={16} />
                        <span>Edit</span>
                    </button>
                    <button className="danger" onClick={() => { onDelete(student); setIsOpen(false); }}>
                        <Trash2 size={16} />
                        <span>Delete</span>
                    </button>
                </div>
            )}
        </div>
    );
};

export const StudentTable = ({ students, onEdit, onDelete }) => {
    const navigate = useNavigate();

    const handleView = (student) => {
        navigate(`/students/${student.id}`);
    };

    return (
        <div className="table-container">
            <div className="table-header-section">
                <div className="table-title">
                    <h3>All Guards</h3>
                    <p className="table-description">A list of all registered security guards in training.</p>
                </div>
                <span className="badge-count">{students.length} Guards</span>
            </div>

            <table className="students-table">
                <thead>
                    <tr>
                        <th>Name</th>
                        <th>Position</th>
                        <th>Joined</th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    {students.map((student) => (
                        <tr key={student.id}>
                            <td>
                                <div className="student-cell">
                                    <div className="student-avatar">{getInitials(student.name)}</div>
                                    <div className="student-info">
                                        <span className="student-name">{student.name || 'No Name'}</span>
                                        <span className="student-email">{student.email}</span>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <span className={`role-badge ${student.role}`}>
                                    {student.role === 'admin' ? 'Admin' : 'Guard'}
                                </span>
                            </td>
                            <td>{formatDate(student.created_at)}</td>
                            <td>
                                <ActionDropdown
                                    student={student}
                                    onView={handleView}
                                    onEdit={onEdit}
                                    onDelete={onDelete}
                                />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};
