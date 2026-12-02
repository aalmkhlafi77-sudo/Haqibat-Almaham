import { useEffect, useRef, useState } from 'react';

type RobotState = 'idle' | 'listening' | 'thinking' | 'speaking';
interface Point { x: number; y: number }
const KEY = 'haqibat-floating-assistant-position-v1';
const FRAME_SIZE = 160;
const MARGIN = 8;
function sizeFor(width: number) { return width < 640 ? 108 : 144; }
function clamp(point: Point, size: number): Point {
  return { x: Math.max(MARGIN, Math.min(point.x, Math.max(MARGIN, window.innerWidth - size - MARGIN))),
    y: Math.max(MARGIN, Math.min(point.y, Math.max(MARGIN, window.innerHeight - size - MARGIN))) };
}
function initialPosition(size: number): Point {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Point | null;
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return clamp(saved, size);
  } catch { /* use default */ }
  return clamp({ x: 18, y: window.innerHeight - size - (window.innerWidth < 640 ? 92 : 24) }, size);
}

export function FloatingRobot({ state, onOpen }: { state: RobotState; onOpen: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; startX: number; startY: number; origin: Point; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [size, setSize] = useState(() => sizeFor(window.innerWidth));
  const [point, setPoint] = useState(() => initialPosition(sizeFor(window.innerWidth)));
  const pointRef = useRef(point); pointRef.current = point;
  const stateRef = useRef(state); stateRef.current = state;
  const send = (message: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ source: 'haqibat-robot', ...message }, window.location.origin);

  useEffect(() => { send({ type: 'state', state }); }, [state]);
  useEffect(() => {
    const resize = () => { const nextSize = sizeFor(window.innerWidth); setSize(nextSize); setPoint(old => clamp(old, nextSize)); };
    const pointer = (event: PointerEvent) => {
      const rect = container.current?.getBoundingClientRect();
      if (!rect || event.pointerType === 'touch' && !drag.current) return;
      send({ type: 'pointer', x: (event.clientX - rect.left) * FRAME_SIZE / rect.width, y: (event.clientY - rect.top) * FRAME_SIZE / rect.height });
    };
    window.addEventListener('resize', resize); window.addEventListener('pointermove', pointer, { passive: true });
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('pointermove', pointer); };
  }, []);
  const save = (value: Point) => { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* position remains usable in this session */ } };
  return <div ref={container} data-testid="floating-assistant" style={{position:'fixed', left:point.x, top:point.y, width:size, height:size, zIndex:40}}>
    <iframe ref={frame} src="/robot/frame.html" title="" aria-hidden="true" tabIndex={-1} onLoad={() => send({type:'state',state:stateRef.current})}
      style={{position:'absolute',left:0,top:0,width:FRAME_SIZE,height:FRAME_SIZE,border:0,pointerEvents:'none',background:'transparent',transform:`scale(${size / FRAME_SIZE})`,transformOrigin:'top left'}} />
    <button type="button" aria-label="فتح المساعد الذكي؛ اسحب لتحريك الروبوت" aria-haspopup="dialog"
      className="absolute inset-0 h-full w-full cursor-grab rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 active:cursor-grabbing"
      style={{touchAction:'none',background:'transparent',border:0}}
      onPointerEnter={() => send({type:'hover',inside:true})} onPointerLeave={() => send({type:'hover',inside:false})}
      onPointerDown={event => { if (event.button !== 0) return; ignoreClick.current = false; drag.current = { id:event.pointerId, startX:event.clientX, startY:event.clientY, origin:pointRef.current, moved:false }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => { const d=drag.current; if (!d || d.id !== event.pointerId) return; const dx=event.clientX-d.startX, dy=event.clientY-d.startY; if (Math.hypot(dx,dy) > 7) d.moved=true; if (d.moved) setPoint(clamp({x:d.origin.x+dx,y:d.origin.y+dy},size)); }}
      onPointerUp={event => { const d=drag.current; if (!d || d.id !== event.pointerId) return; if (d.moved) { const next=clamp({x:d.origin.x+event.clientX-d.startX,y:d.origin.y+event.clientY-d.startY},size); setPoint(next); ignoreClick.current=true; save(next); } drag.current=null; }}
      onPointerCancel={() => { drag.current=null; }}
      onKeyDown={event => { const delta: Record<string, Point> = {ArrowLeft:{x:-16,y:0},ArrowRight:{x:16,y:0},ArrowUp:{x:0,y:-16},ArrowDown:{x:0,y:16}}; const d=delta[event.key]; if (!d) return; event.preventDefault(); const next=clamp({x:pointRef.current.x+d.x,y:pointRef.current.y+d.y},size); setPoint(next); save(next); }}
      onClick={event => { if (ignoreClick.current && event.detail !== 0) { ignoreClick.current=false; return; } onOpen(); }} />
  </div>;
}
