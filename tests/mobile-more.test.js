import test from "node:test";
import assert from "node:assert/strict";
import { moreMenuPosition, moreMenuViewport } from "../js/core/mobile-menu-position.js";

test("More menu is anchored above the footer and fits within the phone viewport",()=>{
  const anchor={top:770,right:382}, viewport={left:0,top:0,width:390,height:844};
  assert.deepEqual(moreMenuPosition(anchor,{width:260,height:200},viewport),{left:122,top:562,maxHeight:754});
});

test("More menu scrolls rather than extending beyond a short viewport",()=>{
  const anchor={top:150,right:310}, viewport={left:0,top:0,width:320,height:220};
  assert.deepEqual(moreMenuPosition(anchor,{width:260,height:200},viewport),{left:50,top:8,maxHeight:134});
});

test("Installed app uses its actual frame despite stale iOS keyboard geometry",()=>{
  const anchor={top:770,right:382}, frame={left:0,top:0,width:390,height:844},
    visual={offsetLeft:0,offsetTop:0,width:390,height:440},layout={width:390,height:844};
  assert.deepEqual(moreMenuViewport(anchor,frame,visual,layout,true),frame);
  assert.deepEqual(moreMenuViewport(anchor,frame,visual,layout,false),frame);
});

test("Web browser mode keeps valid visual viewport offsets",()=>{
  const anchor={top:520,right:382}, frame={left:0,top:0,width:390,height:844},
    visual={offsetLeft:0,offsetTop:30,width:390,height:560}, layout={width:390,height:844};
  const vp=moreMenuViewport(anchor,frame,visual,layout,false);
  assert.deepEqual(vp,{left:0,top:30,width:390,height:560});
  assert.equal(moreMenuPosition(anchor,{width:260,height:900},vp).top,38);
});
