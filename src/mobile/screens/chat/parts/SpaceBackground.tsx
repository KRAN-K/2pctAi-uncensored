/**
 * Quiet space behind the chat list: a few stars that blink, now and then a shooting star, and a small
 * black hole that drifts about and slides away from your finger. Drawn on one canvas that takes no taps.
 * Still picture when the phone asks for reduced motion; nothing runs while the page is hidden.
 */
import { useEffect, useRef } from 'react'

interface Star { x: number; y: number; r: number; tw: number }
interface Shot { x: number; y: number; vx: number; vy: number; life: number }

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function SpaceBackground({ hole: withHole = true }: { hole?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const box: HTMLElement = canvas
    let w = 0
    let h = 0
    let stars: Star[] = []
    const shots: Shot[] = []
    const hole = { x: 0, y: 0, vx: 0.25, vy: 0.15 }
    let finger: { x: number; y: number } | null = null
    let raf = 0
    let last = 0
    let nextShot = 1500

    const size = () => {
      const r = box.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = Math.max(1, r.width)
      h = Math.max(1, r.height)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round((w * h) / 9000)
      stars = Array.from({ length: count }, () => ({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.1 + 0.3, tw: Math.random() * 6.28 }))
      hole.x = Math.min(Math.max(hole.x || w * 0.75, 40), w - 40)
      hole.y = Math.min(Math.max(hole.y || h * 0.6, 40), h - 40)
    }

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h)
      for (const s of stars) {
        const a = 0.35 + 0.35 * Math.sin(t / 900 + s.tw)
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`
        ctx.fillRect(s.x, s.y, s.r, s.r)
      }
      for (const s of shots) {
        const k = Math.max(0, s.life)
        const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 14, s.y - s.vy * 14)
        g.addColorStop(0, `rgba(255,255,255,${(0.9 * k).toFixed(3)})`)
        g.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.strokeStyle = g
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(s.x - s.vx * 14, s.y - s.vy * 14)
        ctx.stroke()
      }
      if (!withHole) return
      // The hole: a dark disc with a thin bright ring and a faint glow around it.
      const glow = ctx.createRadialGradient(hole.x, hole.y, 6, hole.x, hole.y, 38)
      glow.addColorStop(0, 'rgba(140,110,255,0.35)')
      glow.addColorStop(1, 'rgba(140,110,255,0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(hole.x, hole.y, 38, 0, 6.2832)
      ctx.fill()
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.arc(hole.x, hole.y, 11, 0, 6.2832)
      ctx.fill()
      ctx.strokeStyle = 'rgba(190,170,255,0.8)'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }

    const step = (now: number) => {
      const dt = Math.min(now - last || 16, 50)
      last = now
      nextShot -= dt
      if (nextShot <= 0 && shots.length < 3) {
        shots.push({ x: Math.random() * w * 0.8 + w * 0.2, y: Math.random() * h * 0.4, vx: -(3 + Math.random() * 2), vy: 1.6 + Math.random() * 1.4, life: 1 })
        nextShot = 2500 + Math.random() * 4500
      }
      for (const s of shots) {
        s.x += s.vx * (dt / 16)
        s.y += s.vy * (dt / 16)
        s.life -= dt / 1100
      }
      for (let i = shots.length - 1; i >= 0; i -= 1) if (shots[i].life <= 0 || shots[i].x < -20 || shots[i].y > h + 20) shots.splice(i, 1)

      // Drift, and slide away from the finger (the closer the finger, the harder the push).
      hole.vx += (Math.random() - 0.5) * 0.02
      hole.vy += (Math.random() - 0.5) * 0.02
      if (finger) {
        const dx = hole.x - finger.x
        const dy = hole.y - finger.y
        const d = Math.hypot(dx, dy) || 1
        if (d < 170) {
          const push = ((170 - d) / 170) * 0.9
          hole.vx += (dx / d) * push
          hole.vy += (dy / d) * push
        }
      }
      const speed = Math.hypot(hole.vx, hole.vy)
      const cap = 5
      if (speed > cap) { hole.vx = (hole.vx / speed) * cap; hole.vy = (hole.vy / speed) * cap }
      hole.vx *= 0.96
      hole.vy *= 0.96
      // A little steady drift so it never stops.
      hole.x += (hole.vx + 0.12) * (dt / 16)
      hole.y += (hole.vy + 0.07) * (dt / 16)
      if (hole.x < 24) { hole.x = 24; hole.vx = Math.abs(hole.vx) }
      if (hole.x > w - 24) { hole.x = w - 24; hole.vx = -Math.abs(hole.vx) - 0.2 }
      if (hole.y < 24) { hole.y = 24; hole.vy = Math.abs(hole.vy) }
      if (hole.y > h - 24) { hole.y = h - 24; hole.vy = -Math.abs(hole.vy) - 0.2 }
      draw(now)
      raf = requestAnimationFrame(step)
    }

    const start = () => {
      cancelAnimationFrame(raf)
      if (document.visibilityState !== 'visible') return
      last = performance.now()
      raf = requestAnimationFrame(step)
    }
    const place = (e: PointerEvent) => {
      const r = box.getBoundingClientRect()
      finger = { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const lift = () => { finger = null }

    size()
    if (reducedMotion()) {
      draw(0)
    } else {
      start()
      document.addEventListener('visibilitychange', start)
      document.addEventListener('pointerdown', place, { passive: true })
      document.addEventListener('pointermove', place, { passive: true })
      document.addEventListener('pointerup', lift, { passive: true })
      document.addEventListener('pointercancel', lift, { passive: true })
    }
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(size)
    ro?.observe(box)
    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      document.removeEventListener('visibilitychange', start)
      document.removeEventListener('pointerdown', place)
      document.removeEventListener('pointermove', place)
      document.removeEventListener('pointerup', lift)
      document.removeEventListener('pointercancel', lift)
    }
  }, [withHole])

  return (
    <div className="m-chat-space-wrap" aria-hidden="true">
      <canvas ref={ref} className="m-chat-space" data-testid="m-chats-space" />
    </div>
  )
}
