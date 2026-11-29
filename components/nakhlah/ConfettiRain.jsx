"use client"

import { useEffect, useState } from "react"
import { motion } from "framer-motion"

const CONFETTI_TONES = [
  "bg-accent",
  "bg-palm-green",
  "bg-primary",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-sky-500",
  "bg-rose-500",
  "bg-violet-500",
]

const CONFETTI_SHAPES = ["rounded-full", "rounded-sm", "rounded-[2px]"]

function buildParticles(count, totalDuration) {
  return Array.from({ length: count }, (_, index) => {
    const duration = 5 + Math.random() * 4
    const delay = -Math.random() * duration
    return {
      id: index,
      left: Math.random() * 100,
      width: index % 3 === 0 ? 18 : 10 + Math.random() * 7,
      height: index % 3 === 0 ? 7 : 9 + Math.random() * 7,
      duration,
      delay,
      repeats: Math.max(
        1,
        Math.ceil((totalDuration + Math.abs(delay)) / duration),
      ),
      drift: (Math.random() - 0.5) * 100,
      rotate: 240 + Math.random() * 480,
      tone: CONFETTI_TONES[index % CONFETTI_TONES.length],
      shape: CONFETTI_SHAPES[index % CONFETTI_SHAPES.length],
    }
  })
}

export default function ConfettiRain({ count = 52, duration = 18 }) {
  const [particles, setParticles] = useState([])

  useEffect(() => {
    setParticles(buildParticles(count, duration))
  }, [count, duration])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-hidden motion-reduce:hidden"
    >
      {particles.map((particle) => (
        <motion.span
          key={particle.id}
          className={`absolute ${particle.tone} ${particle.shape}`}
          style={{
            left: `${particle.left}%`,
            top: "-6%",
            width: particle.width,
            height: particle.height,
          }}
          initial={{ y: "-10vh", x: 0, rotate: 0, opacity: 0 }}
          animate={{
            y: "116vh",
            x: [0, particle.drift, particle.drift * 0.35],
            rotate: particle.rotate,
            opacity: [0, 1, 1, 1, 0],
          }}
          transition={{
            duration: particle.duration,
            delay: particle.delay,
            repeat: particle.repeats,
            ease: "linear",
            times: [0, 0.08, 0.5, 0.9, 1],
          }}
        />
      ))}
    </div>
  )
}
