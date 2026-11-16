/**
 * Pointer tracking for My Deals Kanban.
 * Listeners stay on the window so a scroll container or a card style
 * cannot end the gesture before the pointer is released.
 */
export type KanbanPointerPoint = { x: number; y: number };

export function beginKanbanPointerDrag(
  event: {
    button: number;
    pointerId: number;
    clientX: number;
    clientY: number;
    preventDefault?: () => void;
  },
  handlers: {
    threshold?: number;
    onStart: () => void;
    onMove: (point: KanbanPointerPoint) => void;
    onEnd: (point: KanbanPointerPoint, moved: boolean) => void;
  },
): void {
  if (event.button !== 0 || typeof window === "undefined") return;
  event.preventDefault?.();
  const startX = event.clientX;
  const startY = event.clientY;
  const pointerId = event.pointerId;
  const threshold = handlers.threshold ?? 8;
  let moved = false;

  const pointOf = (ev: PointerEvent): KanbanPointerPoint => ({ x: ev.clientX, y: ev.clientY });

  const crossed = (point: KanbanPointerPoint) =>
    Math.hypot(point.x - startX, point.y - startY) >= threshold;

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const point = pointOf(ev);
    if (!moved && !crossed(point)) return;
    ev.preventDefault?.();
    if (!moved) {
      moved = true;
      handlers.onStart();
    }
    handlers.onMove(point);
  };

  const stop = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  };

  const onUp = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    const point = pointOf(ev);
    if (!moved && crossed(point)) {
      moved = true;
      handlers.onStart();
      handlers.onMove(point);
    }
    stop();
    handlers.onEnd(point, moved);
  };

  const onCancel = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return;
    stop();
    handlers.onEnd(pointOf(ev), false);
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}
