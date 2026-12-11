// The two small marks every link list draws: an item's ids, and the relationship a link is and which way it points.
// Shared by the Relations cards and the add-relationship dialog, so both read alike.
import type { RelationshipDirection } from '@memoarchitect/tools/browser';
import type { ItemIds } from '../../lib/relationship-board';
import { COLOR } from '../../styles/tokens';

/** An item's ids: the one the model shows as a chip, the generated short id faint beside it when it differs. */
export function IdChip({ ids, color }: { ids: ItemIds; color: string }) {
    if (!ids.primary) return null;
    return (
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 5, flexShrink: 0 }}>
            <span className="font-mono" style={{
                fontSize: 11, fontWeight: 600, padding: '1px 6px', borderRadius: 5,
                background: `${color}14`, color: COLOR.primary, border: `1px solid ${color}33`,
            }}>{ids.primary}</span>
            {ids.secondary && <span className="font-mono" style={{ fontSize: 10, color: COLOR.faint }} title="Generated id">{ids.secondary}</span>}
        </span>
    );
}

/** The relationship a link is, and which way it points from this element. */
export function RelationTag({ label, direction }: { label: string; direction: RelationshipDirection }) {
    return (
        <span title={direction === 'outgoing' ? `This element ${label.toLowerCase()} it` : `It ${label.toLowerCase()} this element`}
            style={{
                flexShrink: 0, fontSize: 10, fontWeight: 600, letterSpacing: 0.2, padding: '1px 7px', borderRadius: 999,
                background: direction === 'outgoing' ? '#E8F3FF' : '#F3EEFF', color: direction === 'outgoing' ? '#0F5FB8' : '#6B3FC4',
                whiteSpace: 'nowrap',
            }}>
            {direction === 'outgoing' ? `${label} →` : `← ${label}`}
        </span>
    );
}

