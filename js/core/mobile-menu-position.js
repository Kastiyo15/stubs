// Mobile viewport may remain keyboard-sized for a moment after iOS blur.
// An installed app positions its footer in the app frame, not VisualViewport.
export function moreMenuViewport(anchor, frame, visual, layout, installed) {
  if(installed) return {left:frame.left,top:frame.top,width:frame.width,height:frame.height};
  const viewport={left:visual?.offsetLeft||0,top:visual?.offsetTop||0,width:visual?.width||layout.width,height:visual?.height||layout.height};
  return anchor.top>=viewport.top+viewport.height&&anchor.top<layout.height
    ? {left:0,top:0,width:layout.width,height:layout.height} : viewport;
}

export function moreMenuPosition(anchor, menu, viewport, gutter=8) {
  const left=viewport.left+gutter, right=viewport.left+viewport.width-gutter;
  const top=viewport.top+gutter;
  const available=Math.max(0,anchor.top-top-gutter);
  const height=Math.min(menu.height,available);
  return {
    left: Math.max(left,Math.min(anchor.right-menu.width,right-menu.width)),
    top: Math.max(top,anchor.top-height-gutter),
    maxHeight: available,
  };
}
