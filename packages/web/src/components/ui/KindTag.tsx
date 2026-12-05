// The tag beside a kind's name that says which extension the kind belongs to (`ROS node  ROS 2`):
// faint text after the name, with a title saying what it is (docs/design/ui-guidelines.md, Model Explorer).

import { COLOR } from '../../styles/tokens';

export function KindTag({ extension }: { extension?: string }) {
    if (!extension) return null;
    return <span style={{ color: COLOR.faint, fontWeight: 400, marginLeft: '6px' }} title={`A kind of the ${extension} extension`}>{extension}</span>;
}
