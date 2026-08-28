import React, { useState } from 'react';
import { Eye, EyeOff, Check, X } from 'lucide-react';

/** Mirrors validatePasswordStrength on the server, so the UI never promises
 *  something the API will then reject. */
const RULES = [
    { key: 'length', label: 'At least 10 characters', test: (value) => value.length >= 10 },
    { key: 'case', label: 'Upper and lower case letters', test: (value) => /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { key: 'number', label: 'At least one number', test: (value) => /[0-9]/.test(value) },
];

export const validatePasswordPair = (password, confirm) => {
    const failed = RULES.find((rule) => !rule.test(password));
    if (failed) return `Your password needs: ${failed.label.toLowerCase()}.`;
    if (password !== confirm) return 'The two passwords do not match.';
    return null;
};

export const PasswordFields = ({
    password, confirm, onPasswordChange, onConfirmChange,
    autoComplete = 'new-password', label = 'Choose a password',
}) => {
    const [visible, setVisible] = useState(false);

    return (
        <div className="password-fields">
            <label htmlFor="password-field">{label}</label>
            <div className="password-input">
                <input
                    id="password-field"
                    type={visible ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => onPasswordChange(event.target.value)}
                    autoComplete={autoComplete}
                    required
                />
                <button
                    type="button"
                    className="reveal"
                    onClick={() => setVisible((value) => !value)}
                    aria-label={visible ? 'Hide password' : 'Show password'}
                >
                    {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
            </div>

            <ul className="password-rules">
                {RULES.map((rule) => {
                    const met = rule.test(password);
                    return (
                        <li key={rule.key} className={met ? 'met' : ''}>
                            {met ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                            <span>{rule.label}</span>
                        </li>
                    );
                })}
            </ul>

            <label htmlFor="confirm-field">Type it again</label>
            <input
                id="confirm-field"
                type={visible ? 'text' : 'password'}
                value={confirm}
                onChange={(event) => onConfirmChange(event.target.value)}
                autoComplete={autoComplete}
                required
            />
        </div>
    );
};

export default PasswordFields;
