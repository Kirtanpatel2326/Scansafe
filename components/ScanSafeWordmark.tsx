import React from 'react'

interface ScanSafeWordmarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg'
  theme?: 'dark' | 'light'
  className?: string
}

const SIZE_CLASSES: Record<NonNullable<ScanSafeWordmarkProps['size']>, string> = {
  xs: 'text-[16px]',
  sm: 'text-[20px]',
  md: 'text-[24px]',
  lg: 'text-[34px]',
}

export function ScanSafeShieldMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <img
      src="/logo_icon.jpg"
      alt="ScanSafe Logo"
      className={`rounded-lg object-cover border border-[#10B981]/35 bg-[#171918] ${className}`}
    />
  )
}

export default function ScanSafeWordmark({ size = 'sm', theme = 'dark', className = '' }: ScanSafeWordmarkProps) {
  const textSize = SIZE_CLASSES[size]

  return (
    <span className={`inline-flex items-baseline leading-none select-none font-black tracking-tight ${textSize} ${className}`}>
      <span className={theme === 'light' ? 'text-[#040B08]' : 'text-white'}>SCAN</span>
      <span className="text-[#10B981]">SAFE</span>
    </span>
  )
}
