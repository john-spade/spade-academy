import React, { useRef, useState } from 'react';
import { Upload, X, Film } from 'lucide-react';
import api from '../../services/api';
import { errorMessage } from '../../lib/api-client';

/**
 * A video source: either a URL someone pastes, or a file uploaded here.
 *
 * Both paths end at the same place — a URL stored on the module or lesson —
 * so this is one control rather than two competing fields. Staff hosting on
 * Vimeo paste a link; staff with an MP4 on their desk upload it, and never
 * have to find somewhere to put it first.
 */
export function VideoField({ id, value, onChange, label = 'Video', hint = 'optional' }) {
    const fileRef = useRef(null);
    const [uploading, setUploading] = useState(false);
    const [progress, setProgress] = useState(0);
    const [uploadError, setUploadError] = useState(null);

    const handleFile = async (event) => {
        const file = event.target.files?.[0];
        // Reset immediately so picking the same file twice still fires onChange.
        event.target.value = '';
        if (!file) return;

        setUploading(true);
        setProgress(0);
        setUploadError(null);
        try {
            const uploaded = await api.upload(file, 'video', (percent) => setProgress(percent));
            onChange(uploaded.url);
        } catch (err) {
            // Kept beside the control rather than raised as a toast: the person
            // is mid-form, and the thing they need to retry is right here.
            setUploadError(errorMessage(err, 'That video could not be uploaded.'));
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="field span-2">
            <label htmlFor={id}>
                {label} {hint && <span className="field-hint">{hint}</span>}
            </label>

            <div className="video-field">
                <input
                    id={id}
                    value={value}
                    placeholder="https://… or upload a file"
                    onChange={(e) => onChange(e.target.value)}
                />
                <button
                    type="button"
                    className="button ghost tiny"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                >
                    <Upload size={14} aria-hidden="true" /> {uploading ? `${progress}%` : 'Upload'}
                </button>
                {value && !uploading && (
                    <button
                        type="button"
                        className="button ghost tiny"
                        onClick={() => onChange('')}
                        aria-label="Remove video"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                )}
            </div>

            <input
                ref={fileRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="sr-only"
                tabIndex={-1}
                onChange={handleFile}
            />

            {uploading && (
                <div className="upload-bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                    <span style={{ width: `${progress}%` }} />
                </div>
            )}

            {uploadError
                ? <p className="field-note is-error">{uploadError}</p>
                : value
                    ? <p className="field-note"><Film size={12} aria-hidden="true" /> Video set</p>
                    : <p className="field-note">MP4, WebM, or MOV</p>}
        </div>
    );
}

export default VideoField;
