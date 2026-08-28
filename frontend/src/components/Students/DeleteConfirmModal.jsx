import React from 'react';
import { AlertTriangle } from 'lucide-react';
import './DeleteConfirmModal.css';

export const DeleteConfirmModal = ({ student, onConfirm, onCancel }) => {
    return (
        <div className="delete-confirm-content">
            <div className="delete-icon">
                <AlertTriangle size={48} />
            </div>
            <h3>Delete Student</h3>
            <p>Are you sure you want to delete <strong>{student?.name || student?.email}</strong>?</p>
            <p className="warning-text">This action cannot be undone.</p>

            <div className="delete-actions">
                <button className="btn-cancel" onClick={onCancel}>
                    Cancel
                </button>
                <button className="btn-delete" onClick={onConfirm}>
                    Delete
                </button>
            </div>
        </div>
    );
};
