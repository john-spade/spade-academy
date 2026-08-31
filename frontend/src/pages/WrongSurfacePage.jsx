import React from 'react';
import { ShieldAlert, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { customerOrigin, staffOrigin } from '../lib/host';

/**
 * Shown when an account reaches the surface it does not belong on.
 *
 * Verge runs two sites from one build — the customer app and the staff
 * console — and an account is only ever valid on one of them. Sending someone
 * to "/" instead would loop on the staff origin, where "/" is the console.
 *
 * A cross-origin link cannot be a react-router <Link>: this is a different
 * site, so it is a real navigation.
 */
export function WrongSurfacePage({ surface }) {
    const { user, logout } = useAuth();

    // "staff" means: this is the staff console, and the account is not staff.
    const onStaffConsole = surface === 'staff';

    const heading = onStaffConsole
        ? 'This is the Verge staff console'
        : 'Your console is on the staff site';

    const explanation = onStaffConsole
        ? 'This site is for Verge Academy staff. Your account is a customer account, so your training and your workforce live on the main site.'
        : 'You are signed in as Verge staff. Staff do not take training here — the operator console, with statistics, accounts and the catalog, is on its own site.';

    const target = onStaffConsole ? customerOrigin() : staffOrigin();
    const targetLabel = onStaffConsole ? 'Go to Verge Academy' : 'Open the staff console';

    return (
        <div className="page-state">
            <ShieldAlert size={28} aria-hidden="true" />
            <h1>{heading}</h1>
            <p>{explanation}</p>

            {user?.email && (
                <p className="muted">
                    Signed in as <strong>{user.email}</strong>
                </p>
            )}

            <div className="head-actions">
                <a className="button" href={target}>
                    {targetLabel} <ArrowRight size={16} aria-hidden="true" />
                </a>
                <button type="button" className="button ghost" onClick={logout}>
                    Sign out
                </button>
            </div>
        </div>
    );
}

export default WrongSurfacePage;
