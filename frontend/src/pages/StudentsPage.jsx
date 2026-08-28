import React, { useState, useEffect } from 'react';
import { Search, Filter, Plus } from 'lucide-react';
import { StudentTable } from '../components/Students/StudentTable';
import { Modal } from '../components/Common/Modal';
import { AddStudentForm } from '../components/Students/AddStudentForm';
import { EditStudentForm } from '../components/Students/EditStudentForm';
import { DeleteConfirmModal } from '../components/Students/DeleteConfirmModal';
import { useNotification } from '../context/NotificationContext';
import api from '../services/api';
import '../styles/students.css';

export const StudentsPage = () => {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const notification = useNotification();

  // Fetch students on page load
  useEffect(() => {
    fetchStudents();
  }, []);

  const fetchStudents = async () => {
    try {
      const response = await api.getUsers({ role: 'guard' });
      setStudents(response || []);
    } catch (error) {
      console.error('Failed to fetch students:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddStudent = async (data) => {
    try {
      await api.createUser(data);
      fetchStudents();
      setIsAddModalOpen(false);
    } catch (error) {
      console.error('Failed to add student:', error);
      notification.error('Failed to add student: ' + error.message);
    }
  };

  const handleEditStudent = async (data) => {
    try {
      await api.updateUser(selectedStudent.id, data);
      fetchStudents();
      setIsEditModalOpen(false);
      setSelectedStudent(null);
    } catch (error) {
      console.error('Failed to update student:', error);
      notification.error('Failed to update student: ' + error.message);
    }
  };

  const handleDeleteStudent = async () => {
    try {
      await api.deleteUser(selectedStudent.id);
      fetchStudents();
      setIsDeleteModalOpen(false);
      setSelectedStudent(null);
    } catch (error) {
      console.error('Failed to delete student:', error);
      notification.error('Failed to delete student: ' + error.message);
    }
  };

  const openEditModal = (student) => {
    setSelectedStudent(student);
    setIsEditModalOpen(true);
  };

  const openDeleteModal = (student) => {
    setSelectedStudent(student);
    setIsDeleteModalOpen(true);
  };

  if (loading) return <div className="loading">Loading guards...</div>;

  return (
    <div className="students-page">
      <div className="students-header">
        <div className="students-intro">
          <h1>Guards</h1>
          <p>Manage your security guard trainees.</p>
        </div>
        <button className="btn-add" onClick={() => setIsAddModalOpen(true)}>
          <Plus size={18} />
          Add Guard
        </button>
      </div>

      <div className="students-toolbar">
        <div className="student-search">
          <Search className="search-icon" />
          <input type="text" placeholder="Search guards..." />
        </div>
        <button className="btn-filter">
          <Filter size={18} />
        </button>
      </div>

      <StudentTable
        students={students}
        onEdit={openEditModal}
        onDelete={openDeleteModal}
      />

      {/* Add Student Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Register New Guard"
      >
        <AddStudentForm
          onSubmit={handleAddStudent}
          onCancel={() => setIsAddModalOpen(false)}
        />
      </Modal>

      {/* Edit Student Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => { setIsEditModalOpen(false); setSelectedStudent(null); }}
        title="Edit Guard"
      >
        <EditStudentForm
          student={selectedStudent}
          onSubmit={handleEditStudent}
          onCancel={() => { setIsEditModalOpen(false); setSelectedStudent(null); }}
        />
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => { setIsDeleteModalOpen(false); setSelectedStudent(null); }}
        title=""
      >
        <DeleteConfirmModal
          student={selectedStudent}
          onConfirm={handleDeleteStudent}
          onCancel={() => { setIsDeleteModalOpen(false); setSelectedStudent(null); }}
        />
      </Modal>
    </div>
  );
};
