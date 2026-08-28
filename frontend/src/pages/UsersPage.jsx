import React, { useState, useEffect } from 'react';
import { Search, Plus, UserPlus, Trash2, Edit2, Shield, User } from 'lucide-react';
import { Modal } from '../components/Common/Modal';
import { useNotification } from '../context/NotificationContext';
import api from '../services/api';
import '../styles/users.css';

export const UsersPage = () => {
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const notification = useNotification();
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        password: '',
        role: 'admin'
    });

    useEffect(() => {
        fetchUsers();
    }, []);

    const fetchUsers = async () => {
        try {
            const response = await api.getUsers({ role: 'admin' });
            setUsers(response || []);
        } catch (error) {
            console.error('Failed to fetch admins:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const dataToSubmit = { ...formData, role: 'admin' };
            if (editingUser) {
                await api.updateUser(editingUser.id, dataToSubmit);
            } else {
                await api.createUser(dataToSubmit);
            }
            fetchUsers();
            handleCloseModal();
        } catch (error) {
            console.error('Failed to save admin:', error);
            notification.error('Failed to save admin: ' + error.message);
        }
    };

    const handleEdit = (user) => {
        setEditingUser(user);
        setFormData({
            name: user.name || '',
            email: user.email || '',
            password: '',
            role: 'admin'
        });
        setIsModalOpen(true);
    };

    const handleDelete = async (userId) => {
        if (window.confirm('Are you sure you want to delete this admin?')) {
            try {
                await api.deleteUser(userId);
                fetchUsers();
            } catch (error) {
                console.error('Failed to delete admin:', error);
                notification.error('Failed to delete admin: ' + error.message);
            }
        }
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setEditingUser(null);
        setFormData({ name: '', email: '', password: '', role: 'admin' });
    };

    const filteredUsers = users.filter(user =>
        user.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    if (loading) return <div className="loading">Loading admins...</div>;

    return (
        <div className="users-page">
            <div className="users-header">
                <div className="users-intro">
                    <h1>Admin Management</h1>
                    <p>Add and manage administrators for the platform</p>
                </div>
                <button className="btn-add" onClick={() => setIsModalOpen(true)}>
                    <UserPlus size={18} />
                    Add Admin
                </button>
            </div>

            <div className="users-toolbar">
                <div className="user-search">
                    <Search className="search-icon" />
                    <input
                        type="text"
                        placeholder="Search admins..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="user-count">
                    {filteredUsers.length} admin{filteredUsers.length !== 1 ? 's' : ''}
                </div>
            </div>

            {filteredUsers.length === 0 ? (
                <div className="empty-state">
                    <User size={48} />
                    <h3>No admins found</h3>
                    <p>Add your first admin to get started.</p>
                    <button className="btn-add" onClick={() => setIsModalOpen(true)}>
                        <UserPlus size={18} />
                        Add Admin
                    </button>
                </div>
            ) : (
                <div className="users-table-container">
                    <table className="users-table">
                        <thead>
                            <tr>
                                <th>ID</th>
                                <th>Name</th>
                                <th>Email</th>
                                <th>Role</th>
                                <th>Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredUsers.map(user => (
                                <tr key={user.id}>
                                    <td className="user-id">{user.id}</td>
                                    <td className="user-name">
                                        <div className="user-avatar">
                                            {user.name?.charAt(0)?.toUpperCase() || 'A'}
                                        </div>
                                        {user.name || 'Unnamed'}
                                    </td>
                                    <td className="user-email">{user.email}</td>
                                    <td>
                                        <span className={`role-badge ${user.role}`}>
                                            <Shield size={12} />
                                            Admin
                                        </span>
                                    </td>
                                    <td className="user-date">
                                        {user.created_at ? new Date(user.created_at).toLocaleDateString() : '-'}
                                    </td>
                                    <td className="user-actions">
                                        <button
                                            className="btn-icon edit"
                                            onClick={() => handleEdit(user)}
                                            title="Edit admin"
                                            style={{ fontSize: '12px', fontWeight: 'bold' }}
                                        >
                                            ✏️
                                        </button>
                                        <button
                                            className="btn-icon delete"
                                            onClick={() => handleDelete(user.id)}
                                            title="Delete admin"
                                            style={{ fontSize: '12px', fontWeight: 'bold' }}
                                        >
                                            🗑️
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Add/Edit Admin Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={handleCloseModal}
                title={editingUser ? 'Edit Admin' : 'Add New Admin'}
            >
                <form onSubmit={handleSubmit} className="user-form">
                    <div className="form-group">
                        <label>Full Name</label>
                        <input
                            type="text"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Enter full name"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>Email Address</label>
                        <input
                            type="email"
                            value={formData.email}
                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                            placeholder="Enter email address"
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label>{editingUser ? 'New Password (leave blank to keep current)' : 'Password'}</label>
                        <input
                            type="password"
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            placeholder={editingUser ? 'Leave blank to keep current password' : 'Enter password'}
                            required={!editingUser}
                        />
                    </div>
                    {/* Role is hidden and defaults to admin */}
                    <div className="form-actions">
                        <button type="button" className="btn-cancel" onClick={handleCloseModal}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-submit">
                            {editingUser ? 'Update Admin' : 'Create Admin'}
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
};
