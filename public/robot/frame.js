(() => {
  const target = document.getElementById('robot');
  if (!target || !window.RobotAssistant) return;
  const fallback = document.getElementById('fallback');
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  let robot;
  try {
    robot = window.RobotAssistant.mount({ target, size: 160, framing: 'bust', label: 'المساعد الذكي', mouse: true });
  } catch {
    return;
  }
  fallback?.remove();
  const states = new Set(['idle', 'listening', 'thinking', 'speaking']);
  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== window.location.origin || !event.data || event.data.source !== 'haqibat-robot') return;
    const message = event.data;
    if (message.type === 'state' && states.has(message.state)) {
      try { robot.setState(message.state); } catch { /* Keep the control usable if rendering fails. */ }
    }
    if (message.type === 'pointer' && Number.isFinite(message.x) && Number.isFinite(message.y)) {
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: message.x, clientY: message.y }));
    }
    if (message.type === 'hover') target.dispatchEvent(new PointerEvent(message.inside ? 'pointerenter' : 'pointerleave'));
  });
  window.addEventListener('pagehide', () => robot.destroy(), { once: true });
})();
