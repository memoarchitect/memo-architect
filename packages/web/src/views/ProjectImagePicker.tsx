import { useEffect, useRef, useState } from 'react';
import type { useProjectAssets } from '../lib/explore-images';
import { SearchField } from '../components/ui/Controls';
import './symmetric-explore.css';

export function ProjectImagePicker({ assets, onSelect, onClose, title = 'Choose image from project assets' }: {
    assets: ReturnType<typeof useProjectAssets>; onSelect: (url: string | null) => void; onClose: () => void; title?: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const [search, setSearch] = useState('');
    useEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    const shown = assets.filter(a => a.url.toLowerCase().includes(search.trim().toLowerCase()));
    return <dialog ref={ref} className="se-modal project-image-picker" aria-label={title} onCancel={onClose}
        onClick={e => {
            if (e.target !== e.currentTarget) return;
            const box = e.currentTarget.getBoundingClientRect();
            if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose();
        }}>
        <div className="se-modal-head">
            <h3>{title}</h3>
            <button type="button" className="se-modal-close" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <SearchField value={search} onChange={setSearch} placeholder="Search project assets" />
        {!assets.length ? <p>No project images found in <code>assets/</code>.</p>
            : !shown.length ? <p role="status">No matching images.</p>
            : <div className="se-asset-grid">
                {shown.map(asset => <button key={asset.url} type="button" className="se-asset-card"
                    title={asset.url} onClick={() => onSelect(asset.url)}>
                    <div className="se-asset-thumb"><img src={asset.url} alt="" loading="lazy" /></div>
                    <span className="se-asset-name">{asset.name}</span>
                </button>)}
            </div>}
        <div className="se-modal-foot">
            <button type="button" className="se-btn-secondary" onClick={() => onSelect(null)}>Use default image</button>
        </div>
    </dialog>;
}
