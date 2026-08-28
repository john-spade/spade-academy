import React, { useEffect, useState } from 'react';
import { Download, FileText, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/corporate.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

/**
 * The audit-ready record view.
 *
 * Shows the four data points Cal/OSHA requires — when the training happened,
 * what it covered, who delivered it and with what qualifications, and who
 * attended with their job title — and exports the same as CSV.
 */
export function EmployerRecordsPage() {
    const { notify } = useNotification();
    const [records, setRecords] = useState(null);
    const [error, setError] = useState(null);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        api.trainingRecords()
            .then((data) => { if (!cancelled) setRecords(data); })
            .catch((err) => { if (!cancelled) setError(errorMessage(err, 'We could not load your training records.')); });
        return () => { cancelled = true; };
    }, []);

    const handleExport = async () => {
        setExporting(true);
        try {
            const blob = await api.exportRecords();
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `verge-training-records-${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            notify({ type: 'success', message: 'Your audit export has been downloaded.' });
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'The export could not be produced.') });
        } finally {
            setExporting(false);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!records) return <LoadingScreen message="Loading training records…" />;

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Record vault</p>
                    <h1>Training records</h1>
                    <p className="sub">
                        {records.length} record{records.length === 1 ? '' : 's'} retained. Each one is frozen at
                        completion and is not changed by later course or plan edits.
                    </p>
                </div>
                <div className="head-actions">
                    <button type="button" className="button" onClick={handleExport} disabled={exporting || records.length === 0}>
                        <Download size={16} aria-hidden="true" /> {exporting ? 'Preparing…' : 'Export as CSV'}
                    </button>
                </div>
            </header>

            {records.length === 0 ? (
                <div className="empty-state">
                    <FileText size={28} aria-hidden="true" />
                    <p>No one has completed a course yet.</p>
                </div>
            ) : (
                <section className="panel">
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Attendee</th>
                                    <th scope="col">Job title</th>
                                    <th scope="col">Course</th>
                                    <th scope="col">Completed</th>
                                    <th scope="col">Cycle</th>
                                    <th scope="col">Expires</th>
                                    <th scope="col">Delivered by</th>
                                    <th scope="col">Plan version</th>
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((record) => {
                                    const snapshot = record.contentSnapshot ?? {};
                                    return (
                                        <tr key={record.id}>
                                            <th scope="row">{record.attendeeName}</th>
                                            <td>{record.attendeeJobTitle || '—'}</td>
                                            <td>{record.courseTitle}</td>
                                            <td>{formatDate(record.completedAt)}</td>
                                            <td>{record.cycleKey}</td>
                                            <td>{formatDate(record.expiresAt)}</td>
                                            <td>
                                                {snapshot.trainingFacilitator?.name || '—'}
                                                {snapshot.trainingFacilitator?.qualifications && (
                                                    <span className="cell-sub">{snapshot.trainingFacilitator.qualifications}</span>
                                                )}
                                            </td>
                                            <td>{snapshot.planAcknowledgement?.versionLabel || record.planVersion || '—'}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            <p className="footnote">
                Records are retained for five years. Cal/OSHA requires training records to be kept for at least
                one year and written plans for five.
            </p>
        </div>
    );
}

export default EmployerRecordsPage;
