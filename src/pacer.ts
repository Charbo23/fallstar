/** 按实测帧间隔调清晰度档位，0 最清晰。看中位数，偶尔的卡顿不影响判断。 */
const WINDOW = 90
const SLOW = 18.6 // 毫秒，跑不满 60 帧
const CALM = 12 // 连续这么多段都流畅，才试着升回一档

export class Pacer {
  level: number
  private times: number[] = []
  private cpu = 0
  private before = 0 // 降档前的中位数；0 表示上一段没有降档
  private locked = false
  private calm = 0
  private retried = false
  median = 0
  script = 0

  constructor(level: number, readonly worst: number) { this.level = level }

  /** 每帧调用，返回是否换了档。 */
  frame(ms: number, cpu: number): boolean {
    this.times.push(ms); this.cpu += cpu
    if (this.times.length < WINDOW) return false
    const mid = this.median = this.times.sort((a, b) => a - b)[WINDOW >> 1]!
    this.script = this.cpu / WINDOW
    this.times = []; this.cpu = 0
    const was = this.before; this.before = 0
    if (this.locked) return false
    if (mid <= SLOW) {
      if (++this.calm < CALM || this.level === 0 || this.retried) return false
      this.calm = 0; this.retried = true; this.level--
      return true
    }
    this.calm = 0
    // 降了档却一点没变快，说明是系统限制了刷新率（例如省电模式的 30 帧），恢复清晰度
    if (was && mid > was * 0.95) { this.locked = true; this.level--; return true }
    if (this.script > mid * 0.6 || this.level >= this.worst) return false
    this.before = mid; this.level++
    return true
  }
}
