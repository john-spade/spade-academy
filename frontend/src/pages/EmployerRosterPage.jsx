import React, { useEffect, useState, useCallback } from 'react';
import { UserPlus, Upload, RefreshCw, UserMinus, AlertTriangle, Copy } from 'lucide-react';
import api from '../services/api';
import { errorMessage } from '../lib/api-client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import { LoadingScreen } from '../components/Common/LoadingScreen';
import '../styles/corporate.css';

const ROLE_LABELS = {
    OWNER: 'Owner',
    ADMIN: 'Administrator',
    MANAGER: 'Manager',
    KNOWLEDGEABLE_CONTACT: 'Knowledgeable contact',
    LEARNER: 'Employee',
};

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

/** Shown when email is not configured: the administrator can still deliver the
 *  link by hand rather than being told "invited" when nothing was sent. */
const ManualLinks = ({ links, onDismiss }) => {
    const { notify } = useNotification();
    if (!links?.length) return null;

    return (
        <div className="callout callout-warn manual-links">
            <AlertTriangle size={20} aria-hidden="true" />
            <div>
                <strong>Email is not configured, so nothing was sent.</strong>
                <p>Send each person their own setup link. Each link works once.</p>
                <ul>
                    {links.map((item) => (
                        <li key={item.email}>
                            <span>{item.email}</span>
                            <button
                                type="button"
                                className="button ghost tiny"
                                onClick={() => {
                                    navigator.clipboard?.writeText(item.inviteUrl);
                                    notify({ type: 'success', message: `Setup link for ${item.email} copied.` });
                                }}
                            >
                                <Copy size={14} aria-hidden="true" /> Copy link
                            </button>
                        </li>
                    ))}
                </ul>
                <button type="button" className="text-link" onClick={onDismiss}>Dismiss</button>
            </div>
        </div>
    );
};

export function EmployerRosterPage() {
    const { canManageWorkforce } = useAuth();
    const { notify } = useNotification();

    const [members, setMembers] = useState(null);
    const [organization, setOrganization] = useState(null);
    const [error, setError] = useState(null);
    const [manualLinks, setManualLinks] = useState([]);
    const [busy, setBusy] = useState(false);

    const [invite, setInvite] = useState({ fullName: '', email: '', jobTitle: '', role: 'LEARNER' });
    const [rosterText, setRosterText] = useState('');
    const [showBulk, setShowBulk] = useState(false);

    const load = useCallback(async () => {
        try {
            const [roster, org] = await Promise.all([api.orgMembers(), api.myOrganization()]);
            setMembers(roster);
            setOrganization(org.organization);
        } catch (err) {
            setError(errorMessage(err, 'We could not load your roster.'));
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const handleInvite = async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
            const result = await api.inviteEmployee(invite);
            notify({ type: 'success', message: result.message });
            if (result.inviteUrl) setManualLinks((links) => [...links, { email: invite.email, inviteUrl: result.inviteUrl }]);
            setInvite({ fullName: '', email: '', jobTitle: '', role: 'LEARNER' });
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That invitation could not be created.') });
        } finally {
            setBusy(false);
        }
    };

    const handleBulk = async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
            const result = await api.uploadRoster({ roster: rosterText });
            notify({ type: 'success', message: result.message });
            if (result.undelivered?.length) setManualLinks((links) => [...links, ...result.undelivered]);
            if (result.skipped?.length) {
                console.info('Roster rows skipped:', result.skipped);
            }
            setRosterText('');
            setShowBulk(false);
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'The roster could not be uploaded.') });
        } finally {
            setBusy(false);
        }
    };

    const handleResend = async (member) => {
        try {
            const result = await api.resendInvite(member.userId);
            notify({ type: 'success', message: result.message });
            if (result.inviteUrl) setManualLinks((links) => [...links, { email: member.email, inviteUrl: result.inviteUrl }]);
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'The invitation could not be resent.') });
        }
    };

    const handleRemove = async (member) => {
        const confirmed = window.confirm(
            `Revoke ${member.fullName}'s access and free their seat?\n\nTheir training records are retained for compliance and will not be deleted.`,
        );
        if (!confirmed) return;

        try {
            const result = await api.removeMember(member.userId);
            notify({ type: 'success', message: result.message });
            await load();
        } catch (err) {
            notify({ type: 'error', message: errorMessage(err, 'That person could not be removed.') });
        }
    };

    if (error) {
        return <div className="page-state error"><AlertTriangle size={24} aria-hidden="true" /><p>{error}</p></div>;
    }
    if (!members) return <LoadingScreen message="Loading your roster…" />;

    const seatsFull = organization?.seatsPurchased > 0 && organization.seatsRemaining === 0;

    return (
        <div className="dashboard">
            <header className="dashboard-head">
                <div>
                    <p className="eyebrow">Your people</p>
                    <h1>Roster</h1>
                    <p className="sub">
                        {organization?.seatsPurchased > 0
                            ? `${organization.seatsUsed} of ${organization.seatsPurchased} seats assigned · ${organization.seatsRemaining} left`
                            : `${members.length} on the roster`}
                    </p>
                </div>
                {canManageWorkforce && (
                    <div className="head-actions">
                        <button type="button" className="button ghost" onClick={() => setShowBulk((value) => !value)}>
                            <Upload size={16} aria-hidden="true" /> {showBulk ? 'Cancel bulk add' : 'Bulk add'}
                        </button>
                    </div>
                )}
            </header>

            <ManualLinks links={manualLinks} onDismiss={() => setManualLinks([])} />

            {seatsFull && (
                <div className="callout callout-warn">
                    <AlertTriangle size={20} aria-hidden="true" />
                    <p>All your seats are assigned. Contact Verge to add more before inviting anyone else.</p>
                </div>
            )}

            {canManageWorkforce && showBulk && (
                <form className="panel form-panel" onSubmit={handleBulk}>
                    <h2>Add several people at once</h2>
                    <p className="form-copy">
                        One person per line: <code>Full name, email, job title, role</code>. Role is optional and
                        defaults to Employee. Each person receives their own single-use setup link.
                    </p>
                    <label htmlFor="roster-text">Roster</label>
                    <textarea
                        id="roster-text"
                        rows={8}
                        value={rosterText}
                        onChange={(event) => setRosterText(event.target.value)}
                        placeholder={'Dana Ruiz, dana@example.com, Warehouse Associate\nMarcus Bell, marcus@example.com, Retail Supervisor, MANAGER'}
                        required
                    />
                    <button type="submit" className="button" disabled={busy}>
                        {busy ? 'Adding…' : 'Add these people'}
                    </button>
                </form>
            )}

            {canManageWorkforce && !showBulk && (
                <form className="panel form-panel inline-form" onSubmit={handleInvite}>
                    <h2><UserPlus size={18} aria-hidden="true" /> Invite one person</h2>
                    <div className="field-row">
                        <div>
                            <label htmlFor="invite-name">Full name</label>
                            <input id="invite-name" value={invite.fullName} required
                                onChange={(e) => setInvite({ ...invite, fullName: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="invite-email">Work email</label>
                            <input id="invite-email" type="email" value={invite.email} required
                                onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="invite-title">Job title</label>
                            <input id="invite-title" value={invite.jobTitle}
                                onChange={(e) => setInvite({ ...invite, jobTitle: e.target.value })} />
                        </div>
                        <div>
                            <label htmlFor="invite-role">Role</label>
                            <select id="invite-role" value={invite.role}
                                onChange={(e) => setInvite({ ...invite, role: e.target.value })}>
                                <option value="LEARNER">Employee</option>
                                <option value="MANAGER">Manager</option>
                                <option value="ADMIN">Administrator</option>
                                <option value="KNOWLEDGEABLE_CONTACT">Knowledgeable contact</option>
                            </select>
                        </div>
                        <button type="submit" className="button" disabled={busy || seatsFull}>
                            {busy ? 'Inviting…' : 'Send invitation'}
                        </button>
                    </div>
                </form>
            )}

            <section className="panel">
                <div className="panel-head"><h2>Everyone on your roster</h2></div>
                <div className="scroller">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th scope="col">Name</th>
                                <th scope="col">Job title</th>
                                <th scope="col">Role</th>
                                <th scope="col">Status</th>
                                <th scope="col">Last signed in</th>
                                {canManageWorkforce && <th scope="col">Actions</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {members.map((member) => (
                                <tr key={member.userId}>
                                    <th scope="row">
                                        {member.fullName}
                                        <span className="cell-sub">{member.email}</span>
                                    </th>
                                    <td>{member.jobTitle || '—'}</td>
                                    <td>{ROLE_LABELS[member.memberRole] ?? member.memberRole}</td>
                                    <td>
                                        {member.pendingPasswordSetup
                                            ? <span className="pill pill-warn">Awaiting setup</span>
                                            : <span className="pill pill-good">Active</span>}
                                    </td>
                                    <td>{formatDate(member.lastLoginAt)}</td>
                                    {canManageWorkforce && (
                                        <td className="row-actions">
                                            {member.pendingPasswordSetup && (
                                                <button type="button" className="button ghost tiny" onClick={() => handleResend(member)}>
                                                    <RefreshCw size={14} aria-hidden="true" /> Resend
                                                </button>
                                            )}
                                            {member.memberRole !== 'OWNER' && (
                                                <button type="button" className="button ghost tiny danger" onClick={() => handleRemove(member)}>
                                                    <UserMinus size={14} aria-hidden="true" /> Remove
                                                </button>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}

export default EmployerRosterPage;
