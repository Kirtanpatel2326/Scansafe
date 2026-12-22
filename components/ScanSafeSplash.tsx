'use client'

import React, { useEffect } from 'react'
import { motion } from 'framer-motion'

interface ScanSafeSplashProps {
  onFinish: () => void
  durationMs?: number
}

export default function ScanSafeSplash({ onFinish, durationMs = 2600 }: ScanSafeSplashProps) {
  useEffect(() => {
    const timer = setTimeout(onFinish, durationMs)
    return () => clearTimeout(timer)
  }, [onFinish, durationMs])

  return (
    <motion.div
      key="scansafe-splash"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      onClick={onFinish}
      className="absolute inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-black cursor-pointer select-none px-8 py-10"
      aria-label="ScanSafe loading intro"
    >
      {/* Subtle Apple-keynote radial ambient green aura */}
      <motion.div
        initial={{ opacity: 0, scale: 0.5 }}
        animate={{ opacity: [0.14, 0.36, 0.2], scale: [0.8, 1.15, 1] }}
        transition={{ duration: 2.3, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] rounded-full bg-[radial-gradient(circle,rgba(34,197,94,0.28)_0%,rgba(22,163,74,0.08)_40%,rgba(0,0,0,0)_72%)]"
      />

      {/* Minimalist Top Hairline Skip Hint */}
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 0.5, y: 0 }}
        transition={{ delay: 0.35, duration: 0.5 }}
        className="z-10 text-[10px] font-semibold tracking-[0.28em] uppercase text-white/55"
      >
        Tap to skip
      </motion.div>

      {/* Center Keynote Shield + Leaf Mark */}
      <div className="relative flex items-center justify-center z-10">
        {/* Fine precision concentric orbit rings */}
        <motion.div
          initial={{ scale: 0.72, opacity: 0 }}
          animate={{ scale: [0.8, 1.55], opacity: [0.42, 0] }}
          transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut' }}
          className="absolute w-36 h-36 rounded-full border border-[#22C55E]/40"
        />
        <motion.div
          initial={{ scale: 0.72, opacity: 0 }}
          animate={{ scale: [0.8, 1.95], opacity: [0.24, 0] }}
          transition={{ duration: 1.9, delay: 0.55, repeat: Infinity, ease: 'easeOut' }}
          className="absolute w-36 h-36 rounded-full border border-[#4ADE80]/30"
        />

        {/* Hairline Glass Vessel */}
        <motion.div
          initial={{ scale: 0.62, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 20 }}
          className="relative flex items-center justify-center w-[138px] h-[138px] rounded-[38px] bg-gradient-to-b from-[#141416] via-[#09090B] to-[#000000] border border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_20px_60px_rgba(34,197,94,0.22)]"
        >
          <svg
            viewBox="0 0 120 120"
            className="w-[88px] h-[88px] overflow-visible"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <motion.path
              d="M60 12L98 26V58C98 81.5 81.8 100.8 60 108C38.2 100.8 22 81.5 22 58V26L60 12Z"
              stroke="#22C55E"
              strokeWidth="6.2"
              strokeLinejoin="round"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
            <motion.path
              d="M60 20L90 31V57.5C90 76.8 77.2 92.8 60 99.2C42.8 92.8 30 76.8 30 57.5V31L60 20Z"
              fill="#16A34A"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 0.14, scale: 1 }}
              transition={{ delay: 0.5, duration: 0.5 }}
              style={{ transformOrigin: '60px 60px' }}
            />
            <motion.path
              d="M39 61L52.5 74.5C58 58 70.5 46 84 42C80.5 57.5 72.5 73 53.5 81.5C47 75.5 42.5 69.5 39 61Z"
              fill="#22C55E"
              stroke="#4ADE80"
              strokeWidth="2.2"
              strokeLinejoin="round"
              initial={{ scale: 0.3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: 0.62, type: 'spring', stiffness: 280, damping: 18 }}
              style={{ transformOrigin: '60px 62px' }}
            />
            <motion.line
              x1="31"
              x2="89"
              y1="30"
              y2="30"
              stroke="#DCFCE7"
              strokeWidth="2"
              strokeLinecap="round"
              initial={{ y: 0, opacity: 0 }}
              animate={{ y: [0, 58], opacity: [0, 0.9, 0] }}
              transition={{ delay: 0.8, duration: 0.9, ease: 'easeInOut' }}
            />
          </svg>
        </motion.div>
      </div>

      {/* Bottom-Down Middle Brand Wordmark */}
      <motion.div
        initial={{ opacity: 0.25, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.14, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="z-20 flex flex-col items-center text-center pb-3"
      >
        <div className="inline-flex items-baseline font-black tracking-[0.16em] text-[28px] leading-none">
          <span className="text-white">SCAN</span>
          <span className="text-[#22C55E]">SAFE</span>
        </div>
        <motion.div
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: 42, opacity: 1 }}
          transition={{ delay: 0.42, duration: 0.45 }}
          className="h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#22C55E] to-transparent mt-2.5"
        />
        <span className="mt-2 text-[10px] font-semibold tracking-[0.26em] uppercase text-white/45">
          Food Truth · Guardian AI
        </span>
      </motion.div>
    </motion.div>
  )
}
