// ─── Branding Logo Picker Field ──────────────────────────────────────────────
//
// URL / repo-asset input paired with an image file picker. When connected to
// the dev server, uploaded images are persisted under `assets/branding/` and
// filled as `/assets/branding/<file>` so they work offline in preview and exports.
// ─────────────────────────────────────────────────────────────────────────────

import { useRef, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { sendDhfAssetSave } from '../store/ws-client';

function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
    });
}

function requestSaveAsset(filename: string, dataUrl: string, timeoutMs = 10000): Promise<{ url: string }> {
    const { registerLlmRequest } = useModelStore.getState();
    const requestId = `dhf-asset-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve, reject) => {
        registerLlmRequest(requestId, resolve, reject);
        sendDhfAssetSave(requestId, filename, dataUrl);
        setTimeout(() => reject(new Error('Upload timed out.')), timeoutMs);
    });
}

export function LogoField({
    value,
    onChange,
    ariaLabel,
    placeholder = '/assets/branding/logo.png or https://…',
    previewMaxHeight = 40,
    inputStyle,
}: {
    value: string;
    onChange: (next: string) => void;
    ariaLabel: string;
    placeholder?: string;
    previewMaxHeight?: number;
    inputStyle?: React.CSSProperties;
}) {
    const connected = useModelStore(s => s.connected);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setUploading(true);
        setError(null);
        try {
            const dataUrl = await readFileAsDataUrl(file);
            if (connected) {
                const { url } = await requestSaveAsset(file.name, dataUrl);
                onChange(url);
            } else {
                onChange(dataUrl);
            }
        } catch (err: any) {
            setError(err?.message ?? 'Could not upload logo.');
        } finally {
            setUploading(false);
        }
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                    aria-label={ariaLabel}
                    value={value}
                    onChange={e => { setError(null); onChange(e.target.value); }}
                    placeholder={placeholder}
                    style={{
                        flex: 1,
                        padding: '7px 10px',
                        border: '1px solid #D1D5DB',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: '#1B3A4B',
                        background: '#fff',
                        boxSizing: 'border-box',
                        outline: 'none',
                        ...inputStyle,
                    }}
                />
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
                    onChange={e => void handleFileChange(e)}
                    style={{ display: 'none' }}
                />
                <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title={connected ? 'Upload an image to assets/branding/' : 'Embed an image as a data URI'}
                    style={{
                        padding: '7px 10px', borderRadius: '6px', border: '1px solid #D1D5DB',
                        background: '#fff', color: '#1B3A4B', fontSize: '12px', fontWeight: 500,
                        cursor: uploading ? 'wait' : 'pointer', whiteSpace: 'nowrap',
                    }}
                >
                    {uploading ? 'Uploading…' : 'Upload…'}
                </button>
                {value && (
                    <button
                        type="button"
                        onClick={() => { setError(null); onChange(''); }}
                        title="Clear logo"
                        style={{
                            padding: '7px 9px', borderRadius: '6px', border: '1px solid #E5E7EB',
                            background: '#fff', color: '#6B7280', fontSize: '12px', cursor: 'pointer',
                        }}
                    >
                        Clear
                    </button>
                )}
            </div>
            {error && (
                <div style={{ fontSize: '11px', color: '#DC2626' }}>{error}</div>
            )}
            {value && (
                <div>
                    <img
                        src={value}
                        alt={`${ariaLabel} preview`}
                        style={{
                            maxHeight: `${previewMaxHeight}px`,
                            maxWidth: '200px',
                            border: '1px solid #E5E7EB',
                            borderRadius: '4px',
                            padding: '4px',
                            background: '#fff',
                        }}
                    />
                </div>
            )}
        </div>
    );
}
