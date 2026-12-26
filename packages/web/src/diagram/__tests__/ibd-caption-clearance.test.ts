import {it,expect} from 'vitest';
import {BaseInterconnectionRenderer,IbdInterconnectionRenderer} from '../renderers/interconnection-renderer';
import {PORT_LABEL_MAX, PORT_LABEL_OFFSET, SIDE_GUTTER, INTERCONNECTION_PORT_SIZE} from '../../views/templates/interconnection-view';
import type {PortInfo} from '../../views/templates/interconnection-view';
it.each([new BaseInterconnectionRenderer(),new IbdInterconnectionRenderer()])('keeps ordinary top-caption text beside its terminal axis for $id',renderer=>{
 for(const size of [20,32,48]){
  const port={id:'port',side:'top',x:80,y:-size/2,size} as PortInfo;
  const style=renderer.portLabelPlacement(port,{labelOffset:size+6});
  expect(typeof style.left).toBe('number');expect(style.left as number).toBeGreaterThan(size/2);
  expect(style.transform??'').not.toContain('translateX');
 }
});

it.each(['left','right'] as const)('keeps a long %s-wall caption inside the gutter the part reserves for it',side=>{
 const size=INTERCONNECTION_PORT_SIZE;
 for(const x of [-size/2,400,2000]){
  const port={id:'port',name:'aVeryLongConnectorNameThatNeedsRoom',side,x,y:80,size} as PortInfo;
  const style=new IbdInterconnectionRenderer().portLabelPlacement(port,{labelOffset:size+PORT_LABEL_OFFSET});
  const offset=(style.left ?? style.right) as number;
  expect(style.whiteSpace).not.toBe('nowrap');
  // The square straddles the wall, so half of it is already outside the gutter.
  expect(offset-size/2+(style.maxWidth as number)).toBeLessThanOrEqual(SIDE_GUTTER);
  expect(style.maxWidth).toBe(PORT_LABEL_MAX);
 }
});
