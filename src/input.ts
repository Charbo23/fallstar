import type { Control } from './game'

export interface Action { t: number; kind: 'press' | 'release'; control: Control }

const KEYS: Record<string, Control> = {
  ArrowLeft: 'left', KeyZ: 'left', KeyA: 'left', ShiftLeft: 'left',
  ArrowRight: 'right', Slash: 'right', KeyD: 'right', KeyL: 'right', ShiftRight: 'right',
  Space: 'plunge', ArrowDown: 'plunge', Enter: 'plunge',
}

/** 收集操作并记下发生的时刻，物理按这个时刻补上，不等到下一帧才算。 */
export class Input {
  queue: Action[] = []
  touch = matchMedia('(pointer: coarse)').matches
  private pointers = new Map<number, Control>()

  /** surfaces 是能按的地方：桌面，和摆在它上面的两张祝福卡片。都按落在屏幕左边还是右边算。 */
  constructor(surfaces: HTMLElement[], private active: () => boolean, private waiting: () => boolean, onGesture: () => void) {
    const push = (a: Action) => this.queue.push(a)
    for (const s of surfaces) s.addEventListener('pointerdown', (e) => {
      onGesture(); this.touch = e.pointerType !== 'mouse'
      if (!this.active()) return
      // 球在发射位时，按屏幕哪里都是蓄力
      const side: Control = this.waiting() ? 'plunge' : e.clientX < innerWidth / 2 ? 'left' : 'right'
      this.pointers.set(e.pointerId, side)
      push({ t: e.timeStamp, kind: 'press', control: side })
    })
    const up = (e: PointerEvent) => {
      const side = this.pointers.get(e.pointerId)
      if (!side) return
      this.pointers.delete(e.pointerId)
      // 同一侧还有别的手指按着，就不松开
      if (![...this.pointers.values()].includes(side)) push({ t: e.timeStamp, kind: 'release', control: side })
      onGesture()
    }
    addEventListener('pointerup', up); addEventListener('pointercancel', up)
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const control = KEYS[e.code]
      if (!control) return
      if (!this.active()) return // 面板打开时，空格和回车留给按钮
      e.preventDefault(); onGesture(); this.touch = false
      if (e.repeat) return
      push({ t: e.timeStamp, kind: 'press', control })
    })
    addEventListener('keyup', (e) => { const control = KEYS[e.code]; if (control) push({ t: e.timeStamp, kind: 'release', control }) })
    for (const type of ['contextmenu', 'dblclick', 'gesturestart']) document.addEventListener(type, (e) => e.preventDefault())
    // iOS 会把长按和双击当成选字、放大
    for (const s of surfaces) s.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  }

  clear() { this.queue.length = 0; this.pointers.clear() }
}
