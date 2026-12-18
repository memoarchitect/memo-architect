import type { ComponentPropsWithoutRef } from 'react';
import { ChevronIcon } from './ChevronIcon';

/** A section heading or a table-cell control that opens its own content. */
export function DisclosureButton({ expanded, children, ...props }: ComponentPropsWithoutRef<'button'> & { expanded: boolean }) {
    return <button type="button" aria-expanded={expanded} {...props}>
        {children}<ChevronIcon expanded={expanded} />
    </button>;
}
