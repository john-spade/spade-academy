import React, { useEffect, useState, useCallback } from 'react';
import { FileText, Upload, History, CheckCircle2, AlertTriangle } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/corporate.css';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

/**
 * Publishing and versioning the employer's written plan.
 *
 * Publishing never overwrites: each save creates a new immutable version, so an
 * auditor can be shown exactly which text an employee signed off on and when.
 */
export function EmployerPlanPage() {
    const { canManageWorkforce } = useAuth();
    const { notify } = useNotification();

    const [documents, setDocuments] = useState(null);
    const [report, setReport] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);

    const [form, setForm] = useState({ title: 'Workplace Violence Prevention Plan', versionLabel: '', contentText: '' });
    const [file, setFile] = useState(null);

    const load = useCallback(async () => {
        try {
            const [docs, ackReport] = await Promise.all([
                api.planDocuments(),
                api.acknowledgementReport().catch(() => null),
            ]);
            setDocuments(docs.documents);
            setReport(ackReport);
        } catch (err) {
            setError(errorMessage(err, 'We could not load your plan documents.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const handlePublish = async (event) => {
        event.preventDefault();
        if (!file && !form.contentText.trim()) {
            notify({ type: 'error', message: 'Attach a plan file or paste the plan text.' });
            return;
        }

        setBusy(true);
        try {
            let uploaded = null;
            if (file) uploaded = await api.upload(file, 'plan');

            const existing = documents?.[0];
            const result = await api.publishPlanVersion({
                documentId: existing?.id,
                title: form.title,
                versionLabel: form.versionLabel || undefined,
                contentText: form.contentText.trim() || undefined,
                fileUrl: uploaded?.url,
                fileName: uploaded?.fileName,
                fileSize: uploaded?.size,
            });

            notify({ type: 'success', message: result.message });
            setForm({ ...form, versionLabel: '', contentText: '' });
            setFile(null);
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'The plan could not be published.') });
        } finally {
            setBusy(false);
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!documents) return <LoadingScreen message="Loading your written plan…" />;

    const current = documents[0];

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Compliance documents</p>
                    <h1>Workplace Violence Prevention Plan</h1>
                    <p className="sub">
                        SB 553 training is only valid once employees have been trained on your own written plan.
                    </p>
                </div>
            </header>

            {!current?.currentVersionId && (
                <div className="callout callout-action">
                    <FileText size={20} aria-hidden="true" />
                    <div>
                        <strong>No plan published yet</strong>
                        <p>Your employees cannot complete their training until you publish your written plan here.</p>
                    </div>
                </div>
            )}

            {report?.document && (
                <section className="panel">
                    <div className="panel-head">
                        <h2>Sign-off status</h2>
                        <span className="muted">
                            {report.signedCount} of {report.members.length} signed · {report.outstandingCount} outstanding
                        </span>
                    </div>
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Employee</th>
                                    <th scope="col">Job title</th>
                                    <th scope="col">Signed off</th>
                                    <th scope="col">Time spent</th>
                                </tr>
                            </thead>
                            <tbody>
                                {report.members.map((member) => (
                                    <tr key={member.userId}>
                                        <th scope="row">{member.fullName}</th>
                                        <td>{member.jobTitle || '—'}</td>
                                        <td>
                                            {member.acknowledgedAt
                                                ? <span className="pill pill-good"><CheckCircle2 size={12} aria-hidden="true" /> {formatDate(member.acknowledgedAt)}</span>
                                                : <span className="pill pill-warn">Outstanding</span>}
                                        </td>
                                        <td>{member.secondsOnDocument ? `${member.secondsOnDocument}s` : '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {canManageWorkforce && (
                <form className="panel form-panel" onSubmit={handlePublish}>
                    <h2><Upload size={18} aria-hidden="true" /> Publish a new version</h2>
                    <p className="form-copy">
                        Publishing creates a new version. Previous versions are kept exactly as they were, so you can
                        always show what an employee reviewed on a given date. Everyone will be asked to sign off again.
                    </p>

                    <label htmlFor="plan-title">Document title</label>
                    <input id="plan-title" value={form.title} required
                        onChange={(e) => setForm({ ...form, title: e.target.value })} />

                    <label htmlFor="plan-version">Version label <span className="field-hint">optional — defaults to the next number</span></label>
                    <input id="plan-version" value={form.versionLabel} placeholder="e.g. 2026 revision"
                        onChange={(e) => setForm({ ...form, versionLabel: e.target.value })} />

                    <label htmlFor="plan-file">Plan file <span className="field-hint">PDF or Word, up to 25 MB</span></label>
                    <input id="plan-file" type="file" accept=".pdf,.doc,.docx"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)} />

                    <label htmlFor="plan-text">Or paste the plan text <span className="field-hint">read in the browser — better on phones</span></label>
                    <textarea id="plan-text" rows={10} value={form.contentText}
                        onChange={(e) => setForm({ ...form, contentText: e.target.value })}
                        placeholder="Paste your plan here. Employees will scroll through it and sign off." />

                    <button type="submit" className="button" disabled={busy}>
                        {busy ? 'Publishing…' : 'Publish this version'}
                    </button>
                </form>
            )}

            {current?.versions?.length > 0 && (
                <section className="panel">
                    <div className="panel-head"><h2><History size={18} aria-hidden="true" /> Version history</h2></div>
                    <div className="scroller">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">Version</th>
                                    <th scope="col">Published</th>
                                    <th scope="col">By</th>
                                    <th scope="col">Retained until</th>
                                    <th scope="col">File</th>
                                </tr>
                            </thead>
                            <tbody>
                                {current.versions.map((version) => (
                                    <tr key={version.id}>
                                        <th scope="row">
                                            {version.versionLabel}
                                            {version.id === current.currentVersionId && <span className="pill pill-good">Current</span>}
                                        </th>
                                        <td>{formatDate(version.createdAt)}</td>
                                        <td>{version.uploadedBy || '—'}</td>
                                        <td>{formatDate(version.retainUntil)}</td>
                                        <td>
                                            {version.fileUrl
                                                ? <a href={version.fileUrl} target="_blank" rel="noopener noreferrer">{version.fileName || 'Open'}</a>
                                                : 'Text'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </div>
    );
}

export default EmployerPlanPage;
